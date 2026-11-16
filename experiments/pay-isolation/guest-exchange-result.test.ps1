$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$GuestChannelOnly=$false
$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'validate-workflow-index.ps1'),[ref]$tokens,[ref]$errors)
if ($errors.Count) { throw 'Controller syntax failed' }
$blocks=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.IfStatementAst] -and $n.Extent.Text.StartsWith('if (-not $removed)')},$true))
if ($blocks.Count -ne 1) { throw 'Expected one result controller' }
$classify=[scriptblock]::Create($blocks[0].Extent.Text)
$MedusaIsolated=$true;$CaptureR63=$false;$CaptureRolesLab=$false;$CompensationOnly=$false;$RecoveryOnly=$false;$CollectionOnly=$false;$GuestOnly=$false;$GuestAccessOnly=$true;$GuestViewOnly=$false;$GuestStockOnly=$false;$GuestLimitsOnly=$false;$GuestExchangeOnly=$true
$base=@('CAPTURE_MIGRATION_AND_REPLAY=SUCCESS','Disposable Medusa removal verified.','Disposable container removal verified.','SUCCESS: real schema restoration and disposable cleanup completed.')
foreach($case in 0..3) {
 $removed=$true;$restoreExit=0;$lines=@($base+'PAY_GUEST_HTTP_COOKIE_VIEW=SUCCESS')
 if($case -eq 1) { $lines=@($base+'PAY_GUEST_ACCESS_ELIGIBILITY=SUCCESS') }
 if($case -eq 2) { $restoreExit=1 }
 if($case -eq 3) { $removed=$false }
 $text=$lines -join "`n";$result=''; . $classify
 $expected=if($case -eq 0){'RESTAURATION_CONFORME_ET_NETTOYAGE_REUSSI'}elseif($case -eq 3){'ECHEC_AVANT_CREATION'}else{'ECHEC_VALIDATION_ET_NETTOYAGE_REUSSI'}
 if($result -cne $expected){throw "Guest exchange result case $case failed"}
}
'GUEST_EXCHANGE_RESULT_CONTROLLER=SUCCESS CASES=4'
