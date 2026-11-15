$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$tokens=$null
$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile(
    (Join-Path $PSScriptRoot 'restore-a2-backup.ps1'),[ref]$tokens,[ref]$errors)
if ($errors.Count) { throw 'Script syntax failed.' }
$function=$ast.Find({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Inspect-Disposable'},$true)
. ([scriptblock]::Create($function.Extent.Text))
$liveFunction=$ast.Find({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Assert-LiveTmpfs'},$true)
. ([scriptblock]::Create($liveFunction.Extent.Text))
$engine='fixture-engine'
$id='a'*64
$nonce='b'*32
$name="a2-restore-$nonce"
$image='sha256:'+'c'*64
$fixture=@{
    Id=$id; Name="/$name"; Image=$image
    Config=@{Labels=@{'mvdw.a2.restore'=$nonce}}
    State=@{Status='created'}
    HostConfig=@{
        NetworkMode='none'; Privileged=$false; PublishAllPorts=$false
        PortBindings=@{}; Binds=$null; Tmpfs=@{'/var/lib/postgresql/data'='rw,size=1536m'}
    }
}
function D([string[]]$Arguments) {
    if ($Arguments[0] -eq 'info') { return $engine }
    if ($Arguments[0] -ne 'inspect' -or $Arguments[1] -ne '--format' -or $Arguments[3] -cne $id) { throw 'Unexpected Docker invocation.' }
    return ($fixture | ConvertTo-Json -Depth 8 -Compress)
}
function Must-Refuse([scriptblock]$Action) {
    $refused=$false
    try { & $Action } catch { $refused=$true }
    if (!$refused) { throw 'Unsafe fixture accepted.' }
}
Inspect-Disposable
$fixture['Mounts']=@()
Inspect-Disposable
$fixture.State.Status='running'
Inspect-Disposable
Assert-LiveTmpfs '7 4 0:34 / /var/lib/postgresql/data rw,relatime - tmpfs tmpfs rw'
Must-Refuse { Assert-LiveTmpfs '' }
Must-Refuse { Assert-LiveTmpfs '7 4 0:34 / /var/lib/postgresql/data rw,relatime - ext4 dev rw' }
Must-Refuse { Assert-LiveTmpfs '7 4 0:34 / /var/lib/postgresql/data ro,relatime - tmpfs tmpfs ro' }
$fixture.Mounts=@(@{Type='tmpfs';Destination='/var/lib/postgresql/data'})
Inspect-Disposable
$fixture.Mounts=@(@{Type='bind';Destination='/var/lib/postgresql/data'})
Must-Refuse { Inspect-Disposable }
# Cleanup requires resource identity even when isolation inspection fails.
Inspect-Disposable -IdentityOnly
$fixture.Name='/principal'
Must-Refuse { Inspect-Disposable -IdentityOnly }
$fixture.Name="/$name"
$fixture.Config.Labels.'mvdw.a2.restore'='wrong'
Must-Refuse { Inspect-Disposable -IdentityOnly }
Write-Output 'RESTORE_INSPECTION_AND_LIVE_MOUNT_FIXTURES=SUCCESS'

foreach ($functionName in @('Get-DockerOperation','Docker-Checked')) {
    $node=$ast.Find({param($item) $item -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $item.Name -eq $functionName},$true)
    . ([scriptblock]::Create($node.Extent.Text))
}
$testNativeCode=1
function docker {
    Write-Output 'fictitious private payload'
    Write-Error 'pg_restore: error: unsupported version (1.99) in file header'
    $global:LASTEXITCODE=$testNativeCode
}
$savedPreference=$ErrorActionPreference
$caught=$null
try {
    Docker-Checked @('--context','fixture','exec',('a'*64),'pg_restore','private-argument') | Out-Null
} catch { $caught=$_ }
if (!$caught -or $caught.Exception.Data['A2Command'] -cne 'docker exec <disposable> pg_restore' -or
    $caught.Exception.Data['A2ExitCode'] -ne 1 -or
    $caught.Exception.Data['A2NativeOutput'] -notmatch 'unsupported version' -or
    $caught.Exception.Message -match 'private|1\.99' -or $ErrorActionPreference -cne $savedPreference) {
    throw 'Native failure diagnostic regression.'
}
$testNativeCode=0
$result=Docker-Checked @('info')
if ($result -notmatch 'fictitious private payload') { throw 'Successful output changed.' }
if ((Get-DockerOperation @('exec',('a'*64),'unknown-private-program')) -match 'unknown-private-program') {
    throw 'Unknown argument leaked.'
}
Remove-Item Function:\docker
Write-Output 'RESTORE_NATIVE_ERROR_DIAGNOSTICS=SUCCESS'

# Exercise the actual .NET binary stdin path with a local process, no Docker.
$transferFunction=$ast.Find({param($item) $item -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $item.Name -eq 'Invoke-ArchiveTransfer'},$true)
. ([scriptblock]::Create($transferFunction.Extent.Text))
$node=(Get-Command node -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$testFile=Join-Path $PSScriptRoot ("restore transfer fixture "+[Guid]::NewGuid().ToString('N')+".bin")
try {
    $bytes=New-Object byte[] 1048576
    for ($i=0;$i -lt $bytes.Length;$i++) { $bytes[$i]=[byte]($i % 256) }
    [IO.File]::WriteAllBytes($testFile,$bytes)
    $expectedHash=(Get-FileHash -LiteralPath $testFile -Algorithm SHA256).Hash.ToLowerInvariant()
    $nativeArgs='-e "const c=require(''crypto'');const h=c.createHash(''sha256'');let n=0;process.stdin.on(''data'',b=>{h.update(b);n+=b.length});process.stdin.on(''end'',()=>{process.stderr.write(''synthetic-warning'');process.stdout.write(n+'':''+h.digest(''hex''))})"'
    $received=Invoke-ArchiveTransfer $node $nativeArgs $testFile 10000
    if ($received -cne "$($bytes.Length):$expectedHash") { throw 'Binary archive transfer changed bytes.' }
    $caught=$null
    try {
        Invoke-ArchiveTransfer $node '-e "process.stdin.resume();process.stdin.on(''end'',()=>{process.stderr.write(''fictitious private failure'');process.exit(7)})"' $testFile 10000 | Out-Null
    } catch { $caught=$_ }
    if (!$caught -or $caught.Exception.Data['A2ExitCode'] -ne 7 -or
        $caught.Exception.Data['A2NativeOutput'] -cne 'fictitious private failure' -or
        $caught.Exception.Message -match 'private failure') { throw 'Binary transfer error diagnostic lost.' }
    $timedOut=$false
    try {
        Invoke-ArchiveTransfer $node '-e "process.stdin.resume();setInterval(()=>{},1000)"' $testFile 1000 | Out-Null
    } catch { $timedOut=$_.Exception -is [TimeoutException] }
    if (!$timedOut) { throw 'Transfer deadline was not enforced.' }
    if ((Get-FileHash -LiteralPath $testFile -Algorithm SHA256).Hash.ToLowerInvariant() -cne $expectedHash) {
        throw 'Source archive modified.'
    }
} finally {
    if (Test-Path -LiteralPath $testFile) { Remove-Item -LiteralPath $testFile }
}
Write-Output 'RESTORE_BINARY_TRANSFER=SUCCESS'
