# Mocked refusal tests only: never contact Docker or write a database/backup.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$path = Join-Path $PSScriptRoot 'prepare-guest-local.ps1'
$tokens=$null; $parseErrors=$null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($path,[ref]$tokens,[ref]$parseErrors)
if ($parseErrors.Count) { throw 'Guest preparation PowerShell syntax failed.' }
$manifest = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48/manifest.json') -Raw | ConvertFrom-Json
$state = @{ calls = (New-Object 'System.Collections.Generic.List[string]'); scenario = ''; manifest = $manifest }
$dockerMock = {
    $state.calls.Add(($args -join ' '))
    $global:LASTEXITCODE = 0
    $line = $args -join ' '
    if ($line -eq 'context show') { return 'desktop-linux' }
    if ($line -like '*context inspect*') { return 'npipe:////./pipe/dockerDesktopLinuxEngine' }
    if ($line -like '*info --format*') {
        if ($state.scenario -eq 'engine') { return 'wrong-engine' }
        if ($state.scenario -eq 'native-failure') { $global:LASTEXITCODE=1; return 'SECRET_SENTINEL_MUST_NOT_ESCAPE' }
        return $state.manifest.engine
    }
    if ($line -like '*inspect --format*ecom-modern-postgres') {
        return (@{ Id='4d70e6fec7e05b7096caffa18fef584a66edac1db3857e981c932efe82c4dd6f';
            State=@{Running=$true;Health=@{Status='healthy'}}; Image=$state.manifest.imageId;
            Config=@{Labels=@{'com.docker.compose.project'='ecom-modern-dockerise';'com.docker.compose.service'='postgres'}} } | ConvertTo-Json -Depth 6 -Compress)
    }
    if ($line -like '*psql*') {
        $sql = ($input | Out-String)
        if ($sql -notmatch '^BEGIN READ ONLY;' -or $sql -match 'CREATE|GRANT|REVOKE') { throw 'Unexpected SQL reached mocked engine.' }
        if ($state.scenario -eq 'cluster') { return 'medusa:9999999999999999999' }
        return 'medusa:7674631945655078946'
    }
    throw 'Unexpected Docker operation in refusal test.'
}.GetNewClosure()
Set-Item -Path Function:\docker -Value $dockerMock
$saved = @{}
foreach ($key in @('DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH')) {
    $saved[$key] = [Environment]::GetEnvironmentVariable($key)
    [Environment]::SetEnvironmentVariable($key,$null)
}
try {
    foreach ($case in @(
        @{name='engine'; message='Engine identity changed.'},
        @{name='cluster'; message='Database cluster identity changed.'},
        @{name='native-failure'; message='Guest step 5 stopped:*'},
        @{name='missing-proof'; message='Schema requires the successful backup receipt.'}
    )) {
        $state.scenario=$case.name; $state.calls.Clear(); $caught=''
        try { & $path -Phase Schema | Out-Null } catch { $caught=$_.Exception.Message }
        if ($caught -notlike $case.message -or $caught -like '*SECRET_SENTINEL*') { throw "Refusal failed: $($case.name) ($caught)" }
        if (@($state.calls | Where-Object { $_ -match 'pg_dump|pg_restore| cp | mkdir | rm | rmdir |compose' }).Count) { throw 'Refusal performed a mutation.' }
    }
    $state.scenario='missing-proof'; $state.calls.Clear(); $caught=''
    try { & $path -Phase Backup -Receipt 'not-permitted' | Out-Null } catch { $caught=$_.Exception.Message }
    if ($caught -cne 'Backup does not accept an existing receipt.') { throw 'Ambiguous backup invocation accepted.' }
    Write-Output 'GUEST_PREPARATION_MOCKED_REFUSALS=SUCCESS CASES=5'
    Write-Output 'REAL_BACKUP_SCHEMA_ACL=NOT_VALIDATED'
} finally {
    foreach ($key in $saved.Keys) { [Environment]::SetEnvironmentVariable($key,$saved[$key]) }
    Remove-Item Function:\docker
}
