$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
# Extract only the literal bootstrap. The installer itself is never invoked.
$tokens=$null; $parseErrors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'install-a2-local.ps1'),[ref]$tokens,[ref]$parseErrors)
if ($parseErrors.Count) { throw 'Installer syntax failed.' }
$assignment=@($ast.FindAll({param($n)
    $n -is [System.Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$bootstrap'
},$true))
if ($assignment.Count -ne 1) { throw 'Expected one bootstrap literal.' }
$bootstrap=$assignment[0].Right.Expression.Value
$payload='{"source":"module.exports.install=async(p)=>{if(p.fixture!==12345)throw Error();console.log(''A2_BOOTSTRAP_TRANSPORT=SUCCESS'')}" ,"fixture":12345}'
$output=$payload | & node -e $bootstrap
if ($LASTEXITCODE -ne 0 -or $output -cne 'A2_BOOTSTRAP_TRANSPORT=SUCCESS') { throw 'Native bootstrap transport failed.' }
Write-Output 'A2_BOOTSTRAP_TRANSPORT=SUCCESS'
