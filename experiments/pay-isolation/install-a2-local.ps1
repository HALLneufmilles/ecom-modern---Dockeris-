param([switch]$ResumeBootstrapFailure)
# Explicit installation only. No backup, restore, Compose build or activation.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
if ([IO.Path]::GetFullPath((Get-Location).Path) -cne $repo) { throw 'Run from repository root.' }
function Docker-Checked([string[]]$Arguments, [string]$InputText = '') {
    $previous = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        if ($InputText) { $output = $InputText | & docker @Arguments 2>&1 }
        else { $output = & docker @Arguments 2>&1 }
        $code = $LASTEXITCODE
    } finally { $ErrorActionPreference = $previous }
    if ($code -ne 0) {
        # Allowlisted diagnostics only; raw output can contain SQL/passwords.
        foreach ($line in $output) {
            if ($line.ToString() -match '^A2_LOCAL_[A-Z_]+(?:=SUCCESS|_FAILED phase=[a-z-]+ code=[A-Z0-9_]+ rolesCommitted=(?:true|false))$') { Write-Host $line.ToString() }
        }
        throw "Local A2 installation stopped (Docker exit $code). Keep the protected credentials; do not rerun blindly."
    }
    return ($output | ForEach-Object { $_.ToString() }) -join "`n"
}
foreach ($key in @('DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH')) {
    if ([Environment]::GetEnvironmentVariable($key)) { throw "Ambiguous Docker override: $key" }
}
$context = (Docker-Checked @('context','show')).Trim()
$prefix = @('--context',$context)
$endpoint = (Docker-Checked ($prefix + @('context','inspect',$context,'--format','{{.Endpoints.docker.Host}}'))).Trim()
if ($endpoint -notin @('npipe:////./pipe/docker_engine','npipe:////./pipe/dockerDesktopLinuxEngine')) { throw 'Local Docker endpoint required.' }
$manifest = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48/manifest.json') -Raw | ConvertFrom-Json
if ((Docker-Checked ($prefix + @('info','--format','{{.ID}}'))).Trim() -cne $manifest.engine) { throw 'Docker Engine identity mismatch.' }
$pg = Docker-Checked ($prefix + @('inspect','--format','{{json .}}','ecom-modern-postgres')) | ConvertFrom-Json
$backend = Docker-Checked ($prefix + @('inspect','--format','{{json .}}','ecom-modern-medusa')) | ConvertFrom-Json
foreach ($target in @($pg,$backend)) {
    if ($target.Id -notmatch '^[a-f0-9]{64}$' -or -not $target.State.Running) { throw 'Expected running local service missing.' }
}
if ($pg.Config.Labels.'com.docker.compose.service' -cne 'postgres' -or
    $backend.Config.Labels.'com.docker.compose.service' -cne 'medusa' -or
    $pg.Config.Labels.'com.docker.compose.project' -cne 'ecom-modern-dockerise' -or
    $backend.Config.Labels.'com.docker.compose.project' -cne 'ecom-modern-dockerise') { throw 'Local Compose service identity mismatch.' }
