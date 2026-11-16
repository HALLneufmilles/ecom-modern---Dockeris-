param([switch]$CaptureR63, [switch]$CaptureRolesLab, [switch]$MedusaIsolated, [switch]$CompensationOnly, [switch]$RecoveryOnly, [switch]$CollectionOnly, [switch]$GuestOnly, [switch]$GuestAccessOnly, [switch]$GuestViewOnly, [switch]$GuestStockOnly, [switch]$GuestLimitsOnly, [switch]$GuestExchangeOnly, [switch]$GuestChannelOnly)
# Restore validation, optionally followed by the authorized real-schema capture experiment.
# Run from the repository root. No Git mutation; no Docker pull; no source write.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if ($CompensationOnly -and -not $MedusaIsolated) { throw 'CompensationOnly requires MedusaIsolated.' }
if ($RecoveryOnly -and (-not $MedusaIsolated -or $CompensationOnly)) { throw 'RecoveryOnly requires MedusaIsolated and excludes CompensationOnly.' }
if ($CollectionOnly -and (-not $MedusaIsolated -or $CompensationOnly -or $RecoveryOnly)) { throw 'CollectionOnly requires MedusaIsolated and excludes other targeted modes.' }
if ($GuestOnly -and (-not $MedusaIsolated -or $CompensationOnly -or $RecoveryOnly -or $CollectionOnly)) { throw 'GuestOnly requires MedusaIsolated and excludes other modes.' }
if ($GuestAccessOnly -and (-not $MedusaIsolated -or $CompensationOnly -or $RecoveryOnly -or $CollectionOnly -or $GuestOnly)) { throw 'GuestAccessOnly requires MedusaIsolated and excludes other modes.' }
if ($GuestViewOnly -and -not $GuestAccessOnly) { throw 'GuestViewOnly requires GuestAccessOnly.' }
if ($GuestExchangeOnly -and (-not $GuestAccessOnly -or $GuestViewOnly -or $GuestLimitsOnly)) { throw 'GuestExchangeOnly requires exclusive GuestAccessOnly scope.' }
if ($GuestChannelOnly -and -not $GuestLimitsOnly) { throw 'GuestChannelOnly requires GuestLimitsOnly.' }
if ($GuestStockOnly -and -not $GuestOnly) { throw 'GuestStockOnly requires GuestOnly.' }
if ($GuestLimitsOnly -and (-not $MedusaIsolated -or $CompensationOnly -or $RecoveryOnly -or $CollectionOnly -or $GuestOnly -or $GuestAccessOnly -or $GuestViewOnly -or $GuestStockOnly)) { throw 'GuestLimitsOnly requires an exclusive MedusaIsolated scope.' }
if (@($CaptureR63,$CaptureRolesLab,$MedusaIsolated | Where-Object { $_ }).Count -gt 1) { throw 'Select one capture experiment per disposable restore.' }
$repo = (Get-Location).Path
$artifact = '412d8ae9-ac22-4bab-a691-7d7cc7d25b48'
$base = Join-Path $repo 'experiments/pay-isolation'
$dir = Join-Path $base "schema-artifacts/$artifact"
$node = (Get-Command node -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
function Read-Git([string[]]$Arguments) {
    $value = & git @Arguments
    if ($LASTEXITCODE -ne 0) { throw 'Git guard failed; no continuation.' }
    return ($value -join "`n")
}
function File-Hash([string]$File) {
    return (Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash.ToLowerInvariant()
}
$top = Read-Git -Arguments @('rev-parse','--show-toplevel')
if ([IO.Path]::GetFullPath($top) -ne [IO.Path]::GetFullPath($repo)) { throw 'Run from repository root.' }
$head = Read-Git -Arguments @('rev-parse','HEAD')
$status = Read-Git -Arguments @('status','--porcelain=v1','--untracked-files=all')
$diff = Read-Git -Arguments @('diff','--no-ext-diff','--binary','HEAD','--')
$pins = @{
    'schema.dump' = 'a3664e8b316199059cdd92e4387dc429396ac6226df583100a649c950f424fb2'
    'review.sql' = 'be4e617e6cfdf6340946fe79958097635a7ee6857c8e813ebdc889a8e5fd00be'
    'source-inventory.json' = '5b8eb1384a7a4c9a960a8527cf345061530b33c18539cee016ef5ea2a3f48650'
    'toc.txt' = 'c56c2d9019b3d18707692d7ae766750daea628fdf7087e8ee5f0e8f4d6db5fc3'
    'manifest.json' = 'c4b46b105b3b65ece6b6fa689fb7d405b4585c09010cb0f2e78700536272a1ce'
}
foreach ($name in $pins.Keys) {
    if ((File-Hash (Join-Path $dir $name)) -ne $pins[$name]) { throw "Artifact SHA256 mismatch: $name" }
}
$codeHashes = @{}
foreach ($name in @('schema-copy.cjs','schema-inventory.sql','workflow-index-evidence.sql','validate-workflow-index.ps1')) {
    $codeHashes[$name] = File-Hash (Join-Path $base $name)
}
if ($CaptureR63) {
    $codeHashes['capture-real.cjs'] = File-Hash (Join-Path $base 'capture-real.cjs')
    $captureSqlPath = Join-Path $repo 'medusa/apps/backend/src/modules/stripe-reconciliation/__tests__/capture-poc.sql'
    $captureSqlHash = File-Hash $captureSqlPath
}
if ($CaptureRolesLab -or $MedusaIsolated) {
    foreach ($name in @('capture-real.cjs','capture-roles.cjs','capture-durable.sql')) {
        $codeHashes[$name] = File-Hash (Join-Path $base $name)
    }
}
if ($MedusaIsolated) {
    foreach ($file in @('checkout-protection','checkout-confirmation','protected-checkout','checkout-entry-guards',
            'checkout-recovery','correlate-session','classify-session','medusa-reader','stripe-reader','payment-attempt','compensated-event')) {
        $inputFile = "../../medusa/apps/backend/src/modules/stripe-reconciliation/$file.ts"
        $codeHashes[$inputFile] = File-Hash (Join-Path $base $inputFile)
    }
    $codeHashes['pay01-operational.cjs'] = File-Hash (Join-Path $base 'pay01-operational.cjs')
    foreach ($inputFile in @('guest-access-candidate.cjs','pay-guest-access.cjs','guest-view-candidate.cjs','pay-guest-view.cjs','../../medusa/apps/backend/src/api/guest-order-access.ts','../../medusa/apps/backend/src/modules/guest-order-access/service.ts','../../medusa/apps/backend/src/modules/guest-order-access/models/guest-order-access.ts','../../medusa/apps/backend/src/modules/guest-order-access/models/guest-order-session.ts')) { $codeHashes[$inputFile] = File-Hash (Join-Path $base $inputFile) }
    foreach ($inputFile in @('pay-guest-stock.cjs','guest-stock-guard.cjs','../../server.js')) { $codeHashes[$inputFile] = File-Hash (Join-Path $base $inputFile) }
    foreach ($inputFile in @('guest-exchange-limits.cjs','guest-limits-runtime.cjs','../../guest-exchange-limits.cjs','../../medusa/apps/backend/src/modules/guest-order-access/exchange-limits.cjs')) { $codeHashes[$inputFile] = File-Hash (Join-Path $base $inputFile) }
    foreach ($inputFile in @('guest-exchange-candidate.cjs','guest-exchange-http-candidate.cjs','guest-view-http-candidate.cjs','guest-fragment-candidate.cjs','pay-guest-exchange.cjs')) { $codeHashes[$inputFile] = File-Hash (Join-Path $base $inputFile) }
    foreach ($inputFile in @('guest-channel-runtime.cjs','../../guest-internal-client.cjs','../../medusa/apps/backend/src/modules/guest-order-access/internal-auth.cjs','../../medusa/apps/backend/src/modules/guest-order-access/internal-bridge.cjs','../../medusa/apps/backend/src/modules/stripe-reconciliation/prepared-migrations/guest-internal-replay.sql')) { $codeHashes[$inputFile] = File-Hash (Join-Path $base $inputFile) }
    $codeHashes['guest-checkout-candidate.cjs'] = File-Hash (Join-Path $base 'guest-checkout-candidate.cjs')
    $codeHashes['pay-collection.cjs'] = File-Hash (Join-Path $base 'pay-collection.cjs')
    foreach ($route in @('api/store/payment-collections/route.ts','api/store/payment-collections/[id]/payment-sessions/route.ts')) {
        $inputFile = "../../medusa/apps/backend/src/$route"
        $codeHashes[$inputFile] = File-Hash (Join-Path $base $inputFile)
    }
    foreach ($inputFile in @('pay01-signed-webhook.cjs','../../medusa/apps/backend/src/api/hooks/stripe-checkout/route.ts','../../medusa/apps/backend/src/modules/stripe-checkout/service.ts')) {
        $codeHashes[$inputFile] = File-Hash (Join-Path $base $inputFile)
    }
    $codeHashes['pay01-event-handler.cjs'] = File-Hash (Join-Path $base 'pay01-event-handler.cjs')
    foreach ($inputFile in @('pay01-workflow.cjs','../../medusa/apps/backend/src/modules/stripe-reconciliation/cart-lock.ts','../../medusa/apps/backend/src/modules/stripe-reconciliation/complete-cart.ts','../../medusa/apps/backend/src/utils/cart-inventory-availability.ts','../../medusa/apps/backend/src/workflows/hooks/validate-complete-cart-inventory.ts')) {
        $codeHashes[$inputFile] = File-Hash (Join-Path $base $inputFile)
    }
    foreach ($inputFile in @('pay01-compensation.cjs','../../medusa/apps/backend/src/modules/stripe-reconciliation/cart-compensation.ts')) {
        $codeHashes[$inputFile] = File-Hash (Join-Path $base $inputFile)
    }
    foreach ($inputFile in @('../../medusa/apps/backend/src/modules/stripe-reconciliation/refund-recovery.ts','../../medusa/apps/backend/src/modules/stripe-reconciliation/prepared-migrations/refund-recovery.sql')) {
        $codeHashes[$inputFile] = File-Hash (Join-Path $base $inputFile)
    }
    $codeHashes['pay02-native.cjs'] = File-Hash (Join-Path $base 'pay02-native.cjs')
    foreach ($inputFile in @('dependencies.Dockerfile','validate-a2-reusable.ps1','../../medusa/package-lock.json')) {
        $codeHashes[$inputFile] = File-Hash (Join-Path $base $inputFile)
    }
    foreach ($asset in @('Migration20261107000000.js','capture-r63.sql','Migration20261108000000.js','refund-recovery.sql',
            'Migration20261110000000.js','stripe-refund-evidence.sql','Migration20261110010000.js','checkout-receipt.sql')) {
        $name = "../../medusa/apps/backend/src/modules/stripe-reconciliation/prepared-migrations/$asset"
        $codeHashes[$name] = File-Hash (Join-Path $base $name)
    }
    $codeHashes['medusa-isolated-cleanup.cjs'] = File-Hash (Join-Path $base 'medusa-isolated-cleanup.cjs')
    foreach ($name in @('validate-medusa-isolated.ps1','medusa-isolated.cjs','medusa-isolated-runtime.cjs','medusa-isolated-config.cjs','migration-proof.cjs','migration-source-lock.json')) {
        $codeHashes[$name] = File-Hash (Join-Path $base $name)
    }
}
$manifest = Get-Content -LiteralPath (Join-Path $dir 'manifest.json') -Raw | ConvertFrom-Json
$inventory = Get-Content -LiteralPath (Join-Path $dir 'source-inventory.json') -Raw | ConvertFrom-Json
if ($inventory.server_version_num -ne 150019 -or $inventory.relations.Count -ne 156 -or
    $inventory.types.Count -ne 304 -or $inventory.extensions.Count -ne 1 -or
    @($inventory.relations | Where-Object { $_.kind -in @('r','p') }).Count -ne 148) {
    throw 'Unexpected source inventory.'
}
$entries = @(Get-Content -LiteralPath (Join-Path $dir 'toc.txt') | Where-Object { $_ -and -not $_.StartsWith(';') })
if ($entries.Count -ne 882) { throw 'Unexpected TOC count.' }
foreach ($name in @('DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH')) {
    if ([Environment]::GetEnvironmentVariable($name)) { throw "Ambiguous Docker override: $name" }
}
# Selection only. schema-copy verifies the local endpoint and pinned Engine ID.
$context = (& docker context show)
if ($LASTEXITCODE -ne 0 -or $context -notmatch '^[\w.-]+$') { throw 'Docker context unavailable.' }
$common = @('--context',$context,'--engine',$manifest.engine)
$evidence = @('--artifact',$artifact,'--index-evidence','workflow-retention')
$captureArgs = @()
if ($CaptureR63) { $captureArgs = @('--capture','r6.3') }
if ($CaptureRolesLab) { $captureArgs = @('--capture','roles-lab') }
if ($MedusaIsolated) { $captureArgs = @('--capture','medusa-isolated') }
if ($CompensationOnly) { $captureArgs += @('--compensation-only','true') }
if ($RecoveryOnly) { $captureArgs += @('--recovery-only','true') }
if ($CollectionOnly) { $captureArgs += @('--collection-only','true') }
if ($GuestOnly) { $captureArgs += @('--guest-only','true') }
if ($GuestAccessOnly) { $captureArgs += @('--guest-access-only','true') }
if ($GuestViewOnly) { $captureArgs += @('--guest-view-only','true') }
if ($GuestExchangeOnly) { $captureArgs += @('--guest-exchange-only','true') }
if ($GuestStockOnly) { $captureArgs += @('--guest-stock-only','true') }
if ($GuestLimitsOnly) { $captureArgs += @('--limits-only','true'); $evidence = @('--artifact',$artifact) }
if ($GuestChannelOnly) { $captureArgs += @('--channel-only','true') }
$log = Join-Path $dir ("validation-r6422-" + [Guid]::NewGuid().ToString('N') + '.log')
$result = 'NON_VALIDE'
$restoreStarted = $false
try {
    # Source evidence has already been collected. Query only this run's disposable target.
    $restoreStarted = $true
    # Capture native stderr without PowerShell 5 treating the expected refusal as a terminating error.
    $savedPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = @(& $node (Join-Path $base 'schema-copy.cjs') restore @common @evidence @captureArgs `
            --approved-archive $pins['schema.dump'] --approved-sql $pins['review.sql'] `
            --confirm-target CREATE-NEW-DISPOSABLE-ONLY 2>&1)
        $restoreExit = $LASTEXITCODE
    } finally { $ErrorActionPreference = $savedPreference }
    $text = ($output | ForEach-Object { $_.ToString() }) -join "`n"
    $text | Set-Content -LiteralPath $log -Encoding UTF8
    Write-Output $text
    $removed = $text.Contains('Disposable container removal verified.')
    if ($MedusaIsolated -and -not $text.Contains('Disposable Medusa removal verified.')) { $removed = $false }
    if (-not $removed) {
        if ($text.Contains('Disposable target:') -or $text.Contains('Creation not confirmed')) {
            $result = 'NETTOYAGE_NON_VALIDE_OU_ECHOUE'
        } else { $result = 'ECHEC_AVANT_CREATION' }
    } elseif ($GuestChannelOnly -and $restoreExit -eq 0 -and $text.Contains('GUEST_LIMITS_ONLY=SUCCESS') -and $text.Contains('NETWORK_BARRIER=SUCCESS') -and $text.Contains('GUEST_CHANNEL_POSTGRES=SUCCESS')) {
        $result = 'LIMITES_CONFORMES_ET_NETTOYAGE_REUSSI'
    } elseif ($GuestLimitsOnly -and -not $GuestChannelOnly -and $restoreExit -eq 0 -and $text.Contains('GUEST_LIMITS_ONLY=SUCCESS') -and
              $text.Contains('NETWORK_BARRIER=SUCCESS') -and $text.Contains('GUEST_LIMITS_CONCURRENCY_AND_NAT=SUCCESS') -and
              $text.Contains('GUEST_LIMITS_RESTART_EXPIRY_AND_FAIL_CLOSED=SUCCESS')) {
        $result = 'LIMITES_CONFORMES_ET_NETTOYAGE_REUSSI'
    } elseif (-not $GuestLimitsOnly -and $restoreExit -eq 0 -and $text.Contains('SUCCESS: real schema restoration and disposable cleanup completed.') -and
              (-not $CaptureR63 -or $text.Contains('CAPTURE_R63_REAL_SCHEMA=SUCCESS')) -and
              (-not $CaptureRolesLab -or $text.Contains('CAPTURE_ROLES_LAB=SUCCESS')) -and
              (-not $MedusaIsolated -or ($text.Contains('CAPTURE_MIGRATION_AND_REPLAY=SUCCESS') -and
                (($CompensationOnly -and $text.Contains('PAY_COMPENSATION_TARGETED=SUCCESS')) -or
                 ($RecoveryOnly -and $text.Contains('PAY_CHECKOUT_OPERATIONAL_RECOVERY=SUCCESS')) -or
                 ($CollectionOnly -and $text.Contains('PAY_COLLECTION_COMPENSATED_FIXTURE=SUCCESS') -and $text.Contains('PAY_COLLECTION_RETRY_ISOLATION=SUCCESS')) -or
                 ($GuestStockOnly -and $text.Contains('PAY_GUEST_STOCK_AND_RESERVATION=SUCCESS')) -or
                 ($GuestOnly -and -not $GuestStockOnly -and $text.Contains('PAY_GUEST_ORDER_AND_UNIQUENESS=SUCCESS') -and $text.Contains('PAY_GUEST_COMPENSATION_RECOVERY=SUCCESS')) -or
                 ($GuestAccessOnly -and -not $GuestViewOnly -and -not $GuestExchangeOnly -and $text.Contains('PAY_GUEST_ACCESS_ELIGIBILITY=SUCCESS')) -or
                 ($GuestExchangeOnly -and $text.Contains('PAY_GUEST_HTTP_COOKIE_VIEW=SUCCESS')) -or
                 ($GuestAccessOnly -and $GuestViewOnly -and $text.Contains('PAY_GUEST_INTERNAL_VIEW=SUCCESS')) -or
                 (-not $CompensationOnly -and -not $RecoveryOnly -and -not $CollectionOnly -and -not $GuestOnly -and -not $GuestAccessOnly -and $text.Contains('MEDUSA_ISOLATED=SUCCESS'))) -and
                $text.Contains('Disposable Medusa removal verified.')))) {
        $result = 'RESTAURATION_CONFORME_ET_NETTOYAGE_REUSSI'
    } elseif ($text.Contains('Catalog structures differ; capture not authorized') -or
              $text.Contains('Restored SQL definitions differ') -or $text.Contains('Restored archive object inventory differs')) {
        $result = 'REFUS_STRUCTUREL_ET_NETTOYAGE_REUSSI'
    } else { $result = 'ECHEC_VALIDATION_ET_NETTOYAGE_REUSSI' }
} finally {
    $unchanged = (Read-Git -Arguments @('rev-parse','HEAD')) -ceq $head
    $unchanged = $unchanged -and ((Read-Git -Arguments @('status','--porcelain=v1','--untracked-files=all')) -ceq $status)
    $unchanged = $unchanged -and ((Read-Git -Arguments @('diff','--no-ext-diff','--binary','HEAD','--')) -ceq $diff)
    foreach ($name in $pins.Keys) {
        if ((File-Hash (Join-Path $dir $name)) -ne $pins[$name]) { $unchanged = $false }
    }
    foreach ($name in $codeHashes.Keys) {
        if ((File-Hash (Join-Path $base $name)) -ne $codeHashes[$name]) { $unchanged = $false }
    }
    if ($CaptureR63 -and (File-Hash $captureSqlPath) -ne $captureSqlHash) { $unchanged = $false }
    Write-Output "RESULTAT=$result"
    Write-Output "GIT_ET_SHA256_INCHANGES=$unchanged"
    if ($restoreStarted) { Write-Output "JOURNAL=$log" }
    if (-not $unchanged) { throw 'Git/SHA256 guard failed; result cannot be accepted.' }
}
if ($result -ne 'RESTAURATION_CONFORME_ET_NETTOYAGE_REUSSI' -and -not ($GuestLimitsOnly -and $result -eq 'LIMITES_CONFORMES_ET_NETTOYAGE_REUSSI')) { throw "Validation non approuvee: $result" }
