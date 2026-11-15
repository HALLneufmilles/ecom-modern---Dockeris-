$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'resume-a2-purchase.ps1'),[ref]$tokens,[ref]$errors)
if ($errors.Count) { throw 'Resume launcher syntax failed.' }
$fn=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Reserve-A2ResumeAttempt'},$true))
if ($fn.Count -ne 1) { throw 'Expected one reservation function.' }
. ([scriptblock]::Create($fn[0].Extent.Text))
$temp=[IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$name='a2-marker-test-'+[Guid]::NewGuid().ToString('N');$folder=Join-Path $temp $name
function Refused([scriptblock]$Action) {
    $refused=$false;try { & $Action } catch { $refused=$true }
    if (-not $refused) { throw 'Expected reservation refusal.' }
}
try {
    [IO.Directory]::CreateDirectory($folder) | Out-Null
    Refused { Reserve-A2ResumeAttempt $folder 'pi_fiction' 'evt_fiction' $true }
    Reserve-A2ResumeAttempt $folder 'pi_fiction' 'evt_fiction' $false
    $first=[IO.File]::ReadAllText((Join-Path $folder 'resume-pi_fiction.attempt'))
    Refused { Reserve-A2ResumeAttempt $folder 'pi_fiction' 'evt_fiction' $false }
    Refused { Reserve-A2ResumeAttempt $folder 'pi_fiction' 'evt_other' $true }
    Reserve-A2ResumeAttempt $folder 'pi_fiction' 'evt_fiction' $true
    if ([IO.File]::ReadAllText((Join-Path $folder 'resume-pi_fiction.attempt')) -cne $first) { throw 'Original marker changed.' }
    Refused { Reserve-A2ResumeAttempt $folder 'pi_fiction' 'evt_fiction' $true }
    Write-Output 'A2_SECOND_ATTEMPT_RESERVATION=SUCCESS'
} finally {
    $resolved=[IO.Path]::GetFullPath($folder)
    if ($resolved -cne (Join-Path $temp $name) -or -not $resolved.StartsWith($temp,[StringComparison]::OrdinalIgnoreCase)) { throw 'Cleanup path mismatch.' }
    if (Test-Path -LiteralPath $resolved) { Remove-Item -LiteralPath $resolved -Recurse -Force }
}
