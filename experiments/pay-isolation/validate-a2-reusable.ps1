# Build a dependency-only image from two existing local images, then run two
# sequential campaigns. No npm command, pull, repository build context or .env.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
foreach ($key in @('DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH')) {
    if ([Environment]::GetEnvironmentVariable($key)) { throw "Ambiguous Docker target: $key" }
}
function Invoke-LocalDocker([string[]]$Arguments) {
    $saved = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        $output = @(& docker @Arguments 2>&1)
        $code = $LASTEXITCODE
    } finally { $ErrorActionPreference = $saved }
    if ($code -ne 0) { throw "Docker operation failed: $($Arguments[0]). No automatic retry." }
    return ($output | ForEach-Object { $_.ToString() }) -join "`n"
}
$context = Invoke-LocalDocker @('context','show')
if ($context -notmatch '^[\w.-]+$') { throw 'Invalid context' }
$endpoint = Invoke-LocalDocker @('context','inspect',$context,'--format','{{.Endpoints.docker.Host}}')
if ($endpoint -notin @('npipe:////./pipe/docker_engine','npipe:////./pipe/dockerDesktopLinuxEngine')) { throw 'Local Engine required' }
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
if ([IO.Path]::GetFullPath((Get-Location).Path) -ne $root) { throw 'Run from repository root' }
$artifact = Join-Path $PSScriptRoot 'schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48/manifest.json'
$manifest = Get-Content -LiteralPath $artifact -Raw | ConvertFrom-Json
$engine = Invoke-LocalDocker @('--context',$context,'info','--format','{{.ID}}')
if ($engine -cne $manifest.engine) { throw 'Engine differs from the reviewed laboratory' }
$source = (Invoke-LocalDocker @('--context',$context,'image','inspect','ecom-modern-dockerise-medusa:latest','--format','{{json .}}')) | ConvertFrom-Json
$node = (Invoke-LocalDocker @('--context',$context,'image','inspect','node:22.23.2-bookworm-slim','--format','{{json .}}')) | ConvertFrom-Json
foreach ($image in @($source,$node)) {
    if ($image.Id -notmatch '^sha256:[a-f0-9]{64}$' -or $image.Os -ne 'linux') { throw 'Local Linux image missing' }
}
$lock = (Get-FileHash -LiteralPath (Join-Path $root 'medusa/package-lock.json') -Algorithm SHA256).Hash.ToLowerInvariant()
$recipe = (Get-FileHash -LiteralPath (Join-Path $PSScriptRoot 'dependencies.Dockerfile') -Algorithm SHA256).Hash.ToLowerInvariant()
$existing = Invoke-LocalDocker @('--context',$context,'image','ls','--quiet','--no-trunc','mvdw-a2-dependencies:local')
if (-not $existing) {
    $directory = Join-Path ([IO.Path]::GetTempPath()) ("a2-dependencies-" + [guid]::NewGuid().ToString('N'))
    [void](New-Item -ItemType Directory -Path $directory)
    $dockerfile = Join-Path $directory 'Dockerfile'
    $previous = [Environment]::GetEnvironmentVariable('DOCKER_BUILDKIT','Process')
    try {
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'dependencies.Dockerfile') -Destination $dockerfile
        # Classic builder resolves the pinned local image IDs directly. If this
        # builder is unavailable, fail rather than switching to a remote builder.
        $env:DOCKER_BUILDKIT = '0'
        $build = Invoke-LocalDocker @('--context',$context,'build','--network','none','--pull=false','--force-rm',
            '--build-arg',"SOURCE_IMAGE=$($source.Id)",'--build-arg',"NODE_IMAGE=$($node.Id)",
            '--build-arg',"LOCK_SHA=$lock",'--build-arg',"RECIPE_SHA=$recipe",'-t','mvdw-a2-dependencies:local',$directory)
        Write-Output 'DEPENDENCY_IMAGE_PREPARED=SUCCESS'
    } finally {
        [Environment]::SetEnvironmentVariable('DOCKER_BUILDKIT',$previous,'Process')
        if (Test-Path -LiteralPath $dockerfile) { Remove-Item -LiteralPath $dockerfile }
        Remove-Item -LiteralPath $directory # Nonrecursive, refuses unexpected files.
    }
}
$dependency = (Invoke-LocalDocker @('--context',$context,'image','inspect','mvdw-a2-dependencies:local','--format','{{json .}}')) | ConvertFrom-Json
if ($dependency.Config.Labels.'mvdw.a2.dependencies.source' -cne $source.Id -or
    $dependency.Config.Labels.'mvdw.a2.dependencies.lock' -cne $lock -or
    $dependency.Config.Labels.'mvdw.a2.dependencies.recipe' -cne $recipe) {
    throw 'Dependency image provenance changed; explicit rebuild required'
}
for ($campaign = 1; $campaign -le 2; $campaign++) {
    $current = Invoke-LocalDocker @('--context',$context,'image','inspect','mvdw-a2-dependencies:local','--format','{{.Id}}')
    if ($current -cne $dependency.Id) { throw 'Dependency image changed between campaigns' }
    Write-Output "A2_CAMPAIGN=$campaign DEPENDENCY_IMAGE=$current"
    $timer = [Diagnostics.Stopwatch]::StartNew()
    & (Join-Path $PSScriptRoot 'validate-medusa-isolated.ps1')
    $timer.Stop()
    Write-Output "A2_CAMPAIGN=$campaign SUCCESS ELAPSED_SECONDS=$($timer.Elapsed.TotalSeconds)"
}
Write-Output 'A2_REUSABLE_LAB=SUCCESS'
