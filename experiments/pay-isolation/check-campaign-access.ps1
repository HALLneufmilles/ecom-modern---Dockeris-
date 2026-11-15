# Probe effective Windows access without creating, truncating or deleting anything.
param([Parameter(Mandatory)][ValidateSet('Operator','Sandbox')][string]$Mode)
$ErrorActionPreference = 'Stop'
$base = 'C:\ProgramData\MvdwLab'
$repo = Join-Path $base 'baseline'
$lab = Join-Path $repo 'experiments/pay-isolation'
$art = Join-Path $lab 'schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48'
$state = Join-Path $base 'state'
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
public static class CampaignAccess {
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern SafeFileHandle CreateFileW(string path, uint access, uint share, IntPtr security, uint disposition, uint flags, IntPtr template);
    public static bool CanOpen(string path, uint access) {
        using(var handle = CreateFileW(path, access, 7, IntPtr.Zero, 3, 0x02000000, IntPtr.Zero)) {
            if(!handle.IsInvalid) return true;
            int error = Marshal.GetLastWin32Error();
            if(error == 5) return false;
            throw new Win32Exception(error);
        }
    }
}
'@
function Check([string]$Path,[uint32]$Mask,[bool]$Expected) {
    if ([CampaignAccess]::CanOpen($Path,$Mask) -ne $Expected) {
        throw "Unexpected access: $Path (mask $Mask); leave the launcher inactive."
    }
}
$operator = $Mode -eq 'Operator'
# The sandbox may be unable to read the installed module. Use the reviewed
# checker alongside the reviewed campaign-session.cjs for this inventory only.
$slots = & 'C:\Program Files\nodejs\node.exe' -e 'console.log(require(process.argv[1]).files.join(String.fromCharCode(10)))' (Join-Path $PSScriptRoot 'campaign-session.cjs')
if ($LASTEXITCODE -ne 0 -or @($slots).Count -ne 13) { throw 'Slot inventory unavailable.' }
Check 'C:\ProgramData' 64 $false
foreach ($slot in $slots) {
    $file = Join-Path $repo $slot
    Check $file 2 $operator
    Check $file 65536 $false
    Check $file 262144 $false
    $dir = [IO.Path]::GetDirectoryName($file)
    while ($dir.StartsWith($base,[StringComparison]::OrdinalIgnoreCase)) {
        foreach ($mask in @(2,4,64,65536,262144)) { Check $dir $mask $false }
        $dir = [IO.Path]::GetDirectoryName($dir)
    }
}
foreach ($file in @("$lab\campaign-session.cjs","$lab\medusa-isolated.cjs","$repo\.git\config","$repo\.git\index","$art\manifest.json")) {
    foreach ($mask in @(2,65536,262144)) { Check $file $mask $false }
}
foreach ($mask in @(2,4,64,65536,262144)) { Check "$repo\.git" $mask $false }
foreach ($dir in @($state,$art)) {
    Check $dir 2 $operator
    foreach ($mask in @(4,64,65536,262144)) { Check $dir $mask $false }
}
Write-Output "CAMPAIGN_ACCESS_$Mode=PASS"
