param(
    [Parameter(Mandatory=$true,ParameterSetName='Payment')][string]$PaymentIntent,
    [Parameter(ParameterSetName='Payment')][switch]$ProofOnly,
    [Parameter(Mandatory=$true,ParameterSetName='Order')][ValidateRange(40,40)][int]$OrderNumber
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
if ($PSCmdlet.ParameterSetName -eq 'Payment' -and $PaymentIntent -cnotmatch '^pi_[A-Za-z0-9]+$') { throw 'Invalid PaymentIntent ID.' }
function D([string[]]$Arguments,[string]$InputText='') {
    $previous=$ErrorActionPreference
    try {
        $ErrorActionPreference='Continue'
        if ($InputText) { $output=$InputText | & docker @Arguments 2>&1 } else { $output=& docker @Arguments 2>&1 }
        $exit=$LASTEXITCODE
    } finally { $ErrorActionPreference=$previous }
    if ($exit -ne 0) {
        foreach ($line in $output) { if ($line.ToString() -match '^A2_(?:ORDER_DIAG_FAILED stage=[a-z-]+ code=[A-Za-z0-9_]+|PROOF_FAILED stage=[a-z-]+ code=[A-Za-z0-9_]+|PROOF_[A-Z_]+=\{.*\}|PURCHASE_(?:DIAG_FAILED stage=[a-z-]+ code=[A-Za-z0-9_]{2,64} type=[A-Za-z]{2,64} http=[0-9]{1,3}|[A-Z_]+=\{.*\}|[A-Z_]+=\[.*\]))$') { Write-Host $line.ToString() } }
        throw "Read-only purchase diagnostic stopped (Docker exit $exit)."
    }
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
$bootstrap='const fs=require(''node:fs''),Module=require(''node:module'');const p=JSON.parse(fs.readFileSync(0,''utf8''));const m=new Module(''/medusa/a2-purchase-diagnostic.cjs'');m.paths=Module._nodeModulePaths(''/medusa'');m._compile(p.source,''/medusa/a2-purchase-diagnostic.cjs'');m.exports.diagnose(p).catch(()=>{process.exitCode=1});'
$sourceFile=if ($PSCmdlet.ParameterSetName -eq 'Order') { 'diagnose-a2-order.cjs' } elseif ($ProofOnly) { 'proof-a2-purchase.cjs' } else { 'diagnose-a2-purchase.cjs' }
$payload=@{paymentIntent=$PaymentIntent;orderNumber=$OrderNumber;source=[IO.File]::ReadAllText((Join-Path $PSScriptRoot $sourceFile))}|ConvertTo-Json -Compress
D ($docker+@('exec','-i','-w','/medusa',$backend.Id,'node','-e',$bootstrap)) $payload | Write-Output