# The user-approved inventory is the baseline; this check detects drift only.
$sql = 'BEGIN READ ONLY; SET LOCAL statement_timeout=''5s''; SELECT name FROM public.mikro_orm_migrations ORDER BY name; COMMIT;'
$names = Docker-Checked ($prefix + @('exec','-i',$pg.Id,'psql','-X','-qAt','-w','-U','medusa','-d','medusa','-v','ON_ERROR_STOP=1')) $sql
$history = @($names -split '\r?\n' | Where-Object { $_ })
if ($history.Count -ne 184 -or @($history | Where-Object { $_ -notmatch '^(InitialSetup|Migration)[A-Za-z0-9_]+$' }).Count) { throw 'Historical migration inventory differs; no installation.' }
$sha = [Security.Cryptography.SHA256]::Create()
try { $historyHash = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -InputObject $history -Compress)))).Replace('-','').ToLowerInvariant() } finally { $sha.Dispose() }
if ($historyHash -cne '00d6d98ff946acdc98c08249e8a4d7bc6ad2499b8763fb1e2678dc7a585b8def') { throw 'Historical migration names differ from the approved inventory.' }
$systemIdentifier = (Docker-Checked ($prefix + @('exec',$pg.Id,'psql','-X','-qAt','-w','-U','medusa','-d','medusa','-v','ON_ERROR_STOP=1','-c','SELECT system_identifier FROM pg_control_system();'))).Trim()
if ($systemIdentifier -notmatch '^[0-9]{10,24}$') { throw 'PostgreSQL cluster identity unavailable.' }
function New-Password {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return [BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant()
}
$folder = Join-Path $env:LOCALAPPDATA 'MVDW/A2-local'
$credentialFile = Join-Path $folder 'postgres.env'
if ($ResumeBootstrapFailure) {
    if (-not (Test-Path -LiteralPath $credentialFile -PathType Leaf)) { throw 'Protected credentials from the failed bootstrap are required.' }
    $allowedSids = @([Security.Principal.WindowsIdentity]::GetCurrent().User.Value,'S-1-5-18')
    foreach ($entry in @($folder,$credentialFile)) {
        if ((Get-Item -LiteralPath $entry).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Credential links are forbidden.' }
        $existingAcl = Get-Acl -LiteralPath $entry
        foreach ($rule in $existingAcl.Access) {
            if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -notin $allowedSids) {
                throw 'Credential access permissions are not restricted.'
            }
        }
    }
    if (-not (Get-Acl -LiteralPath $folder).AreAccessRulesProtected) { throw 'Credential directory inheritance must be disabled.' }
    $lines = [IO.File]::ReadAllLines($credentialFile)
    if ($lines.Count -ne 2 -or $lines[0] -cnotmatch '^A2_DATABASE_URL=postgresql://mvdw_capture_app:([a-f0-9]{64})@postgres:5432/medusa$') { throw 'Unexpected protected credential format.' }
    $appPassword = $Matches[1]
    if ($lines[1] -cnotmatch '^A2_MIGRATOR_PASSWORD=([a-f0-9]{64})$') { throw 'Unexpected protected migrator credential format.' }
    $migrationPassword = $Matches[1]
} else {
if (Test-Path -LiteralPath $folder) { throw 'A2 credential directory already exists. Inspect the preceding installation before proceeding.' }
[IO.Directory]::CreateDirectory($folder) | Out-Null
$acl = New-Object Security.AccessControl.DirectorySecurity
$acl.SetAccessRuleProtection($true,$false)
foreach ($sid in @([Security.Principal.WindowsIdentity]::GetCurrent().User, (New-Object Security.Principal.SecurityIdentifier 'S-1-5-18'))) {
    $rule = New-Object Security.AccessControl.FileSystemAccessRule($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow')
    $acl.AddAccessRule($rule)
}
Set-Acl -LiteralPath $folder -AclObject $acl
$appPassword = New-Password
$migrationPassword = New-Password
[IO.File]::WriteAllText($credentialFile,"A2_DATABASE_URL=postgresql://mvdw_capture_app:${appPassword}@postgres:5432/medusa`nA2_MIGRATOR_PASSWORD=$migrationPassword`n",(New-Object Text.UTF8Encoding($false)))
}
$assets = @{}
$prepared = Join-Path $repo 'medusa/apps/backend/src/modules/stripe-reconciliation/prepared-migrations'
foreach ($name in @('Migration20261107000000.js','Migration20261108000000.js','Migration20261110000000.js','Migration20261110010000.js','capture-r63.sql','refund-recovery.sql','stripe-refund-evidence.sql','checkout-receipt.sql')) {
    $file = Join-Path $prepared $name
    $assets[$name] = @{ base64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($file)); sha256 = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() }
}
if ($assets['capture-r63.sql'].sha256 -cne '40f8a30f262653a8174f8156226fbc7f23e2e79e93285813f30a38720b2307a1') { throw 'Capture SQL changed.' }
$payload = @{nonce=[Guid]::NewGuid().ToString('N'); appPassword=$appPassword; migrationPassword=$migrationPassword;
    historyHash=$historyHash; systemIdentifier=$systemIdentifier; assets=$assets; source=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'install-a2-local-runtime.cjs'))} | ConvertTo-Json -Depth 6 -Compress
$bootstrap = 'const fs=require(''node:fs''),Module=require(''node:module'');const p=JSON.parse(fs.readFileSync(0,''utf8''));const m=new Module(''/medusa/a2-explicit-install.cjs'');m.filename=''/medusa/a2-explicit-install.cjs'';m.paths=Module._nodeModulePaths(''/medusa'');m._compile(p.source,m.filename);m.exports.install(p).catch(()=>{console.error(''A2_LOCAL_INSTALL_FAILED phase=cleanup code=FAILED rolesCommitted=true'');process.exitCode=1});'
Docker-Checked ($prefix + @('exec','-i','-w','/medusa',$backend.Id,'node','-e',$bootstrap)) $payload | Write-Output
Write-Output 'A2_LOCAL_CREDENTIALS=PROTECTED_OUTSIDE_REPOSITORY'
