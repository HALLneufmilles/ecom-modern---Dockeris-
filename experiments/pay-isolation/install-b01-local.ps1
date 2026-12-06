param([switch]$Inspect, [switch]$Catalogue)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
if ((Get-Location).Path -cne $repo) { throw 'Run this command from the repository root.' }

function Invoke-CheckedDocker {
    param([string[]]$Arguments, [string]$Payload)
    if ($Payload) { $result = $Payload | & docker @Arguments }
    else { $result = & docker @Arguments }
    if ($LASTEXITCODE -ne 0) { throw "Scoped A2 Docker operation failed (exit $LASTEXITCODE)." }
    return ($result -join "`n")
}

foreach ($key in @('DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH')) {
    if ([Environment]::GetEnvironmentVariable($key)) { throw 'Unexpected Docker environment override.' }
}
$context = (Invoke-CheckedDocker -Arguments @('context', 'show')).Trim()
$dockerTarget = @('--context', $context)
$endpoint = (Invoke-CheckedDocker -Arguments ($dockerTarget + @('context', 'inspect', $context, '--format', '{{.Endpoints.docker.Host}}'))).Trim()
if ($endpoint -notin @('npipe:////./pipe/docker_engine', 'npipe:////./pipe/dockerDesktopLinuxEngine')) { throw 'Local Docker Engine required.' }
$manifest = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48/manifest.json') | ConvertFrom-Json
if ((Invoke-CheckedDocker -Arguments ($dockerTarget + @('info', '--format', '{{.ID}}'))).Trim() -cne $manifest.engine) {
    throw 'Docker Engine identity differs from A2.'
}
$container = 'ecom-modern-medusa'
$format = '{{.State.Running}}|{{index .Config.Labels "com.docker.compose.project"}}|{{index .Config.Labels "com.docker.compose.service"}}'
if ((Invoke-CheckedDocker -Arguments ($dockerTarget + @('inspect', '--format', $format, $container))).Trim() -cne 'true|ecom-modern-dockerise|medusa') {
    throw 'The expected local Medusa service is unavailable.'
}

$folder = Join-Path $env:LOCALAPPDATA 'MVDW/A2-local'
$credentials = Join-Path $folder 'postgres.env'
$allowed = @([Security.Principal.WindowsIdentity]::GetCurrent().User.Value, 'S-1-5-18')
foreach ($entry in @($folder, $credentials)) {
    if ((Get-Item -LiteralPath $entry).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Credential links forbidden.' }
    foreach ($rule in (Get-Acl -LiteralPath $entry).Access) {
        if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -notin $allowed) {
            throw 'Unexpected access to the A2 credentials.'
        }
    }
}
if (-not (Get-Acl -LiteralPath $folder).AreAccessRulesProtected) { throw 'A2 credential folder permissions are not protected.' }
$lines = [IO.File]::ReadAllLines($credentials)
if ($lines.Count -ne 2 -or $lines[0] -cnotmatch '^A2_DATABASE_URL=postgresql://mvdw_capture_app:[a-f0-9]{64}@postgres:5432/medusa$' -or
    $lines[1] -cnotmatch '^A2_MIGRATOR_PASSWORD=[a-f0-9]{64}$') {
    throw 'Unexpected A2 credential file format.'
}
$sources = [ordered]@{}
foreach ($name in @('Migration20261205160000', 'Migration20261205161000')) {
    $source = Join-Path $repo "medusa/apps/backend/src/modules/store-staff/migrations/$name.ts"
    if ((Get-Item -LiteralPath $source).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Migration source links forbidden.' }
    $sources[$name] = [IO.File]::ReadAllText($source)
}
$payload = @{
    runtime = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'install-b01-local-runtime.cjs'))
    sources = $sources
    password = $lines[1].Substring('A2_MIGRATOR_PASSWORD='.Length)
    inspect = [bool]$Inspect
} | ConvertTo-Json -Compress -Depth 5
$bootstrap = 'const fs=require(''node:fs''),Module=require(''node:module'');const p=JSON.parse(fs.readFileSync(0,''utf8''));const m=new Module(''/medusa/install-b01-local-runtime.cjs'');m.paths=Module._nodeModulePaths(''/medusa'');m._compile(p.runtime,''/medusa/install-b01-local-runtime.cjs'');m.exports.install(p).catch(()=>{console.error(''B01_INSTALL=FAILED phase=runtime'');process.exitCode=1;});'
if ($Catalogue) {
    $payload = @{
        runtime = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'install-b02-local-runtime.cjs'))
        handles = @(([IO.File]::ReadAllText((Join-Path $repo 'medusa/apps/backend/import-data/catalog-product-metadata.json')) | ConvertFrom-Json).handle)
        indexSql = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'b02-company-product-uniqueness.sql'))
        password = $lines[1].Substring('A2_MIGRATOR_PASSWORD='.Length)
        inspect = [bool]$Inspect
    } | ConvertTo-Json -Compress -Depth 5
    $bootstrap = $bootstrap.Replace('install-b01-local-runtime', 'install-b02-local-runtime').Replace('B01_INSTALL', 'B02_INSTALL')
}
Invoke-CheckedDocker -Arguments ($dockerTarget + @('exec', '-i', '-w', '/medusa', $container, 'node', '-e', $bootstrap)) -Payload $payload
