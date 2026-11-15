$ErrorActionPreference='Stop'
$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'listen-a2-checkout.ps1'),[ref]$tokens,[ref]$errors)
if ($errors.Count) { throw 'Listener syntax failed.' }
$fn=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Format-A2ListenerLine'},$true))
if ($fn.Count -ne 1) { throw 'Expected one output filter.' }
. ([scriptblock]::Create($fn[0].Extent.Text))
$sha=[Security.Cryptography.SHA256]::Create()
try { $hash=[BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes('whsec_fiction'))).Replace('-','').ToLowerInvariant() } finally { $sha.Dispose() }
if ((Format-A2ListenerLine 'Ready! Your webhook signing secret is whsec_fiction' $hash) -cne 'A2_CHECKOUT_LISTENER=READY SIGNATURE_CONFIG_MATCH=True') { throw 'Expected matching secret.' }
$refused=$false
try { Format-A2ListenerLine 'Ready! whsec_wrong' $hash | Out-Null } catch { $refused=$_.Exception.Message.StartsWith('STRIPE_SIGNING_SECRET_MISMATCH:') }
if (-not $refused) { throw 'Mismatch must stop the listener.' }
if ($null -ne (Format-A2ListenerLine 'untrusted raw output' $hash)) { throw 'Raw output must be withheld.' }
if ((Format-A2ListenerLine '[200] POST endpoint [evt_fiction]' $hash) -cne 'A2_CHECKOUT_DELIVERY http=200 event=evt_fiction') { throw 'Delivery classification failed.' }
Write-Output 'A2_CHECKOUT_LISTENER_FILTER=SUCCESS'
$hashFunction=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-A2SigningHash'},$true))
if ($hashFunction.Count -ne 1) { throw 'Expected one signing hash helper.' }
. ([scriptblock]::Create($hashFunction[0].Extent.Text))
if ((Get-A2SigningHash 'whsec_fiction') -cne $hash) { throw 'Diagnostic hash differs from listener comparison.' }
$invalidRefused=$false
try { Get-A2SigningHash 'warning whsec_fiction' | Out-Null } catch { $invalidRefused=$true }
if (-not $invalidRefused) { throw 'Untrusted probe output must be refused.' }
Write-Output 'A2_SIGNING_DIAGNOSTIC_FILTER=SUCCESS'
foreach ($name in @('Assert-A2AccountMatch','Assert-A2NoListener','Invoke-A2PrivateProcess')) {
    $definitions=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name},$true))
    if ($definitions.Count -ne 1) { throw 'Expected one safety helper.' }
    . ([scriptblock]::Create($definitions[0].Extent.Text))
}
Assert-A2AccountMatch 'acct_fiction' 'acct_fiction'
$refused=$false
try { Assert-A2AccountMatch 'acct_fiction' 'acct_other' } catch { $refused=$true }
if (-not $refused) { throw 'Different accounts must refuse synchronization.' }
Assert-A2NoListener @([pscustomobject]@{CommandLine='stripe version'})
$refused=$false
try { Assert-A2NoListener @([pscustomobject]@{CommandLine='stripe listen --forward-to endpoint'}) } catch { $refused=$true }
if (-not $refused) { throw 'An existing listener must prevent a second listener.' }
# Exercise private native stdout/stderr handling with fictional data only.
$shell=(Get-Process -Id $PID).Path
$payload=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes("[Console]::Out.Write('whsec_fiction');[Console]::Error.Write('warning');exit 0"))
if ((Invoke-A2PrivateProcess $shell "-NoProfile -EncodedCommand $payload") -cne 'whsec_fiction') { throw 'Native output capture failed.' }
$payload=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes("[Console]::Error.Write('whsec_fiction');exit 1"))
$refused=$false
try { Invoke-A2PrivateProcess $shell "-NoProfile -EncodedCommand $payload" | Out-Null } catch {
    $refused=$true
    if ($_.Exception.Message -match 'whsec_') { throw 'Private native error leaked output.' }
}
if (-not $refused) { throw 'Nonzero native exit must fail.' }
Write-Output 'A2_SIGNING_SYNC_SAFETY=SUCCESS'
