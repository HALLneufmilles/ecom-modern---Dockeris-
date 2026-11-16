$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'validate-workflow-index.ps1'),[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Controller syntax failed'}
$blocks=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.IfStatementAst] -and $n.Extent.Text.StartsWith('if (-not $removed)')},$true))
if($blocks.Count -ne 1){throw 'Expected one result controller'}
$classify=[scriptblock]::Create($blocks[0].Extent.Text)
$MedusaIsolated=$true;$CaptureR63=$false;$CaptureRolesLab=$false;$CompensationOnly=$false;$RecoveryOnly=$false;$CollectionOnly=$false;$GuestOnly=$false;$GuestAccessOnly=$false;$GuestViewOnly=$false;$GuestStockOnly=$false;$GuestLimitsOnly=$true;$GuestExchangeOnly=$false;$GuestChannelOnly=$true
$base=@('GUEST_LIMITS_ONLY=SUCCESS','NETWORK_BARRIER=SUCCESS','GUEST_CHANNEL_POSTGRES=SUCCESS','Disposable Medusa removal verified.','Disposable container removal verified.')
foreach($case in 0..3){
 $removed=$true;$restoreExit=0;$lines=$base
 if($case -eq 1){$lines=@($base|Where-Object{$_ -ne 'GUEST_CHANNEL_POSTGRES=SUCCESS'})}
 if($case -eq 2){$restoreExit=1}
 if($case -eq 3){$removed=$false}
 $text=$lines -join "`n";$result='';. $classify
 $expected=if($case -eq 0){'LIMITES_CONFORMES_ET_NETTOYAGE_REUSSI'}elseif($case -eq 3){'ECHEC_AVANT_CREATION'}else{'ECHEC_VALIDATION_ET_NETTOYAGE_REUSSI'}
 if($result -cne $expected){throw "Guest channel result case $case failed"}
}
'GUEST_CHANNEL_RESULT_CONTROLLER=SUCCESS CASES=4'
