param([switch]$PaymentTrackingRegression, [switch]$OrchestrationIntegration, [switch]$FirstGuestAccessIntegration)

$ErrorActionPreference = 'Stop'
if (@($PaymentTrackingRegression, $OrchestrationIntegration, $FirstGuestAccessIntegration).Where({ $_ }).Count -gt 1) { throw 'Select only one PostgreSQL test mode.' }
# Run manually from VS Code. Never targets Docker Compose or its PostgreSQL.
$taskPort = 55439
$taskSuffix = [Guid]::NewGuid().ToString('N').Substring(0, 8)
$taskNonce = [Guid]::NewGuid().ToString('N')
$taskContainer = "mvdw-recon-pg-$taskSuffix"
$taskDatabase = "mvdw_recon_it_$taskSuffix"
$taskCreated = $false
$taskLocationPushed = $false
$taskEnvNames = @('MVDW_RECON_TEST_DB', 'MVDW_RECON_TEST_CONFIRM', 'MVDW_RECON_TEST_HOST', 'MVDW_RECON_TEST_PORT', 'MVDW_RECON_TEST_USER', 'MVDW_RECON_TEST_PASSWORD', 'MVDW_RECON_TEST_CONTAINER', 'MVDW_RECON_TEST_NONCE', 'POSTGRES_PASSWORD', 'TEST_TYPE', 'MVDW_PAYMENT_TRACKING_TEST_DB', 'DB_HOST', 'DB_PORT', 'DB_USERNAME', 'DB_PASSWORD', 'DB_TEMP_NAME', 'DATABASE_URL')
$taskPreviousEnv = @{}
foreach ($taskName in $taskEnvNames) { $taskPreviousEnv[$taskName] = [Environment]::GetEnvironmentVariable($taskName, 'Process') }
try {
    $taskNode = (Get-Command node.exe -ErrorAction Stop).Source
    Get-Command docker -ErrorAction Stop | Out-Null
    # Bind probe plus Docker's exclusive publication; never reuse an occupied port.
    $taskProbe = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $taskPort)
    try { $taskProbe.Start() } finally { $taskProbe.Stop() }
    $env:POSTGRES_PASSWORD = [Guid]::NewGuid().ToString('N') + [Guid]::NewGuid().ToString('N')
    docker run --detach --name $taskContainer --label "mvdw.reconciliation.test=$taskNonce" --tmpfs /var/lib/postgresql/data --publish "127.0.0.1:${taskPort}:5432" --env POSTGRES_USER=mvdw_recon_test --env POSTGRES_DB=postgres --env POSTGRES_PASSWORD postgres:15-alpine | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Disposable PostgreSQL container creation failed.' }
    $taskCreated = $true
    $taskPublished = docker port $taskContainer 5432/tcp
    if ($LASTEXITCODE -ne 0 -or $taskPublished.Trim() -ne "127.0.0.1:$taskPort") { throw 'Unexpected PostgreSQL port binding; refusing tests.' }
    $taskIdentityText = docker inspect --format '{{json .Config.Labels}}|{{json .Mounts}}|{{json .Config.Image}}' $taskContainer
    if ($LASTEXITCODE -ne 0) { throw 'Disposable PostgreSQL identity unavailable.' }
    $taskIdentity = $taskIdentityText.Split('|')
    $taskIdentityLabels = $taskIdentity[0] | ConvertFrom-Json
    $taskIdentityMounts = $taskIdentity[1] | ConvertFrom-Json
    $taskIdentityImage = $taskIdentity[2] | ConvertFrom-Json
    if ($taskIdentityLabels.'mvdw.reconciliation.test' -ne $taskNonce -or $taskIdentityImage -ne 'postgres:15-alpine' -or @($taskIdentityMounts | Where-Object Type -ne 'tmpfs').Count -ne 0) { throw 'Unexpected PostgreSQL identity or persistent mounts; refusing tests.' }
    $taskReady = $false
    for ($taskAttempt = 0; $taskAttempt -lt 30; $taskAttempt++) {
        docker exec $taskContainer pg_isready -U mvdw_recon_test -d postgres *> $null
        if ($LASTEXITCODE -eq 0) { $taskReady = $true; break }
        Start-Sleep -Seconds 1
    }
    if (-not $taskReady) { throw 'Disposable PostgreSQL did not become ready.' }
    $env:MVDW_RECON_TEST_DB = $taskDatabase
    $env:MVDW_RECON_TEST_CONFIRM = $taskDatabase
    $env:MVDW_RECON_TEST_HOST = '127.0.0.1'
    $env:MVDW_RECON_TEST_PORT = "$taskPort"
    $env:MVDW_RECON_TEST_USER = 'mvdw_recon_test'
    $env:MVDW_RECON_TEST_PASSWORD = $env:POSTGRES_PASSWORD
    $env:MVDW_RECON_TEST_CONTAINER = $taskContainer
    $env:MVDW_RECON_TEST_NONCE = $taskNonce
    $env:TEST_TYPE = 'integration:modules'
    Push-Location (Join-Path $PSScriptRoot '..')
    $taskLocationPushed = $true
    if ($FirstGuestAccessIntegration) {
        & $taskNode --experimental-vm-modules ../../node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/modules/guest-order-access/__tests__/guest-order-access.postgres.integration.spec.ts
    } elseif ($PaymentTrackingRegression) {
        # One existing scenario impacted by Medusa module registration. Run it
        # separately, still exclusively on this new disposable container.
        $env:MVDW_PAYMENT_TRACKING_TEST_DB = "mvdw_pay_it_$taskSuffix"
        $env:DB_TEMP_NAME = $env:MVDW_PAYMENT_TRACKING_TEST_DB
        $env:DB_HOST = '127.0.0.1'
        $env:DB_PORT = "$taskPort"
        $env:DB_USERNAME = 'mvdw_recon_test'
        $env:DB_PASSWORD = $env:MVDW_RECON_TEST_PASSWORD
        $env:DATABASE_URL = "postgresql://mvdw_recon_test:$($env:MVDW_RECON_TEST_PASSWORD)@127.0.0.1:$taskPort/$($env:MVDW_PAYMENT_TRACKING_TEST_DB)"
        & $taskNode --experimental-vm-modules ../../node_modules/jest/bin/jest.js --runInBand --forceExit --runTestsByPath src/modules/payment-tracking/__tests__/payment-tracking.postgres.integration.spec.ts --testNamePattern 'commits dossier and journal together'
    } else {
        # Reuse the same guarded database/migrations; never rerun R4 for R5.1.
        $taskPattern = if ($OrchestrationIntegration) { '^R5\.1 ' } else { '^R4 ' }
        & $taskNode --experimental-vm-modules ../../node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/modules/stripe-reconciliation/__tests__/persistence.postgres.integration.spec.ts --testNamePattern $taskPattern
    }
    if ($LASTEXITCODE -ne 0) { throw 'Selected PostgreSQL tests failed; inspect the Jest result above.' }
} finally {
    if ($taskLocationPushed) { Pop-Location }
    if ($taskCreated) {
        # Remove ONLY the container created by this invocation, after checking its
        # random ownership label. No Compose, named volume, DB or branch cleanup.
        $taskLabelsText = docker inspect --format '{{json .Config.Labels}}' $taskContainer
        if ($LASTEXITCODE -eq 0) {
            $taskLabels = $taskLabelsText | ConvertFrom-Json
            if ($taskLabels.'mvdw.reconciliation.test' -eq $taskNonce) { docker rm --force $taskContainer | Out-Null }
        }
    }
    foreach ($taskName in $taskEnvNames) { [Environment]::SetEnvironmentVariable($taskName, $taskPreviousEnv[$taskName], 'Process') }
}
