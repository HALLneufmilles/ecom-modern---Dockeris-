# Step 5.1 only: read-only metadata, never credentials or commercial rows.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
function D([string[]]$Arguments, [string]$InputText = '') {
    $previous = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        if ($InputText) { $result = $InputText | & docker @Arguments 2>&1 }
        else { $result = & docker @Arguments 2>&1 }
        $code = $LASTEXITCODE
    } finally { $ErrorActionPreference = $previous }
    if ($code -ne 0) { throw "Read-only Docker inventory failed (exit $code). No persistent operation performed." }
    return ($result | ForEach-Object { $_.ToString() }) -join "`n"
}
foreach ($key in @('DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH')) {
    if ([Environment]::GetEnvironmentVariable($key)) { throw "Ambiguous Docker override: $key" }
}
$manifest = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48/manifest.json') -Raw | ConvertFrom-Json
$context = (D @('context','show')).Trim()
$prefix = @('--context', $context)
$endpoint = (D ($prefix + @('context','inspect',$context,'--format','{{.Endpoints.docker.Host}}'))).Trim()
if ($endpoint -notin @('npipe:////./pipe/docker_engine','npipe:////./pipe/dockerDesktopLinuxEngine')) { throw 'Local Engine required.' }
$engine = (D ($prefix + @('info','--format','{{.ID}}'))).Trim()
if ($engine -cne $manifest.engine) { throw 'Engine differs from approved A2 manifest.' }
Write-Output "ENGINE=$engine CONTEXT=$context ENDPOINT=$endpoint"
Write-Output (D ($prefix + @('version','--format','client={{.Client.Version}} server={{.Server.Version}}')))
Write-Output (D ($prefix + @('compose','version')))
# Capture privately, then project a strict allowlist. Never print raw inspection.
# This template also avoids embedded native-argv quotes on Windows PowerShell 5.
$raw = D ($prefix + @('inspect','--format','{{json .}}','ecom-modern-postgres')) | ConvertFrom-Json
$pg = [pscustomobject]@{
    id=$raw.Id; image=$raw.Config.Image; imageId=$raw.Image; running=$raw.State.Running
    project=$raw.Config.Labels.'com.docker.compose.project'
    service=$raw.Config.Labels.'com.docker.compose.service'
    mounts=$raw.Mounts; ports=$raw.NetworkSettings.Ports
}
$raw = $null
if (-not $pg.running -or $pg.project -cne $manifest.project -or $pg.service -cne 'postgres' -or
    $pg.image -cne $manifest.image -or $pg.imageId -cne $manifest.imageId) { throw 'PostgreSQL container differs from approved A2 target.' }
$pg | ConvertTo-Json -Depth 8
Write-Output (D ($prefix + @('ps','-a','--filter',"label=com.docker.compose.project=$($manifest.project)",'--format','{{.ID}} {{.Names}} {{.Status}} {{.Ports}}')))
$sql = @'
BEGIN READ ONLY;
SET LOCAL statement_timeout = '10s';
SET LOCAL lock_timeout = '2s';
SELECT current_database() AS database, session_user, current_user, current_setting('server_version_num') AS version;
SELECT system_identifier FROM pg_control_system();
SELECT oid, datname, pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname=current_database();
SELECT name, executed_at FROM public.mikro_orm_migrations ORDER BY name;
SELECT name, executed_at FROM capture_migrations.history ORDER BY name;
SELECT rolname, rolcanlogin, rolinherit, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls
FROM pg_roles WHERE rolname IN ('medusa','mvdw_capture_app','mvdw_capture_owner','mvdw_capture_migrator') ORDER BY rolname;
WITH RECURSIVE inherited(roleid) AS (
 SELECT oid FROM pg_roles WHERE rolname='mvdw_capture_app'
 UNION SELECT m.roleid FROM pg_auth_members m JOIN inherited i ON m.member=i.roleid
) SELECT r.rolname AS reachable_runtime_role FROM inherited i JOIN pg_roles r ON r.oid=i.roleid ORDER BY r.rolname;
SELECT r.rolname, n.nspname, has_schema_privilege(r.oid,n.oid,'USAGE') AS usage,
 has_schema_privilege(r.oid,n.oid,'CREATE') AS create_objects
FROM pg_roles r CROSS JOIN pg_namespace n
WHERE r.rolname IN ('mvdw_capture_app','mvdw_capture_owner','mvdw_capture_migrator')
 AND n.nspname IN ('public','capture_migrations','reconciliation_capture') ORDER BY 1,2;
SELECT n.nspname, c.relname, c.relkind, pg_get_userbyid(c.relowner) AS owner, c.relacl
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname IN ('public','capture_migrations','reconciliation_capture')
 AND (c.relname LIKE '%guest%' OR c.relname LIKE '%migration%' OR n.nspname<>'public') ORDER BY 1,2;
SELECT table_name, ordinal_position, column_name, data_type, udt_name, is_nullable, column_default
FROM information_schema.columns WHERE table_schema='public'
 AND table_name IN ('a2_guest_exchange_limit','a2_guest_internal_nonce') ORDER BY 1,2;
SELECT c.relname, x.conname, pg_get_constraintdef(x.oid) AS definition
FROM pg_constraint x JOIN pg_class c ON c.oid=x.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relname IN ('a2_guest_exchange_limit','a2_guest_internal_nonce') ORDER BY 1,2;
SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public'
 AND tablename IN ('a2_guest_exchange_limit','a2_guest_internal_nonce') ORDER BY 1,2;
SELECT c.relname, p.privilege, has_table_privilege('mvdw_capture_app',c.oid,p.privilege) AS effective
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
CROSS JOIN (VALUES ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER')) p(privilege)
WHERE n.nspname='public' AND c.relname IN ('a2_guest_exchange_limit','a2_guest_internal_nonce') ORDER BY 1,2;
SELECT pg_get_userbyid(d.defaclrole) AS owner, n.nspname, d.defaclobjtype, d.defaclacl
FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace ORDER BY 1,2,3;
COMMIT;
'@
Write-Output (D ($prefix + @('exec','-i',$pg.id,'psql','-X','-w','-U','medusa','-d','medusa','-v','ON_ERROR_STOP=1','-P','pager=off')) $sql)
foreach ($name in @('guest-exchange-limits.sql','guest-internal-replay.sql')) {
    $path = Join-Path $PSScriptRoot "../../medusa/apps/backend/src/modules/stripe-reconciliation/prepared-migrations/$name"
    Write-Output ("SQL_SHA256={0} {1}" -f $name,(Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant())
}
Write-Output 'GUEST_STEP_5_READ_ONLY_INVENTORY=SUCCESS'
Write-Output 'SCHEMA_BACKUP_SECRETS_RELOAD_HTTP=NOT_EXECUTED'
