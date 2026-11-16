$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$GuestChannelOnly=$false
$GuestExchangeOnly=$false
$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'validate-workflow-index.ps1'),[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Controller syntax failed'}
$block=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.IfStatementAst] -and $n.Extent.Text.StartsWith('if (-not $removed)')},$true))
if($block.Count -ne 1){throw 'Controller missing'}
$classify=[scriptblock]::Create($block[0].Extent.Text)
$MedusaIsolated=$true;$CaptureR63=$false;$CaptureRolesLab=$false;$CompensationOnly=$false;$RecoveryOnly=$false;$CollectionOnly=$false;$GuestOnly=$false;$GuestAccessOnly=$false;$GuestViewOnly=$false;$GuestStockOnly=$false
$base=@('NETWORK_BARRIER=SUCCESS','GUEST_LIMITS_CONCURRENCY_AND_NAT=SUCCESS','GUEST_LIMITS_RESTART_EXPIRY_AND_FAIL_CLOSED=SUCCESS','GUEST_LIMITS_ONLY=SUCCESS','Disposable Medusa removal verified.','Disposable container removal verified.')
$cases=0
foreach($missing in @('none')+$base){
 $GuestLimitsOnly=$true;$restoreExit=0;$lines=@($base|Where-Object{$_ -ne $missing})
 $text=$lines -join "`n";$removed=$lines -contains 'Disposable Medusa removal verified.' -and $lines -contains 'Disposable container removal verified.';$result=''
 . $classify
 if($missing -eq 'none') {if($result -cne 'LIMITES_CONFORMES_ET_NETTOYAGE_REUSSI'){throw 'Limits success refused'}}
 elseif($result -in @('LIMITES_CONFORMES_ET_NETTOYAGE_REUSSI','RESTAURATION_CONFORME_ET_NETTOYAGE_REUSSI')){throw 'Missing evidence accepted'}
 $cases++
}
foreach($wrongMode in @($false,$true)){
 $GuestLimitsOnly=$wrongMode;$removed=$true;$restoreExit=0;$text=if($wrongMode){'CAPTURE_MIGRATION_AND_REPLAY=SUCCESS MEDUSA_ISOLATED=SUCCESS SUCCESS: real schema restoration and disposable cleanup completed. Disposable Medusa removal verified.'}else{$base -join "`n"};$result=''
 . $classify
 if($result -in @('LIMITES_CONFORMES_ET_NETTOYAGE_REUSSI','RESTAURATION_CONFORME_ET_NETTOYAGE_REUSSI')){throw 'Cross-mode acceptance'}
 $cases++
}
$GuestLimitsOnly=$true;$removed=$true;$restoreExit=1;$text=$base -join "`n";$result=''
. $classify
if($result -eq 'LIMITES_CONFORMES_ET_NETTOYAGE_REUSSI'){throw 'Nonzero exit accepted'}
$cases++
"GUEST_LIMITS_RESULT_CONTROLLER=SUCCESS CASES=$cases"
