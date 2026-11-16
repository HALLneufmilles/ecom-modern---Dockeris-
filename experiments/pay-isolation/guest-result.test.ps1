$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$GuestChannelOnly=$false
$GuestExchangeOnly=$false
$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'validate-workflow-index.ps1'),[ref]$tokens,[ref]$errors)
if ($errors.Count) { throw 'Controller syntax failed' }
$blocks=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.IfStatementAst] -and $n.Extent.Text.StartsWith('if (-not $removed)')},$true))
if ($blocks.Count -ne 1) { throw 'Result controller missing' }
$classify=[scriptblock]::Create($blocks[0].Extent.Text)
$MedusaIsolated=$true;$CaptureR63=$false;$CaptureRolesLab=$false;$CompensationOnly=$false;$RecoveryOnly=$false;$CollectionOnly=$false;$GuestAccessOnly=$false;$GuestViewOnly=$false
$GuestStockOnly=$false
$GuestLimitsOnly=$false
$base=@('CAPTURE_MIGRATION_AND_REPLAY=SUCCESS','Disposable Medusa removal verified.','Disposable container removal verified.','SUCCESS: real schema restoration and disposable cleanup completed.')
$markers=@('PAY_GUEST_ORDER_AND_UNIQUENESS=SUCCESS','PAY_GUEST_COMPENSATION_RECOVERY=SUCCESS')
foreach ($case in 0..5) {
  $GuestOnly=$case -ne 4;$restoreExit=0;$removed=$true
  $lines=@($base+$markers)
  if ($case -eq 1) { $lines=@($base+$markers[0]) }
  if ($case -eq 2) { $lines=@($base+$markers[1]) }
  if ($case -eq 3) { $lines=@($base+'MEDUSA_ISOLATED=SUCCESS') }
  if ($case -eq 5) { $restoreExit=1 }
  $text=$lines -join "`n";$result=''
  . $classify
  $expected=if ($case -eq 0) { 'RESTAURATION_CONFORME_ET_NETTOYAGE_REUSSI' } else { 'ECHEC_VALIDATION_ET_NETTOYAGE_REUSSI' }
  if ($result -cne $expected) { throw "Guest controller case $case failed" }
}
'GUEST_RESULT_CONTROLLER=SUCCESS CASES=6'
