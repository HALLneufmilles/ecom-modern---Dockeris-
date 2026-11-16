$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$GuestChannelOnly=$false
$GuestExchangeOnly=$false
$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'validate-workflow-index.ps1'),[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Controller syntax failed'}
$block=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.IfStatementAst] -and $n.Extent.Text.StartsWith('if (-not $removed)')},$true))
if($block.Count -ne 1){throw 'Controller block missing'}
$classify=[scriptblock]::Create($block[0].Extent.Text)
$MedusaIsolated=$true;$CaptureR63=$false;$CaptureRolesLab=$false;$CompensationOnly=$false;$RecoveryOnly=$false;$CollectionOnly=$false;$GuestOnly=$true;$GuestViewOnly=$false
$GuestStockOnly=$false
$GuestLimitsOnly=$false
$base=@('CAPTURE_MIGRATION_AND_REPLAY=SUCCESS','Disposable Medusa removal verified.','Disposable container removal verified.','SUCCESS: real schema restoration and disposable cleanup completed.')
foreach($case in 0..7){
 $GuestAccessOnly=$false;$GuestStockOnly=$case -ne 4;$restoreExit=0;$removed=$true
 $lines=@($base+'PAY_GUEST_STOCK_AND_RESERVATION=SUCCESS')
 if($case -eq 1){$lines=$base}
 if($case -eq 2){$lines=@($base+'PAY_GUEST_ORDER_AND_UNIQUENESS=SUCCESS')}
 if($case -eq 3){$lines=@($base+'MEDUSA_ISOLATED=SUCCESS')}
 if($case -eq 5){$restoreExit=1}
 if($case -eq 6){$lines=@($lines | Where-Object {$_ -ne 'CAPTURE_MIGRATION_AND_REPLAY=SUCCESS'})}
 if($case -eq 7){$removed=$false;$lines=@($lines | Where-Object {$_ -ne 'Disposable Medusa removal verified.'})}
 $text=$lines -join "`n";$result=''
 . $classify
 $expected=if($case -eq 0){'RESTAURATION_CONFORME_ET_NETTOYAGE_REUSSI'}elseif($case -eq 7){'ECHEC_AVANT_CREATION'}else{'ECHEC_VALIDATION_ET_NETTOYAGE_REUSSI'}
 if($result -cne $expected){throw "Guest stock controller case $case failed"}
}
'GUEST_STOCK_RESULT_CONTROLLER=SUCCESS CASES=8'
