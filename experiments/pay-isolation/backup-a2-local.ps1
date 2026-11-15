$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
function Invoke-DockerChecked([string[]] $DockerArguments) {
    $previous = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        $output = & docker @DockerArguments 2>&1
        $code = $LASTEXITCODE
    } finally { $ErrorActionPreference = $previous }
    if ($code -ne 0) { throw "Docker backup operation failed with exit code $code." }
    return $output
}
$nonce = [Guid]::NewGuid().ToString('N')
$remote = "/tmp/a2-backup-$nonce.dump"
$folder = Join-Path $env:LOCALAPPDATA 'MVDW/A2-backups'
[IO.Directory]::CreateDirectory($folder) | Out-Null
$archive = Join-Path $folder "medusa-$nonce.dump"
$container = (Invoke-DockerChecked @('inspect','--format','{{.Id}}','ecom-modern-postgres') | Out-String).Trim()
if ($container -notmatch '^[a-f0-9]{64}$') { throw 'PostgreSQL container identity unavailable.' }
$identity = (Invoke-DockerChecked @('exec',$container,'psql','-X','-w','-U','medusa','-d','medusa','-At','-c',
    "SELECT current_database() || ':' || current_setting('server_version_num');") | Out-String).Trim()
if ($identity -notmatch '^medusa:15[0-9]{4}$') { throw 'Unexpected PostgreSQL database or version.' }
Invoke-DockerChecked @('exec',$container,'pg_dump','-w','-U','medusa','-d','medusa','--format=custom',"--file=$remote") | Out-Null
Invoke-DockerChecked @('exec',$container,'pg_restore','--list',$remote) | Out-Null
$remoteHash = (Invoke-DockerChecked @('exec',$container,'sha256sum',$remote) | Out-String).Trim().Split(' ')[0]
Invoke-DockerChecked @('cp',"${container}:$remote",$archive) | Out-Null
$localHash = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
if ($remoteHash -cne $localHash -or (Get-Item -LiteralPath $archive).Length -le 0) { throw 'Backup integrity check failed. Copies retained.' }
# Delete only this run's verified temporary archive. Keep the host backup.
if ($remote -notmatch '^/tmp/a2-backup-[a-f0-9]{32}\.dump$') { throw 'Unexpected temporary archive path.' }
Invoke-DockerChecked @('exec',$container,'rm','--',$remote) | Out-Null
Write-Output 'A2_BACKUP_ARCHIVE_AND_SHA256=SUCCESS'
Write-Output "BACKUP=$archive"
Write-Output "SHA256=$localHash"
Write-Output 'RESTORE_REHEARSAL=NOT_VALIDATED'
