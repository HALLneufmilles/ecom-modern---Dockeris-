param(
    [Parameter(Mandatory=$true)][ValidateSet('Backup','Schema')][string]$Phase,
    [string]$Receipt = ''
)
# Explicit step 5 operations only. No activation, migration runner or business DML.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
if ([IO.Path]::GetFullPath((Get-Location).Path) -cne $repo) { throw 'Run from repository root.' }
$stage = 'identity'
function D([string[]]$Arguments, [string]$InputText = '') {
    $previous = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        if ($InputText) { $result = $InputText | & docker @Arguments 2>&1 }
        else { $result = & docker @Arguments 2>&1 }
        $code = $LASTEXITCODE
    } finally { $ErrorActionPreference = $previous }
    # Never forward raw Docker/SQL output (credentials or commercial data).
    if ($code -ne 0) { throw "Guest step 5 stopped: stage=$script:stage exit=$code. Keep artifacts; do not rerun blindly." }
    return ($result | ForEach-Object { $_.ToString() }) -join "`n"
}
function Hash([string]$Path) { return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() }
function No-Link([string]$Path) {
    $item = Get-Item -LiteralPath $Path -Force
    while ($null -ne $item) {
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Linked artifact path forbidden.' }
        if ($item -is [IO.DirectoryInfo]) { $item = $item.Parent }
        else { $item = $item.Directory }
    }
}
$allowed = @([Security.Principal.WindowsIdentity]::GetCurrent().User.Value,'S-1-5-18')
function Check-Private([string]$Path) {
    No-Link $Path
    $acl = Get-Acl -LiteralPath $Path
    foreach ($rule in $acl.Access) {
        if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -notin $script:allowed) {
            throw 'Artifact permissions are not restricted to current user and SYSTEM.'
        }
    }
}
foreach ($key in @('DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH')) {
    if ([Environment]::GetEnvironmentVariable($key)) { throw "Ambiguous Docker override: $key" }
}
$context = (D @('context','show')).Trim()
if ($context -cne 'desktop-linux') { throw 'Approved desktop-linux context required.' }
$docker = @('--context',$context)
$endpoint = (D ($docker + @('context','inspect',$context,'--format','{{.Endpoints.docker.Host}}'))).Trim()
if ($endpoint -notin @('npipe:////./pipe/docker_engine','npipe:////./pipe/dockerDesktopLinuxEngine')) { throw 'Local Engine required.' }
$manifest = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48/manifest.json') -Raw | ConvertFrom-Json
if ((D ($docker + @('info','--format','{{.ID}}'))).Trim() -cne $manifest.engine) { throw 'Engine identity changed.' }
$pg = D ($docker + @('inspect','--format','{{json .}}','ecom-modern-postgres')) | ConvertFrom-Json
if ($pg.Id -cne '4d70e6fec7e05b7096caffa18fef584a66edac1db3857e981c932efe82c4dd6f' -or
    -not $pg.State.Running -or $pg.State.Health.Status -cne 'healthy' -or
    $pg.Config.Labels.'com.docker.compose.project' -cne 'ecom-modern-dockerise' -or
    $pg.Config.Labels.'com.docker.compose.service' -cne 'postgres' -or
    $pg.Image -cne $manifest.imageId) { throw 'Approved PostgreSQL target changed.' }
