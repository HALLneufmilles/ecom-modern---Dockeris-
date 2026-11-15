$ErrorActionPreference='Stop'
$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'activate-a2-local.ps1'),[ref]$tokens,[ref]$errors)
if ($errors.Count) { throw 'Activation syntax failed.' }
$assignment=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$bootstrap'},$true))
if ($assignment.Count -ne 1) { throw 'Expected one activation bootstrap.' }
$bootstrap=$assignment[0].Right.Expression.Value
$payload='{"source":"module.exports.check=async(p)=>{if(p.fixture!==12345)throw Error();console.log(''A2_ACTIVATION_BOOTSTRAP=SUCCESS'')}" ,"fixture":12345}'
$output=$payload | & node -e $bootstrap
if ($LASTEXITCODE -ne 0 -or $output -cne 'A2_ACTIVATION_BOOTSTRAP=SUCCESS') { throw 'Activation native transport failed.' }
Write-Output 'A2_ACTIVATION_BOOTSTRAP=SUCCESS'
