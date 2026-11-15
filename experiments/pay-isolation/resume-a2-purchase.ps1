param([Parameter(Mandatory=$true)][string]$PaymentIntent,[Parameter(Mandatory=$true)][string]$EventId,[switch]$AfterNode16Fix)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
if ($PaymentIntent -cnotmatch '^pi_[A-Za-z0-9]+$' -or $EventId -cnotmatch '^evt_[A-Za-z0-9]+$') { throw 'Exact Stripe IDs required.' }
function Reserve-A2ResumeAttempt([string]$Folder,[string]$PaymentIntent,[string]$EventId,[bool]$AfterNode16Fix) {
    if ($PaymentIntent -cnotmatch '^pi_[A-Za-z0-9]+$' -or $EventId -cnotmatch '^evt_[A-Za-z0-9]+$') { throw 'Exact Stripe IDs required.' }
    $marker=Join-Path $Folder "resume-$PaymentIntent.attempt"
    if ($AfterNode16Fix) {
        $previous=Get-Item -LiteralPath $marker -ErrorAction Stop
        if ($previous.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Previous attempt links forbidden.' }
        $lines=[IO.File]::ReadAllLines($marker)
        if ($lines.Count -ne 2 -or $lines[0] -cne "event=$EventId" -or -not $lines[1].StartsWith('utc=')) { throw 'Previous attempt does not match this event.' }
        $marker=Join-Path $Folder "resume-$PaymentIntent.after-node16-fix.attempt"
    }
    # CreateNew is atomic. Neither the first nor second reservation is removed.
    $reservation=[IO.File]::Open($marker,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try {
        $bytes=[Text.Encoding]::UTF8.GetBytes("event=$EventId`nutc=$([DateTime]::UtcNow.ToString('o'))`n")
        $reservation.Write($bytes,0,$bytes.Length)
    } finally { $reservation.Dispose() }
}
function D([string[]]$Arguments,[string]$InputText='') {
    $previous=$ErrorActionPreference
    try {
        $ErrorActionPreference='Continue'
        if ($InputText) { $output=$InputText | & docker @Arguments 2>&1 } else { $output=& docker @Arguments 2>&1 }
        $exit=$LASTEXITCODE
    } finally { $ErrorActionPreference=$previous }
    foreach ($line in $output) {
        if ($line.ToString() -match '^A2_RESUME_') { Write-Host $line.ToString() }
    }
    if ($exit -ne 0) { throw "A2 single attempt stopped (Docker exit $exit). Do not rerun; retain the attempt marker." }
    return ($output | ForEach-Object { $_.ToString() }) -join "`n"
}
foreach ($key in @('DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH')) {
    if ([Environment]::GetEnvironmentVariable($key)) { throw "Ambiguous Docker override: $key" }
}
$context=(D @('context','show')).Trim();$docker=@('--context',$context)
$endpoint=(D ($docker+@('context','inspect',$context,'--format','{{.Endpoints.docker.Host}}'))).Trim()
if ($endpoint -notin @('npipe:////./pipe/docker_engine','npipe:////./pipe/dockerDesktopLinuxEngine')) { throw 'Local Docker endpoint required.' }
$manifest=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48/manifest.json') -Raw | ConvertFrom-Json
if ((D ($docker+@('info','--format','{{.ID}}'))).Trim() -cne $manifest.engine) { throw 'Engine mismatch.' }
$backend=D ($docker+@('inspect','--format','{{json .}}','ecom-modern-medusa')) | ConvertFrom-Json
if (-not $backend.State.Running -or $backend.Config.Labels.'com.docker.compose.service' -cne 'medusa' -or
    $backend.Config.Labels.'com.docker.compose.project' -cne 'ecom-modern-dockerise') { throw 'Backend identity mismatch.' }
$folder=Join-Path $env:LOCALAPPDATA 'MVDW/A2-local'
if ((Get-Item -LiteralPath $folder).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Attempt directory links forbidden.' }
$acl=Get-Acl -LiteralPath $folder
if (-not $acl.AreAccessRulesProtected) { throw 'Protected A2 directory required.' }
$allowed=@([Security.Principal.WindowsIdentity]::GetCurrent().User.Value,'S-1-5-18')
foreach ($rule in $acl.Access) {
    if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -notin $allowed) { throw 'A2 directory permissions refused.' }
}
$bootstrap='const fs=require(''node:fs''),Module=require(''node:module'');const p=JSON.parse(fs.readFileSync(0,''utf8''));const m=new Module(''/medusa/a2-single-resume.cjs'');m.paths=Module._nodeModulePaths(''/medusa'');m._compile(p.source,''/medusa/a2-single-resume.cjs'');m.exports.resume(p).catch(()=>{process.exitCode=1});'
$payload=@{paymentIntent=$PaymentIntent;eventId=$EventId;source=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'resume-a2-purchase.cjs'))}|ConvertTo-Json -Compress
Reserve-A2ResumeAttempt $folder $PaymentIntent $EventId ([bool]$AfterNode16Fix)
D ($docker+@('exec','-i','-w','/medusa',$backend.Id,'node','-e',$bootstrap)) $payload | Out-Null
