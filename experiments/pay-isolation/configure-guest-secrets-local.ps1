# Phase 5.4, secrets only. Run on the user's PC; no Docker or service mutation.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
if ([IO.Path]::GetFullPath((Get-Location).Path) -cne $repo) { throw 'Run from repository root.' }
$folder = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'MVDW/A2-local'))
if ($folder -eq $repo -or $folder.StartsWith($repo + [IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) {
    throw 'Secrets must remain outside repository.'
}
$allowed = @([Security.Principal.WindowsIdentity]::GetCurrent().User.Value,'S-1-5-18')
function Check-Private([string]$Path) {
    $item = Get-Item -LiteralPath $Path -Force
    while ($null -ne $item) {
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Linked secret path forbidden.' }
        if ($item -is [IO.DirectoryInfo]) { $item = $item.Parent } else { $item = $item.Directory }
    }
    $acl = Get-Acl -LiteralPath $Path
    if ($acl.Owner -notin $allowed -and $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -notin $allowed) {
        throw 'Unexpected secret artifact owner.'
    }
    foreach ($rule in $acl.Access) {
        if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -notin $script:allowed) {
            throw 'Secret permissions must be restricted to current user and SYSTEM.'
        }
    }
}
# Reuse the already protected A2 directory, without changing any existing ACL.
Check-Private $folder
if (-not (Get-Acl -LiteralPath $folder).AreAccessRulesProtected) { throw 'A2 secret directory inheritance must be disabled.' }
Check-Private (Join-Path $folder 'postgres.env')
$path = Join-Path $folder 'guest-local.env'
$names = @('MVDW_GUEST_INTERNAL_SECRET','MVDW_GUEST_LIMIT_PEPPER','MVDW_GUEST_FIRST_ACCESS_SECRET')
if (Test-Path -LiteralPath $path) {
    # First-access key is durable: never rotate or replace an existing file.
    Check-Private $path
    $lines = [IO.File]::ReadAllLines($path)
    if ($lines.Count -ne 3) { throw 'Existing guest file needs diagnosis; preserved without changes.' }
    $values = @()
    for ($i=0; $i -lt 3; $i++) {
        if ($lines[$i] -cnotmatch ('^' + $names[$i] + '=([a-f0-9]{64})$')) {
            throw 'Existing guest file needs diagnosis; preserved without changes.'
        }
        $values += $Matches[1]
    }
    if (@($values | Select-Object -Unique).Count -ne 3) { throw 'Existing guest keys are not independent; preserved.' }
    Write-Output 'GUEST_STEP_5_4_SECRETS=ALREADY_PRESENT_VALID'
} else {
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $values = @()
        foreach ($name in $names) {
            do {
                $bytes = New-Object byte[] 32
                $rng.GetBytes($bytes)
                $value = ([BitConverter]::ToString($bytes)).Replace('-','').ToLowerInvariant()
            } while ($value -in $values)
            $values += $value
        }
        $lines = for ($i=0; $i -lt 3; $i++) { $names[$i] + '=' + $values[$i] }
        $data = (New-Object Text.UTF8Encoding($false)).GetBytes(($lines -join "`n") + "`n")
        # CreateNew prevents an overwrite; the protected parent restricts access
        # from creation, before any secret byte is written.
        $stream = [IO.File]::Open($path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
        try { Check-Private $path; $stream.Write($data,0,$data.Length); $stream.Flush($true) }
        finally { $stream.Dispose() }
        Check-Private $path
    } finally {
        $rng.Dispose()
        $values = $null; $value = $null; $lines = $null; $data = $null; $bytes = $null
    }
    Write-Output 'GUEST_STEP_5_4_SECRETS=SUCCESS'
}
Write-Output 'THREE_INDEPENDENT_KEYS_PRIVATE_OUTSIDE_REPOSITORY=SUCCESS'
Write-Output 'EXISTING_SECRETS_AND_CART_PROOF=UNCHANGED'
Write-Output 'FIRST_ACCESS_KEY=RETAIN_DURABLY_DO_NOT_ROTATE'
Write-Output 'INJECTION_RELOAD_HTTP=NOT_EXECUTED'
