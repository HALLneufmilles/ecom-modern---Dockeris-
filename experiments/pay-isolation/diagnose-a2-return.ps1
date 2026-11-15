param([switch]$Latest,[switch]$Purchase41)
# Read retained logs only. No HTTP call or DB write.
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
if ($Latest -and $Purchase41) { throw 'Select latest logs or the Order 41 incident.' }
function Get-A2ReturnWindow([bool]$Recent,[bool]$Order41) {
    if ($Recent) { return @('--since','10m') }
    # 15 November 2026, 16:02 CET = 15:02 UTC.
    if ($Order41) { return @('--since','2026-11-15T14:55:00Z','--until','2026-11-15T15:15:00Z') }
    return @('--since','2026-11-12T13:50:00Z','--until','2026-11-12T14:10:00Z')
}
foreach ($key in @('DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH')) {
    if ([Environment]::GetEnvironmentVariable($key)) { throw "Ambiguous Docker override: $key" }
}
$context=(& docker context show)
if ($LASTEXITCODE -ne 0) { throw 'Docker context unavailable.' }
$endpoint=(& docker --context $context context inspect $context --format '{{.Endpoints.docker.Host}}')
if ($LASTEXITCODE -ne 0 -or $endpoint -notin @('npipe:////./pipe/docker_engine','npipe:////./pipe/dockerDesktopLinuxEngine')) { throw 'Local Docker endpoint required.' }
$manifest=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48/manifest.json') -Raw | ConvertFrom-Json
$engine=(& docker --context $context info --format '{{.ID}}')
if ($LASTEXITCODE -ne 0 -or $engine -cne $manifest.engine) { throw 'Engine mismatch.' }
foreach ($service in @('server-dev','medusa')) {
    $ids=@(& docker --context $context ps --no-trunc --filter 'label=com.docker.compose.project=ecom-modern-dockerise' --filter "label=com.docker.compose.service=$service" --format '{{.ID}}')
    if ($LASTEXITCODE -ne 0 -or $ids.Count -ne 1 -or $ids[0] -notmatch '^[a-f0-9]{64}$') { throw "Expected one running $service service." }
    $previous=$ErrorActionPreference
    try {
        $ErrorActionPreference='Continue'
        $window=@(Get-A2ReturnWindow $Latest $Purchase41)
        $output=@(& docker --context $context logs @window $ids[0] 2>&1)
        $exit=$LASTEXITCODE
    } finally { $ErrorActionPreference=$previous }
    if ($exit -ne 0) { throw "Log read failed for $service." }
    $matchesFound=0
    foreach ($entry in $output) {
        $line=$entry.ToString() -replace '\x1B\[[0-?]*[ -/]*[@-~]',''
        if ($line -match '^A2_CHECKOUT_RETURN_AUTH=\{"status":401,"stage":"(cookie_read|order_lookup|customer_lookup|customer_update|cart_access)","reason":"(cookie_unavailable|medusa_unauthorized)","token_present":(true|false),"host":"(localhost|127\.0\.0\.1|other)"\}$') {
            Write-Output $line;$matchesFound++
        }
        if ($line.Contains('Stripe Checkout return status failed:')) {
            $category=if ($line -match '(?i)unauthori[sz]ed|jwt|token|authentication') { 'authentication' } else { 'unclassified' }
            "A2_RETURN_LOG service=$service component=checkout-status error=$category";$matchesFound++
        }
        if ($line.Contains('Medusa customer session restoration failed:')) {
            "A2_RETURN_LOG service=$service component=customer-session error=unavailable";$matchesFound++
        }
        if ($line -match '(GET|POST)\s+(/store/orders|/store/customers/me|/auth/customer/emailpass)(?:[?\s/])') {
            $method=$Matches[1];$route=$Matches[2]
            $statuses=@([regex]::Matches($line,'(?:\(|\s)([1-5][0-9]{2})(?:\)|\s)') | ForEach-Object { $_.Groups[1].Value })
            $statusText=if ($statuses.Count) { $statuses -join ',' } else { 'unknown' }
            "A2_RETURN_LOG service=$service method=$method route=$route status_candidates=$statusText";$matchesFound++
        }
    }
    "A2_RETURN_LOG_SUMMARY service=$service matching_entries=$matchesFound"
}
