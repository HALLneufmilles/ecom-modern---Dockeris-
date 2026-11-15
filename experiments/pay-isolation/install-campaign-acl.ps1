# Run the reviewed copy with Windows PowerShell 5.1 from a trusted admin terminal.
# Current directory: approved source tree. stage-campaign.ps1 is reviewed alongside this script.
#Requires -RunAsAdministrator
#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
throw 'Installation suspended: effective sandbox isolation and trusted baseline require review.'
if ($PSVersionTable.PSEdition -ne 'Desktop') { throw 'Use Windows PowerShell 5.1.' }
$base = 'C:\ProgramData\MvdwLab'
$repo = Join-Path $base 'baseline'
$runtime = 'ASUSPC\40mru'
$stage = Join-Path $PSScriptRoot 'stage-campaign.ps1'
& $stage
if (Test-Path -LiteralPath $base) { throw 'Fresh installation required.' }
if ((Get-Item C:\ProgramData -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Redirected ProgramData.' }
$acl = New-Object Security.AccessControl.DirectorySecurity
$acl.SetAccessRuleProtection($true, $false)
$admins = [Security.Principal.SecurityIdentifier]'S-1-5-32-544'
$system = [Security.Principal.SecurityIdentifier]'S-1-5-18'
$acl.SetOwner($admins)
foreach ($id in @($admins,$system)) {
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($id,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))
}
# Create with the final DACL in one operation. Win32 also rejects an existing
# directory if another process creates it between Test-Path and this call.
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
public static class PrivateCampaignDirectory {
    [StructLayout(LayoutKind.Sequential)]
    struct Attributes { public int length; public IntPtr descriptor; public int inherit; }
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern bool CreateDirectoryW(string path, ref Attributes attributes);
    public static void Create(string path, byte[] descriptor) {
        var pin = GCHandle.Alloc(descriptor, GCHandleType.Pinned);
        try {
            var attributes = new Attributes { length = Marshal.SizeOf(typeof(Attributes)), descriptor = pin.AddrOfPinnedObject() };
            if (!CreateDirectoryW(path, ref attributes)) throw new Win32Exception(Marshal.GetLastWin32Error());
        } finally { pin.Free(); }
    }
}
'@
[PrivateCampaignDirectory]::Create($base,$acl.GetSecurityDescriptorBinaryForm())
& $stage -Install
$state = New-Item -ItemType Directory -Path (Join-Path $base 'state')
$git = 'C:\Program Files\Git\cmd\git.exe'
function Invoke-PrivateGit([string[]]$Arguments) {
    & $git -C $repo @Arguments
    if ($LASTEXITCODE -ne 0) { throw 'Private Git initialization failed.' }
}
$env:GIT_CONFIG_GLOBAL = 'NUL'
$env:GIT_CONFIG_NOSYSTEM = '1'
Invoke-PrivateGit -Arguments @('init','--template=')
Invoke-PrivateGit -Arguments @('add','--','.')
Invoke-PrivateGit -Arguments @('-c','user.name=MvdwLab','-c','user.email=lab@localhost','commit','-m','Baseline locale du laboratoire')
$campaign = Join-Path $repo 'experiments/pay-isolation/campaign-session.cjs'
$slots = & 'C:\Program Files\nodejs\node.exe' -e 'console.log(require(process.argv[1]).files.join(String.fromCharCode(10)))' $campaign
if ($LASTEXITCODE -ne 0 -or @($slots).Count -ne 13) { throw 'Invalid installed slot inventory.' }
function Set-Rights([string[]]$Arguments) {
    & 'C:\Windows\System32\icacls.exe' @Arguments | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'ACL operation failed; leave session inactive.' }
}
# Owner rights would otherwise let a non-elevated owner change the DACL.
Set-Rights -Arguments @($base,'/setowner','*S-1-5-32-544','/T')
Set-Rights -Arguments @($base,'/grant',"${runtime}:(OI)(CI)(RX)")
foreach ($slot in $slots) {
    Set-Rights -Arguments @((Join-Path $repo $slot),'/grant',"${runtime}:(W)")
}
# WD on a directory permits new files, without delete-child or new subdirectories.
# Only newly created files owned by the operator receive creator-owner modification.
$artifacts = Join-Path $repo 'experiments/pay-isolation/schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48'
foreach ($dir in @($state.FullName,$artifacts)) {
    Set-Rights -Arguments @($dir,'/grant',"${runtime}:(WD)",'*S-1-3-0:(OI)(IO)(M)')
}
Write-Output 'Private baseline staged; perform access checks before serving.'