$container = $pg.Id
$pg = $null
function SQL([string]$Text) {
    return D ($script:docker + @('exec','-i',$script:container,'psql','-X','-qAt','-w','-U','medusa','-d','medusa','-v','ON_ERROR_STOP=1')) $Text
}
# Short write-boundary guard, not a repeat of phase 5.1 inventory.
$identity = (SQL "BEGIN READ ONLY; SET LOCAL statement_timeout='5s'; SELECT current_database() || ':' || system_identifier FROM pg_control_system(); COMMIT;").Trim()
if ($identity -cne 'medusa:7674631945655078946') { throw 'Database cluster identity changed.' }
$assets = [ordered]@{
    'guest-exchange-limits.sql' = '17fb4c4a0b4b0348ae166a841be6c6c138a869d3e20e5b49f7dda0dc27de544c'
    'guest-internal-replay.sql' = '6e05412a61fa51be695bd91544edd937714792277f5cad2fa3c81cbef5a23508'
}
$content = @{}
foreach ($name in $assets.Keys) {
    $file = Join-Path $repo "medusa/apps/backend/src/modules/stripe-reconciliation/prepared-migrations/$name"
    if ((Hash $file) -cne $assets[$name]) { throw 'Approved SQL fingerprint changed.' }
    $content[$name] = [IO.File]::ReadAllText($file)
}
$root = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'MVDW/A2-guest-step5'))
if ($root.StartsWith($repo + [IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) { throw 'Artifacts must be outside repository.' }
if ($Phase -eq 'Backup') {
    if ($Receipt) { throw 'Backup does not accept an existing receipt.' }
    $stage = 'protected-backup-directory'
    # Never weaken permissions of an existing backup directory.
    if (-not (Test-Path -LiteralPath $root)) {
        $parent = Split-Path -Parent $root
        [IO.Directory]::CreateDirectory($parent) | Out-Null
        No-Link $parent
        [IO.Directory]::CreateDirectory($root) | Out-Null
        $acl = New-Object Security.AccessControl.DirectorySecurity
        $acl.SetAccessRuleProtection($true,$false)
        foreach ($sidText in $allowed) {
            $sid = New-Object Security.Principal.SecurityIdentifier $sidText
            $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow')))
        }
        Set-Acl -LiteralPath $root -AclObject $acl
    }
    Check-Private $root
    if (-not (Get-Acl -LiteralPath $root).AreAccessRulesProtected) { throw 'Backup root inheritance must be disabled.' }
    $nonce = [Guid]::NewGuid().ToString('N')
    $folder = Join-Path $root $nonce
    [IO.Directory]::CreateDirectory($folder) | Out-Null
    Check-Private $folder
    $archive = Join-Path $folder 'medusa.dump'
    $Receipt = Join-Path $folder 'receipt.json'
    $remote = "/tmp/guest-step5-$nonce"
    $stage = 'database-backup'
    D ($docker + @('exec',$container,'mkdir','-m','700',$remote)) | Out-Null
    # umask is set before pg_dump creates its archive; no world-readable window.
    D ($docker + @('exec',$container,'sh','-c',"umask 077; exec pg_dump -w -U medusa -d medusa --format=custom --file=$remote/medusa.dump")) | Out-Null
    $stage = 'archive-list'
    $listing = D ($docker + @('exec',$container,'pg_restore','--list',"$remote/medusa.dump"))
    if ($listing -notmatch 'TABLE DATA public' -or $listing -notmatch 'mikro_orm_migrations') { throw 'Backup archive inventory incomplete.' }
    $listing = $null
    $stage = 'archive-copy-and-integrity'
    $remoteHash = (D ($docker + @('exec',$container,'sha256sum',"$remote/medusa.dump"))).Trim().Split(' ')[0]
    if ($remoteHash -cnotmatch '^[a-f0-9]{64}$') { throw 'Remote backup hash unavailable.' }
    D ($docker + @('cp',"${container}:$remote/medusa.dump",$archive)) | Out-Null
    Check-Private $archive
    $localHash = Hash $archive
    $size = (Get-Item -LiteralPath $archive).Length
    if ($localHash -cne $remoteHash -or $size -le 0) { throw 'Backup integrity failed; copies retained.' }
    $proof = [ordered]@{ format='guest-step5-backup-v1'; createdUtc=[DateTime]::UtcNow.ToString('o'); engine=$manifest.engine;
        container=$container; identity=$identity; archive=$archive; sha256=$localHash; bytes=$size; archiveList='SUCCESS'; sql=$assets }
    [IO.File]::WriteAllText($Receipt,($proof | ConvertTo-Json -Depth 5),(New-Object Text.UTF8Encoding($false)))
    Check-Private $Receipt
    # Only delete this run's integrity-checked temporary copy, never host backups.
    if ($remote -cnotmatch '^/tmp/guest-step5-[a-f0-9]{32}$') { throw 'Temporary path refused.' }
    D ($docker + @('exec',$container,'rm','--',"$remote/medusa.dump")) | Out-Null
    D ($docker + @('exec',$container,'rmdir','--',$remote)) | Out-Null
    Write-Output 'GUEST_STEP_5_2_BACKUP=SUCCESS'
    Write-Output 'ARCHIVE_LIST_AND_SHA256=SUCCESS'
    Write-Output "RECEIPT=$Receipt"
    Write-Output "SHA256=$localHash BYTES=$size"
    Write-Output 'RESTORE_REHEARSAL=NOT_VALIDATED'
    Write-Output 'SCHEMA_SECRETS_RELOAD_HTTP=NOT_EXECUTED'
    return
}
$stage = 'backup-proof'
if (-not $Receipt) { throw 'Schema requires the successful backup receipt.' }
$Receipt = [IO.Path]::GetFullPath($Receipt)
$relative = $Receipt.Substring([Math]::Min($root.Length,$Receipt.Length))
if (-not $Receipt.StartsWith($root + [IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase) -or
    $relative -notmatch '^\\[a-f0-9]{32}\\receipt\.json$') { throw 'Unexpected receipt location.' }
Check-Private $root
Check-Private (Split-Path -Parent $Receipt)
Check-Private $Receipt
$proof = Get-Content -LiteralPath $Receipt -Raw | ConvertFrom-Json
$archive = Join-Path (Split-Path -Parent $Receipt) 'medusa.dump'
Check-Private $archive
if ($proof.format -cne 'guest-step5-backup-v1' -or $proof.engine -cne $manifest.engine -or
    $proof.container -cne $container -or $proof.identity -cne $identity -or $proof.archive -cne $archive -or
    $proof.archiveList -cne 'SUCCESS' -or $proof.sha256 -cne (Hash $archive) -or
    $proof.bytes -ne (Get-Item -LiteralPath $archive).Length -or $proof.bytes -le 0) { throw 'Backup proof refused.' }
foreach ($name in $assets.Keys) {
    if ($proof.sql.$name -cne $assets[$name]) { throw 'Backup SQL binding changed.' }
}
$stage = 'two-table-transaction'
$before = @'
BEGIN;
SET LOCAL statement_timeout='15s';
SET LOCAL lock_timeout='3s';
SELECT pg_advisory_xact_lock(741905, 52);
DO $$ BEGIN
 IF current_database()<>'medusa' OR (SELECT system_identifier::text FROM pg_control_system())<>'7674631945655078946'
 THEN RAISE EXCEPTION 'identity changed'; END IF;
 IF to_regclass('public.a2_guest_exchange_limit') IS NOT NULL OR to_regclass('public.a2_guest_internal_nonce') IS NOT NULL
 THEN RAISE EXCEPTION 'objects already present; inspect, never rerun blindly'; END IF;
 IF (SELECT count(*) FROM public.mikro_orm_migrations)<>184 OR
 (SELECT count(*) FROM capture_migrations.history WHERE name IN ('Migration20261107000000','Migration20261108000000','Migration20261110000000','Migration20261110010000'))<>4
 THEN RAISE EXCEPTION 'migration baseline changed'; END IF;
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='mvdw_capture_app' AND rolcanlogin AND NOT rolinherit
 AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls)
 OR pg_has_role('mvdw_capture_app','mvdw_capture_owner','MEMBER') OR pg_has_role('mvdw_capture_app','mvdw_capture_migrator','MEMBER')
 OR has_schema_privilege('mvdw_capture_app','public','CREATE')
 THEN RAISE EXCEPTION 'runtime isolation changed'; END IF;
END $$;
SET LOCAL ROLE mvdw_capture_owner;
'@
$after = @'
REVOKE ALL ON public.a2_guest_exchange_limit, public.a2_guest_internal_nonce FROM PUBLIC, mvdw_capture_app;
GRANT SELECT, INSERT, UPDATE ON public.a2_guest_exchange_limit TO mvdw_capture_app;
GRANT INSERT ON public.a2_guest_internal_nonce TO mvdw_capture_app;
GRANT SELECT (nonce_hash) ON public.a2_guest_internal_nonce TO mvdw_capture_app;
RESET ROLE;
DO $$ DECLARE t text; p text; BEGIN
 FOREACH t IN ARRAY ARRAY['a2_guest_exchange_limit','a2_guest_internal_nonce'] LOOP
  IF (SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid=('public.'||t)::regclass)<>'mvdw_capture_owner'
  THEN RAISE EXCEPTION 'unexpected owner'; END IF;
  IF EXISTS (SELECT FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a
   WHERE c.oid=('public.'||t)::regclass AND a.grantee NOT IN
   ((SELECT oid FROM pg_roles WHERE rolname='mvdw_capture_owner'),(SELECT oid FROM pg_roles WHERE rolname='mvdw_capture_app')))
  THEN RAISE EXCEPTION 'unexpected default grants; no global ACL change permitted'; END IF;
  FOREACH p IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
   IF has_table_privilege('mvdw_capture_app','public.'||t,p) IS DISTINCT FROM
    (p='INSERT' OR (t='a2_guest_exchange_limit' AND p IN ('SELECT','UPDATE')))
   THEN RAISE EXCEPTION 'effective privileges mismatch'; END IF;
  END LOOP;
 END LOOP;
 IF NOT has_column_privilege('mvdw_capture_app','public.a2_guest_internal_nonce','nonce_hash','SELECT')
 OR has_column_privilege('mvdw_capture_app','public.a2_guest_internal_nonce','expires_at','SELECT')
 THEN RAISE EXCEPTION 'nonce column privileges mismatch'; END IF;
END $$;
COMMIT;
SELECT 'GUEST_STEP_5_3_SCHEMA=SUCCESS';
'@
# No general Medusa migrator, no ledger writes, only the two hash-locked assets.
$result = SQL ($before + "`n" + $content['guest-exchange-limits.sql'] + "`n" + $content['guest-internal-replay.sql'] + "`n" + $after)
if (($result -split '\r?\n') -cnotcontains 'GUEST_STEP_5_3_SCHEMA=SUCCESS') { throw 'Commit outcome uncertain; inspect before retry.' }
Write-Output 'GUEST_STEP_5_3_SCHEMA=SUCCESS'
Write-Output 'TWO_TABLES_AND_MINIMAL_EFFECTIVE_PRIVILEGES=SUCCESS'
Write-Output 'SECRETS_RELOAD_HTTP=NOT_EXECUTED'
