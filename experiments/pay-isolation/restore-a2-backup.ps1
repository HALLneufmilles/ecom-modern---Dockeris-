param(
    [Parameter(Mandatory=$true)][string]$Backup,
    [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{64}$')][string]$Sha256
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
foreach ($key in @('DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH')) {
    if ([Environment]::GetEnvironmentVariable($key,'Process')) { throw "Ambiguous Docker target: $key" }
}
function Get-DockerOperation([string[]]$Arguments) {
    $items=@($Arguments)
    if ($items.Count -ge 2 -and $items[0] -ceq '--context') {
        $items=@($items | Select-Object -Skip 2)
    }
    if (!$items.Count) { return 'docker (unknown operation)' }
    if ($items[0] -ceq 'exec' -and $items.Count -ge 3) {
        $program=$items[2]
        if ($program -cin @('sh','cat','sha256sum','pg_restore','psql')) {
            return "docker exec <disposable> $program"
        }
        return 'docker exec <disposable> (unknown program)'
    }
    if ($items[0] -cin @('context','image') -and $items.Count -ge 2 -and
        $items[1] -cin @('show','inspect')) { return "docker $($items[0]) $($items[1])" }
    if ($items[0] -cin @('info','inspect','ps','create','start','cp','rm')) {
        return "docker $($items[0])"
    }
    return 'docker (unknown operation)'
}
function Docker-Checked([string[]]$Arguments) {
    $previous=$ErrorActionPreference
    try {
        $ErrorActionPreference='Continue'
        $output=& docker @Arguments 2>&1
        $code=$LASTEXITCODE
    } finally { $ErrorActionPreference=$previous }
    if ($code -ne 0) {
        $operation=Get-DockerOperation $Arguments
        $failure=[System.InvalidOperationException]::new("Docker operation failed ($code): $operation. Native diagnostic attached to the exception in memory.")
        $failure.Data['A2Command']=$operation
        $failure.Data['A2ExitCode']=$code
        # Native output may include business data. Never print it automatically.
        # This is retained in the caller's ErrorRecord, not in a diagnostic file.
        $failure.Data['A2NativeOutput']=($output | Out-String)
        throw $failure
    }
    return ($output | Out-String).Trim()
}
function Invoke-ArchiveTransfer(
    [string]$Executable,
    [string]$NativeArguments,
    [string]$InputFile,
    [int]$TimeoutMilliseconds=120000
) {
    # PowerShell 5.1 pipelines convert native stdin to text. Copy the archive
    # directly to the process's binary stream instead.
    $source=[IO.File]::OpenRead($InputFile)
    $process=New-Object System.Diagnostics.Process
    $started=$false
    try {
        $process.StartInfo.FileName=$Executable
        $process.StartInfo.Arguments=$NativeArguments
        $process.StartInfo.UseShellExecute=$false
        $process.StartInfo.CreateNoWindow=$true
        $process.StartInfo.RedirectStandardInput=$true
        $process.StartInfo.RedirectStandardOutput=$true
        $process.StartInfo.RedirectStandardError=$true
        $started=$process.Start()
        if (!$started) { throw 'Archive transfer process did not start.' }
        $watch=[Diagnostics.Stopwatch]::StartNew()
        $stdout=$process.StandardOutput.ReadToEndAsync()
        $stderr=$process.StandardError.ReadToEndAsync()
        $copy=$source.CopyToAsync($process.StandardInput.BaseStream)
        $copyFailed=$false
        $timedOut=$false
        try {
            if (!$copy.Wait($TimeoutMilliseconds)) { $timedOut=$true }
        } catch { $copyFailed=$true }
        if (!$timedOut) {
            try { $process.StandardInput.Close() } catch { $copyFailed=$true }
            $remaining=[Math]::Max(1,$TimeoutMilliseconds-[int]$watch.ElapsedMilliseconds)
            if (!$process.WaitForExit($remaining)) { $timedOut=$true }
        }
        if ($timedOut) {
            $failure=[TimeoutException]::new('Binary archive transfer timed out.')
            $failure.Data['A2Command']='docker exec -i <disposable> sh (binary archive transfer)'
            throw $failure
        }
        $nativeError=$stderr.GetAwaiter().GetResult()
        $nativeOutput=$stdout.GetAwaiter().GetResult()
        if ($process.ExitCode -ne 0 -or $copyFailed) {
            $failure=[InvalidOperationException]::new("Binary archive transfer failed (exit $($process.ExitCode)). Native diagnostic attached to the exception in memory.")
            $failure.Data['A2Command']='docker exec -i <disposable> sh (binary archive transfer)'
            $failure.Data['A2ExitCode']=$process.ExitCode
            $failure.Data['A2NativeOutput']=$nativeError
            $failure.Data['A2InputCopyFailed']=$copyFailed
            throw $failure
        }
        return $nativeOutput
    } finally {
        $source.Dispose()
        if ($started -and !$process.HasExited) {
            $process.Kill()
            $process.WaitForExit(5000) | Out-Null
        }
        $process.Dispose()
    }
}
$context=Docker-Checked @('context','show')
if ($context -cnotmatch '^[a-zA-Z0-9][a-zA-Z0-9_.-]*$') { throw 'Invalid Docker context name.' }
$endpoint=Docker-Checked @('context','inspect',$context,'--format','{{.Endpoints.docker.Host}}')
if ($endpoint -notin @('npipe:////./pipe/docker_engine','npipe:////./pipe/dockerDesktopLinuxEngine')) { throw 'Local Docker pipe required.' }
function D([string[]]$Arguments) { Docker-Checked (@('--context',$context)+$Arguments) }
$engine=D @('info','--format','{{.ID}}')
if ((D @('info','--format','{{.OSType}}')) -cne 'linux' -or !$engine) { throw 'Linux Engine identity required.' }
$archive=(Resolve-Path -LiteralPath $Backup).Path
if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -cne $Sha256) { throw 'Backup SHA256 mismatch.' }
$image=D @('image','inspect','postgres:15-alpine','--format','{{.Id}}')
if ($image -notmatch '^sha256:[a-f0-9]{64}$') { throw 'Local image required.' }
$nonce=[Guid]::NewGuid().ToString('N')
$name="a2-restore-$nonce"
$id=$null
$restored=$false
function Inspect-Disposable([switch]$IdentityOnly) {
    if ((D @('info','--format','{{.ID}}')) -cne $engine) { throw 'Engine changed.' }
    $c=(D @('inspect','--format','{{json .}}',$id)) | ConvertFrom-Json
    if ($c.Id -cne $id -or $c.Name -cne "/$name" -or $c.Image -cne $image -or
        $c.Config.Labels.'mvdw.a2.restore' -cne $nonce) { throw 'Disposable identity mismatch.' }
    if ($IdentityOnly) { return }
    $mountProperty=$c.PSObject.Properties['Mounts']
    if (!$mountProperty -and $c.State.Status -cne 'created') { throw 'Running mount inventory missing.' }
    $mounts=@()
    if ($mountProperty) { $mounts=@($mountProperty.Value | Where-Object { $null -ne $_ }) }
    if ($c.HostConfig.NetworkMode -cne 'none' -or
        $c.HostConfig.Privileged -or $c.HostConfig.PublishAllPorts -or
        ($c.HostConfig.PortBindings -and @($c.HostConfig.PortBindings.PSObject.Properties).Count -gt 0) -or
        ($c.HostConfig.Binds -and @($c.HostConfig.Binds).Count -gt 0) -or
        @($mounts | Where-Object { $_.Type -ne 'tmpfs' -or $_.Destination -cne '/var/lib/postgresql/data' }).Count -gt 0 -or
        $mounts.Count -gt 1 -or
        @($c.HostConfig.Tmpfs.PSObject.Properties.Name).Count -ne 1 -or
        !$c.HostConfig.Tmpfs.'/var/lib/postgresql/data') { throw 'Disposable identity or isolation mismatch.' }
}
function Assert-LiveTmpfs([string]$MountInfo) {
    $entries=@($MountInfo -split '\r?\n' | ForEach-Object {
        $parts=$_ -split ' - ',2
        if ($parts.Count -eq 2) {
            $left=$parts[0] -split '\s+'
            $right=$parts[1] -split '\s+'
            if ($left.Count -ge 6 -and $left[4] -ceq '/var/lib/postgresql/data') {
                [pscustomobject]@{Fs=$right[0];Options=($left[5] -split ',')}
            }
        }
    })
    if ($entries.Count -ne 1 -or $entries[0].Fs -cne 'tmpfs' -or
        $entries[0].Options -cnotcontains 'rw') { throw 'Live tmpfs missing/incorrect.' }
}
# Recover only containers left before startup by this script's older inspection.
# A running or populated environment is never selected by this recovery.
$previousIds=D @('ps','--all','--no-trunc','--filter','label=mvdw.a2.restore','--filter','status=created','--format','{{.ID}}')
foreach ($previousId in ($previousIds -split '\r?\n' | Where-Object { $_ })) {
    if ($previousId -notmatch '^[a-f0-9]{64}$') { throw 'Invalid previous container ID.' }
    $previous=(D @('inspect','--format','{{json .}}',$previousId)) | ConvertFrom-Json
    $previousNonce=$previous.Config.Labels.'mvdw.a2.restore'
    if ($previousNonce -notmatch '^[a-f0-9]{32}$' -or $previous.Name -cne "/a2-restore-$previousNonce" -or
        $previous.Id -cne $previousId -or $previous.Image -cne $image -or $previous.State.Status -cne 'created' -or
        $previous.HostConfig.NetworkMode -cne 'none') { throw 'Previous container identity mismatch.' }
    if ((D @('info','--format','{{.ID}}')) -cne $engine) { throw 'Engine changed.' }
    D @('rm',$previousId) | Out-Null
    if ((D @('ps','--all','--no-trunc','--filter',"id=$previousId",'--format','{{.ID}}'))) { throw 'Previous container removal unconfirmed.' }
    Write-Output 'A2_PREVIOUS_CREATED_CONTAINER_REMOVAL=SUCCESS'
}
try {
    $id=D @('create','--pull=never','--name',$name,'--label',"mvdw.a2.restore=$nonce",
        '--network=none','--memory=2g','--memory-swap=2g','--security-opt','no-new-privileges',
        '--tmpfs','/var/lib/postgresql/data:rw,size=1536m',
        '--env','POSTGRES_USER=medusa','--env','POSTGRES_DB=medusa',
        '--env','POSTGRES_HOST_AUTH_METHOD=trust',
        $image,'postgres','-c','listen_addresses=','-c','statement_timeout=120000')
    if ($id -notmatch '^[a-f0-9]{64}$') { throw 'Container identity unavailable.' }
    Inspect-Disposable
    D @('start',$id) | Out-Null
    Inspect-Disposable
    D @('exec',$id,'sh','-c','i=0; until pg_isready -q -U medusa -d medusa; do i=$((i+1)); [ "$i" -lt 30 ] || exit 1; sleep 1; done') | Out-Null
    $mounts=D @('exec',$id,'cat','/proc/self/mountinfo')
    Assert-LiveTmpfs $mounts
    # docker cp cannot reliably address tmpfs. Write inside the live mount.
    Inspect-Disposable
    Assert-LiveTmpfs (D @('exec',$id,'cat','/proc/self/mountinfo'))
    $dockerExecutable=(Get-Command docker -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
    $transferArguments='--context '+$context+' exec -i '+$id+' sh -c "umask 077; exec cat > /var/lib/postgresql/data/backup.dump"'
    Invoke-ArchiveTransfer $dockerExecutable $transferArguments $archive | Out-Null
    $copied=(D @('exec',$id,'sha256sum','/var/lib/postgresql/data/backup.dump')).Split(' ')[0]
    if ($copied -cne $Sha256) { throw 'Copied archive SHA256 mismatch.' }
    D @('exec',$id,'pg_restore','--exit-on-error','--single-transaction','--no-owner','--no-acl',
        '-U','medusa','-d','medusa','/var/lib/postgresql/data/backup.dump') | Out-Null
    $count=D @('exec',$id,'psql','-X','-w','-U','medusa','-d','medusa','-At','-v','ON_ERROR_STOP=1','-c',
        "BEGIN READ ONLY; SELECT count(*) FROM pg_catalog.pg_tables WHERE schemaname='public'; COMMIT;")
    if ($count -notmatch '(?m)^148\r?$') { throw 'Unexpected restored table count.' }
    if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -cne $Sha256) { throw 'Host backup changed.' }
    $restored=$true
} finally {
    if ($id -and $id -match '^[a-f0-9]{64}$') {
        Inspect-Disposable -IdentityOnly
        D @('rm','--force',$id) | Out-Null
        if ((D @('ps','--all','--no-trunc','--filter',"id=$id",'--format','{{.ID}}'))) { throw "Cleanup not verified: $id" }
        Write-Output 'A2_RESTORE_CONTAINER_REMOVAL=SUCCESS'
    } elseif ($id) { throw "Container creation uncertain; inspect name $name" }
}
if (!$restored) { throw 'Restoration not validated.' }
Write-Output 'A2_BACKUP_RESTORE_REHEARSAL=SUCCESS'
