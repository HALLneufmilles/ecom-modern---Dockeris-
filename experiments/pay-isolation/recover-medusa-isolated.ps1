param(
    [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{32}$')][string]$RunNonce,
    [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{64}$')][string]$PostgresId
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$manifestPath=Join-Path $PSScriptRoot 'schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48/manifest.json'
if ((Get-FileHash -LiteralPath $manifestPath -Algorithm SHA256).Hash.ToLowerInvariant() -cne 'c4b46b105b3b65ece6b6fa689fb7d405b4585c09010cb0f2e78700536272a1ce') {throw 'Manifest identity changed.'}
$manifest=Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
$context=& docker context show
if ($LASTEXITCODE -ne 0 -or $context -notmatch '^[\w.-]+$') {throw 'Context unavailable.'}
$inputJson=@{nonce=$RunNonce;id=$PostgresId;context=$context;engine=$manifest.engine} | ConvertTo-Json -Compress
$saved=$ErrorActionPreference
try {
    $ErrorActionPreference='Continue'
    $output=@($inputJson | & node (Join-Path $PSScriptRoot 'medusa-isolated-cleanup.cjs') 2>&1)
    $code=$LASTEXITCODE
} finally {$ErrorActionPreference=$saved}
$output | ForEach-Object {$_.ToString()}
if ($code -ne 0) {throw 'Disposable Medusa recovery not verified.'}
