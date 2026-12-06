param([switch]$Provisioning, [switch]$Lifecycle, [switch]$Storefront, [switch]$Catalogue)

$ErrorActionPreference = 'Stop'
if (@($Provisioning, $Lifecycle, $Storefront, $Catalogue).Where({ $_ }).Count -gt 1) { throw 'Select only one staff test mode.' }
$docker = (Get-Command docker.exe -ErrorAction Stop).Source
$node = (Get-Command node.exe -ErrorAction Stop).Source
$dockerTarget = @('--host', 'npipe:////./pipe/dockerDesktopLinuxEngine')
$suffix = [Guid]::NewGuid().ToString('N').Substring(0, 16)
$container = "mvdw-staff-auth-$suffix"
$database = "mvdw_staff_it_$suffix"
$password = [Guid]::NewGuid().ToString('N') + [Guid]::NewGuid().ToString('N')
$image = 'postgres:15-alpine'
$backend = Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')
$environment = @{
    POSTGRES_PASSWORD = $password
    DB_HOST = '127.0.0.1'
    DB_USERNAME = 'mvdw_staff_test'
    DB_PASSWORD = $password
    MVDW_STAFF_TEST_DB = $database
    MVDW_STAFF_TEST_PROVISIONING = if ($Provisioning -or $Lifecycle -or $Storefront -or $Catalogue) { 'true' } else { $null }
    NODE_ENV = 'test'
    DATABASE_URL = $null
    DB_TEMP_NAME = $null
    DB_PORT = $null
    PORT = $null
}
$previous = @{}
$created = $false
$locationPushed = $false
try {
    foreach ($name in $environment.Keys) {
        $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
        [Environment]::SetEnvironmentVariable($name, $environment[$name], 'Process')
    }
    & $docker @dockerTarget run --pull never --detach --name $container --label "mvdw.staff-auth.test=$suffix" --tmpfs /var/lib/postgresql/data --publish '127.0.0.1::5432' --env 'POSTGRES_USER=mvdw_staff_test' --env 'POSTGRES_DB=postgres' --env POSTGRES_PASSWORD $image | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Disposable PostgreSQL creation failed. The image must already exist locally.' }
    $created = $true

    $identity = & $docker @dockerTarget inspect --format '{{index .Config.Labels "mvdw.staff-auth.test"}}|{{.Config.Image}}|{{json .Mounts}}|{{json .HostConfig.Tmpfs}}' $container
    if ($LASTEXITCODE -ne 0) { throw 'Cannot verify disposable PostgreSQL identity.' }
    $label, $actualImage, $mountJson, $tmpfsJson = $identity -split '\|', 4
    $tmpfs = $tmpfsJson | ConvertFrom-Json
    $mounts = $mountJson | ConvertFrom-Json
    if ($label -ne $suffix -or $actualImage -ne $image -or
        $tmpfs.PSObject.Properties.Name -notcontains '/var/lib/postgresql/data' -or
        @($mounts | Where-Object Type -ne 'tmpfs').Count -ne 0) {
        throw 'Unexpected container identity or mounts. Refusing to run the test.'
    }
    $binding = & $docker @dockerTarget port $container 5432/tcp
    if ($LASTEXITCODE -ne 0 -or "$binding" -cnotmatch '^127\.0\.0\.1:(\d{1,5})$') {
        throw 'Unexpected PostgreSQL port binding. Refusing to run the test.'
    }
    $env:DB_PORT = $Matches[1]
    $env:DATABASE_URL = "postgresql://mvdw_staff_test:${password}@127.0.0.1:$($env:DB_PORT)/$database"
    $ready = $false
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        & $docker @dockerTarget exec $container pg_isready -h 127.0.0.1 -U mvdw_staff_test -d postgres *> $null
        if ($LASTEXITCODE -eq 0) { $ready = $true; break }
        Start-Sleep -Seconds 1
    }
    if (-not $ready) { throw 'Disposable PostgreSQL did not become ready.' }

    Push-Location $backend
    $locationPushed = $true
    # Avoid loading the normal backend test environment and its .env files.
    $spec = if ($Provisioning -or $Lifecycle -or $Storefront -or $Catalogue) { 'staff-provisioning.spec.ts' } else { 'staff-auth.spec.ts' }
    $selection = if ($Provisioning) { @('--testNamePattern', 'reserves one named pending account') } elseif ($Lifecycle) { @('--testNamePattern', 'activates once') } elseif ($Storefront) { @('--testNamePattern', 'protects the storefront') }
    if ($Catalogue) { $selection = @('--testNamePattern', 'links company catalogue') }
    & $node --experimental-vm-modules ../../node_modules/jest/bin/jest.js --config integration-tests/fixtures/staff-auth/jest.config.cjs --runInBand --forceExit --runTestsByPath "integration-tests/http/$spec" @selection
    if ($LASTEXITCODE -ne 0) { throw 'Staff Auth integration test failed.' }
} finally {
    if ($locationPushed) { Pop-Location }
    foreach ($name in $previous.Keys) {
        [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process')
    }
    if ($created) {
        $label = & $docker @dockerTarget inspect --format '{{index .Config.Labels "mvdw.staff-auth.test"}}' $container
        if ($LASTEXITCODE -ne 0 -or $label -ne $suffix) {
            throw "Could not verify ownership for cleanup of ${container}."
        }
        & $docker @dockerTarget rm --force $container | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "Could not clean up ${container}." }
    }
}
