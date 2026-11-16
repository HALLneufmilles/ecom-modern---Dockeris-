param([switch]$RecoveryCasesOnly, [switch]$CollectionCasesOnly)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$GuestChannelOnly=$false
# Execute the real result-classification block with fictional output only.
# Never invoke the launcher, Docker, Git, PostgreSQL or its finally block.
$tokens = $null
$parseErrors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile(
    (Join-Path $PSScriptRoot 'validate-workflow-index.ps1'), [ref]$tokens, [ref]$parseErrors)
if ($parseErrors.Count) { throw 'Controller PowerShell syntax failed.' }
$blocks = @($ast.FindAll({ param($node)
    $node -is [System.Management.Automation.Language.IfStatementAst] -and
    $node.Extent.Text.StartsWith('if (-not $removed)')
}, $true))
if ($blocks.Count -ne 1) { throw 'Expected exactly one result-classification block.' }
$classify = [scriptblock]::Create($blocks[0].Extent.Text)
$baseLines = @('CAPTURE_MIGRATION_AND_REPLAY=SUCCESS',
    'Disposable Medusa removal verified.', 'Disposable container removal verified.',
    'SUCCESS: real schema restoration and disposable cleanup completed.')
$passed = 0
function Check-Result([string]$Name, [bool]$Targeted, [string[]]$Lines, [int]$ExitCode, [string]$Expected, [bool]$Recovery = $false, [bool]$Collection = $false) {
    $MedusaIsolated = $true
    $CompensationOnly = $Targeted
    $RecoveryOnly = $Recovery
    $CollectionOnly = $Collection
    $GuestOnly = $false
    $GuestAccessOnly = $false
    $GuestViewOnly = $false
    $GuestStockOnly = $false
    $GuestExchangeOnly = $false
    $GuestLimitsOnly = $false
    $CaptureR63 = $false
    $CaptureRolesLab = $false
    $restoreExit = $ExitCode
    $text = $Lines -join "`n"
    $removed = $text.Contains('Disposable container removal verified.') -and
        $text.Contains('Disposable Medusa removal verified.')
    $result = 'NON_VALIDE'
    . $classify
    if ($result -cne $Expected) { throw "$Name failed: $result" }
    $script:passed++
}
$success = 'RESTAURATION_CONFORME_ET_NETTOYAGE_REUSSI'
$failure = 'ECHEC_VALIDATION_ET_NETTOYAGE_REUSSI'
$targetLines = @($baseLines + 'PAY_COMPENSATION_TARGETED=SUCCESS')
$fullLines = @($baseLines + 'MEDUSA_ISOLATED=SUCCESS')
if (-not $RecoveryCasesOnly -and -not $CollectionCasesOnly) {
Check-Result 'targeted success' $true $targetLines 0 $success
Check-Result 'full success' $false $fullLines 0 $success
Check-Result 'targeted marker cannot validate full campaign' $false $targetLines 0 $failure
Check-Result 'full marker cannot validate targeted scenario' $true $fullLines 0 $failure
Check-Result 'nonzero exit fails' $true $targetLines 1 $failure
foreach ($line in $baseLines) {
    Check-Result "missing required marker: $line" $true @($targetLines | Where-Object { $_ -cne $line }) 0 $(
        if ($line -like 'Disposable*') { 'ECHEC_AVANT_CREATION' } else { $failure })
}
Check-Result 'structural refusal remains refused' $true @($baseLines + 'Catalog structures differ; capture not authorized') 1 'REFUS_STRUCTUREL_ET_NETTOYAGE_REUSSI'
}
$recoveryLines = @($baseLines + 'PAY_CHECKOUT_OPERATIONAL_RECOVERY=SUCCESS')
if (-not $CollectionCasesOnly) {
Check-Result 'recovery success' $false $recoveryLines 0 $success $true
Check-Result 'compensation alone cannot validate recovery' $false $targetLines 0 $failure $true
Check-Result 'full marker alone cannot validate recovery' $false $fullLines 0 $failure $true
Check-Result 'recovery marker cannot validate full campaign' $false $recoveryLines 0 $failure
Check-Result 'recovery nonzero exit rejected' $false $recoveryLines 1 $failure $true
foreach ($line in $baseLines) {
    Check-Result "recovery missing required marker: $line" $false @($recoveryLines | Where-Object { $_ -cne $line }) 0 $(
        if ($line -like 'Disposable*') { 'ECHEC_AVANT_CREATION' } else { $failure }) $true
}
}
if (-not $RecoveryCasesOnly) {
    $collectionLines = @($baseLines + 'PAY_COLLECTION_COMPENSATED_FIXTURE=SUCCESS' + 'PAY_COLLECTION_RETRY_ISOLATION=SUCCESS')
    Check-Result 'collection success' $false $collectionLines 0 $success $false $true
    Check-Result 'collection cannot validate full campaign' $false $collectionLines 0 $failure
    Check-Result 'full cannot validate collection' $false $fullLines 0 $failure $false $true
    Check-Result 'recovery cannot validate collection' $false $recoveryLines 0 $failure $false $true
    Check-Result 'collection nonzero exit rejected' $false $collectionLines 1 $failure $false $true
    foreach ($line in $collectionLines) {
        Check-Result "collection missing marker: $line" $false @($collectionLines | Where-Object { $_ -cne $line }) 0 $(
            if ($line -like 'Disposable*') { 'ECHEC_AVANT_CREATION' } else { $failure }) $false $true
    }
}
Write-Output "WORKFLOW_RESULT_CONTROLLER=SUCCESS CASES=$passed"
