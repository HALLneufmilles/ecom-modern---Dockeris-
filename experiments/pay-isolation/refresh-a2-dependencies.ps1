# Rebuild only the laboratory dependency image from locally pinned images.
# No application build, pull, database access or test execution.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
foreach ($key in @('DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH')) {
    if ([Environment]::GetEnvironmentVariable($key)) { throw "Ambiguous Docker target: $key" }
}
function Invoke-LocalDocker([string[]]$Arguments) {
    $saved=$ErrorActionPreference
    try { $ErrorActionPreference='Continue'; $output=@(& docker @Arguments 2>&1); $code=$LASTEXITCODE }
    finally { $ErrorActionPreference=$saved }
    if ($code -ne 0) { throw 'Docker operation failed; no automatic retry.' }
    return ($output | ForEach-Object { $_.ToString() }) -join "`n"
}
$root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
if ([IO.Path]::GetFullPath((Get-Location).Path).TrimEnd('\','/') -cne $root.TrimEnd('\','/')) { throw 'Run from repository root.' }
$context=Invoke-LocalDocker @('context','show')
if ($context -notmatch '^[\w.-]+$') { throw 'Invalid Docker context.' }
$endpoint=Invoke-LocalDocker @('context','inspect',$context,'--format','{{.Endpoints.docker.Host}}')
if ($endpoint -notin @('npipe:////./pipe/docker_engine','npipe:////./pipe/dockerDesktopLinuxEngine')) { throw 'Local Docker Engine required.' }
$manifest=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48/manifest.json') -Raw | ConvertFrom-Json
$engine=Invoke-LocalDocker @('--context',$context,'info','--format','{{.ID}}')
if ($engine -cne $manifest.engine) { throw 'Docker Engine differs from the reviewed laboratory.' }
$source=(Invoke-LocalDocker @('--context',$context,'image','inspect','ecom-modern-dockerise-medusa:latest','--format','{{json .}}')) | ConvertFrom-Json
$node=(Invoke-LocalDocker @('--context',$context,'image','inspect','node:22.23.2-bookworm-slim','--format','{{json .}}')) | ConvertFrom-Json
foreach ($image in @($source,$node)) {
    if ($image.Id -notmatch '^sha256:[a-f0-9]{64}$' -or $image.Os -ne 'linux') { throw 'Required local Linux image unavailable.' }
}
$lock=(Get-FileHash -LiteralPath (Join-Path $root 'medusa/package-lock.json') -Algorithm SHA256).Hash.ToLowerInvariant()
$recipe=(Get-FileHash -LiteralPath (Join-Path $PSScriptRoot 'dependencies.Dockerfile') -Algorithm SHA256).Hash.ToLowerInvariant()
$directory=Join-Path ([IO.Path]::GetTempPath()) ('a2-dependencies-'+[guid]::NewGuid().ToString('N'))
[void](New-Item -ItemType Directory -Path $directory)
$dockerfile=Join-Path $directory 'Dockerfile'
$previous=[Environment]::GetEnvironmentVariable('DOCKER_BUILDKIT','Process')
try {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'dependencies.Dockerfile') -Destination $dockerfile
    $env:DOCKER_BUILDKIT='0'
    [void](Invoke-LocalDocker @('--context',$context,'build','--network','none','--pull=false','--force-rm',
        '--build-arg',"SOURCE_IMAGE=$($source.Id)",'--build-arg',"NODE_IMAGE=$($node.Id)",
        '--build-arg',"LOCK_SHA=$lock",'--build-arg',"RECIPE_SHA=$recipe",'-t','mvdw-a2-dependencies:local',$directory))
    $image=(Invoke-LocalDocker @('--context',$context,'image','inspect','mvdw-a2-dependencies:local','--format','{{json .}}')) | ConvertFrom-Json
    if ($image.Config.Labels.'mvdw.a2.dependencies.source' -cne $source.Id -or
        $image.Config.Labels.'mvdw.a2.dependencies.lock' -cne $lock -or
        $image.Config.Labels.'mvdw.a2.dependencies.recipe' -cne $recipe) { throw 'Rebuilt image provenance mismatch.' }
    $current=Invoke-LocalDocker @('--context',$context,'image','inspect','ecom-modern-dockerise-medusa:latest','--format','{{.Id}}')
    if ($current -cne $source.Id) { throw 'Medusa source image changed during build.' }
    Write-Output 'A2_DEPENDENCY_REFRESH=SUCCESS'
} finally {
    [Environment]::SetEnvironmentVariable('DOCKER_BUILDKIT',$previous,'Process')
    if (Test-Path -LiteralPath $dockerfile) { Remove-Item -LiteralPath $dockerfile }
    Remove-Item -LiteralPath $directory
}
