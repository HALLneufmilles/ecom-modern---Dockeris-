param(
    [switch]$GuestStep5,
    [ValidateSet('Enable','Disable')][string]$GuestCheckout,
    [switch]$StaffAccessRefresh
)
# Local activation only; no migrations, npm installation, pull or financial call.
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
function Get-A2SourceFiles([string]$Root) {
    $rootItem=Get-Item -LiteralPath $Root -Force -ErrorAction Stop
    if (-not $rootItem.PSIsContainer -or ($rootItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Source root must be a real directory.' }
    $pending=New-Object 'System.Collections.Generic.Stack[string]'
    $pending.Push($rootItem.FullName)
    while ($pending.Count -gt 0) {
        foreach ($item in Get-ChildItem -LiteralPath $pending.Pop() -Force -ErrorAction Stop) {
            if ($item.PSIsContainer -and $item.Name -in @('__tests__','node_modules','.medusa','.git')) { continue }
            if ($item.Name -match '^\.env|\.(pem|key)$|firebase-adminsdk|service-account') { continue }
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Source links forbidden.' }
            if ($item.PSIsContainer) { $pending.Push($item.FullName); continue }
            if ($item.Name -match '\.(spec|test)\.' -or
                $item.Extension -notin @('.ts','.tsx','.js','.cjs','.jsx','.json','.sql','.css','.scss','.svg')) { continue }
            $item.FullName
        }
    }
}
$repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
if ([IO.Path]::GetFullPath((Get-Location).Path) -cne $repo) { throw 'Run from repository root.' }
if ($StaffAccessRefresh -and ($GuestStep5 -or $GuestCheckout)) { throw 'Select only the staff refresh operation.' }
$guestMode=$GuestStep5 -or [bool]$GuestCheckout -or $StaffAccessRefresh
$guestCheckoutFlag=if ($GuestCheckout -eq 'Enable') { 'local-a2' } else { 'disabled' }
$guestMedusaCheckoutFlag=if ($GuestCheckout) { $guestCheckoutFlag } elseif ($GuestStep5) { 'local-a2' } else { 'disabled' }
if ($guestMode) {
    foreach ($key in @('A2_EXPRESS_GUEST_CHECKOUT','A2_MEDUSA_GUEST_CHECKOUT_ENABLED','MVDW_GUEST_CHECKOUT_ENABLED','MVDW_GUEST_ORDER_ORIGIN','NODE_ENV')) {
        if (Test-Path -LiteralPath "Env:$key") { throw "Ambiguous guest checkout shell override: $key" }
    }
    . (Join-Path $PSScriptRoot 'guest-local-operations.ps1')
}
if ($StaffAccessRefresh) { . (Join-Path $PSScriptRoot 'staff-local-operations.ps1') }
function D([string[]]$Arguments,[string]$InputText='') {
    $previous=$ErrorActionPreference
    try {
        $ErrorActionPreference='Continue'
        if ($guestMode) {
            $env:A2_EXPRESS_GUEST_CHECKOUT=$guestCheckoutFlag
            $env:A2_MEDUSA_GUEST_CHECKOUT_ENABLED=$guestMedusaCheckoutFlag
        }
        if ($InputText) { $output=$InputText | & docker @Arguments 2>&1 }
        else { $output=& docker @Arguments 2>&1 }
        $exit=$LASTEXITCODE
    } finally {
        if ($guestMode) {
            Remove-Item -LiteralPath Env:A2_EXPRESS_GUEST_CHECKOUT -ErrorAction SilentlyContinue
            Remove-Item -LiteralPath Env:A2_MEDUSA_GUEST_CHECKOUT_ENABLED -ErrorAction SilentlyContinue
        }
        $ErrorActionPreference=$previous
    }
    if ($exit -ne 0) {
        $script:lastDiagnostic=''
        foreach ($line in $output) {
            if ($line.ToString() -match '^A2_ACTIVATION_CHECK=FAILED stage=[a-z-]+ code=[A-Z0-9_]+$') { $script:lastDiagnostic=$line.ToString() }
            if ($line.ToString() -match '^GUEST_STEP_5_CHECK=FAILED mode=(backend|express) stage=[a-z-]+$') { $script:lastDiagnostic=$line.ToString() }
        }
        throw "A2 activation stopped at $script:phase (Docker exit $exit). $script:lastDiagnostic No migration was run. Do not repeat blindly."
    }
    return ($output | ForEach-Object { $_.ToString() }) -join "`n"
}
$phase='engine-identity'
$lastDiagnostic=''
if ([Environment]::GetEnvironmentVariable('A2_DATABASE_URL')) { throw 'Ambiguous A2_DATABASE_URL shell override.' }
if ([Environment]::GetEnvironmentVariable('A2_STRIPE_WEBHOOK_SECRET')) { throw 'Ambiguous A2_STRIPE_WEBHOOK_SECRET shell override.' }
foreach ($key in @('DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH')) {
    if ([Environment]::GetEnvironmentVariable($key)) { throw "Ambiguous Docker override: $key" }
}
$context=(D @('context','show')).Trim()
$docker=@('--context',$context)
$endpoint=(D ($docker+@('context','inspect',$context,'--format','{{.Endpoints.docker.Host}}'))).Trim()
if ($endpoint -notin @('npipe:////./pipe/docker_engine','npipe:////./pipe/dockerDesktopLinuxEngine')) { throw 'Local Docker endpoint required.' }
$manifest=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48/manifest.json') -Raw | ConvertFrom-Json
if ((D ($docker+@('info','--format','{{.ID}}'))).Trim() -cne $manifest.engine) { throw 'Engine identity mismatch.' }
$old=D ($docker+@('inspect','--format','{{json .}}','ecom-modern-medusa')) | ConvertFrom-Json
if (-not $old.State.Running -or $old.Config.Labels.'com.docker.compose.service' -cne 'medusa' -or
    $old.Config.Labels.'com.docker.compose.project' -cne 'ecom-modern-dockerise') { throw 'Expected running backend unavailable.' }
$phase='protected-credentials'
$folder=Join-Path $env:LOCALAPPDATA 'MVDW/A2-local'
$credentials=Join-Path $folder 'postgres.env'
$allowed=@([Security.Principal.WindowsIdentity]::GetCurrent().User.Value,'S-1-5-18')
foreach ($entry in @($folder,$credentials)) {
    if ((Get-Item -LiteralPath $entry).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Credential links forbidden.' }
    foreach ($rule in (Get-Acl -LiteralPath $entry).Access) {
        if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -notin $allowed) { throw 'Credentials are not restricted.' }
    }
}
if (-not (Get-Acl -LiteralPath $folder).AreAccessRulesProtected) { throw 'Credential directory inheritance is enabled.' }
$lines=[IO.File]::ReadAllLines($credentials)
if ($lines.Count -ne 2 -or $lines[0] -cnotmatch '^A2_DATABASE_URL=(postgresql://mvdw_capture_app:[a-f0-9]{64}@postgres:5432/medusa)$') { throw 'Unexpected credentials.' }
$appUrl=$Matches[1]
if ($guestMode) {
    Initialize-GuestStep5
    if ($StaffAccessRefresh) {
        $guestCheckoutFlag=(Get-GuestEnv $guestBefore['server-dev'])['MVDW_GUEST_CHECKOUT_ENABLED']
        $guestMedusaCheckoutFlag=(Get-GuestEnv $guestBefore.medusa)['MVDW_GUEST_CHECKOUT_ENABLED']
        if ($guestCheckoutFlag -notin @('local-a2','disabled') -or $guestMedusaCheckoutFlag -notin @('local-a2','disabled')) {
            throw 'Existing guest checkout authorization is not explicit.'
        }
    }
    if ($GuestStep5 -and -not $GuestCheckout -and
        (Get-GuestEnv $guestBefore['server-dev'])['MVDW_GUEST_CHECKOUT_ENABLED'] -ceq 'local-a2') {
        throw 'Express already has guest authorization. Select -GuestCheckout Enable or Disable explicitly.'
    }
}
$phase='compose-inputs'
$compose=$docker+@('compose','--project-name','ecom-modern-dockerise','--project-directory',$repo)
$rootEnv=Join-Path $repo '.env'
if (Test-Path -LiteralPath $rootEnv) { $compose+=@('--env-file',$rootEnv) }
$compose+=@('--env-file',$credentials)
$signingFile=Join-Path $folder 'stripe-local.env'
if (Test-Path -LiteralPath $signingFile) {
    if ((Get-Item -LiteralPath $signingFile).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Signing credential links forbidden.' }
    foreach ($rule in (Get-Acl -LiteralPath $signingFile).Access) {
        if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -notin $allowed) { throw 'Signing credentials are not restricted.' }
    }
    $compose+=@('--env-file',$signingFile)
}
$composeFiles=@((Join-Path $repo 'compose.yaml'),(Join-Path $repo 'compose.a2-local.yaml'))
$compose+=@('-f',$composeFiles[0],'-f',$composeFiles[1])
if ($guestMode) {
    $composeFiles+=Join-Path $repo 'compose.guest-local.yaml'
    $compose+=@('--env-file',$guestFile,'-f',$composeFiles[2])
}
if ($GuestCheckout -and -not $GuestStep5) {
    Invoke-GuestExpressCheckout
    return
}
$phase='restricted-role-preflight'
$checkSource=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'activate-a2-check.cjs'))
# Single-quoted JavaScript literals preserve Windows PowerShell 5 native argv.
$bootstrap='const fs=require(''node:fs''),Module=require(''node:module'');const p=JSON.parse(fs.readFileSync(0,''utf8''));const m=new Module(''/medusa/a2-activation-check.cjs'');m.paths=Module._nodeModulePaths(''/medusa'');m._compile(p.source,''/medusa/a2-activation-check.cjs'');m.exports.check(p).catch(()=>{process.exitCode=1});'
if (-not $GuestStep5) {
    $payload=@{source=$checkSource;preflight=$true;databaseUrl=$appUrl}|ConvertTo-Json -Compress
    $preflight=D ($docker+@('exec','-i','-w','/medusa',$old.Id,'node','-e',$bootstrap)) $payload
    if (-not $preflight.Contains('A2_ACTIVATION_PREFLIGHT=SUCCESS')) { throw 'Activation preflight marker missing.' }
    Write-Output 'A2_ACTIVATION_PREFLIGHT=SUCCESS'
}
$phase='offline-image'
$base=D ($docker+@('image','inspect','ecom-modern-dockerise-medusa:latest','--format','{{json .}}')) | ConvertFrom-Json
if ($base.Os -cne 'linux') { throw 'Verified local Linux image required.' }
if ($base.Id -cne $old.Image) {
    # Refresh an already activated A2 backend using the same dependency base.
    $active=D ($docker+@('image','inspect','mvdw-a2-medusa:local','--format','{{json .}}')) | ConvertFrom-Json
    if ($old.Config.Image -cne 'mvdw-a2-medusa:local' -or $old.Image -cne $active.Id) { throw 'Current backend image is neither the verified base nor the active A2 image.' }
}
$hashCommand='console.log(require(''node:crypto'').createHash(''sha256'').update(require(''node:fs'').readFileSync(''/medusa/package-lock.json'')).digest(''hex''))'
$imageLock=(D ($docker+@('exec',$old.Id,'node','-e',$hashCommand))).Trim()
if ($imageLock -cne (Get-FileHash -LiteralPath (Join-Path $repo 'medusa/package-lock.json') -Algorithm SHA256).Hash.ToLowerInvariant()) { throw 'Linux dependency lock differs. No installation or download attempted.' }
if ($StaffAccessRefresh) { Initialize-StaffLocalSecret }
$nonce=[Guid]::NewGuid().ToString('N')
$tempRoot=[IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$build=[IO.Path]::GetFullPath((Join-Path $tempRoot "a2-activation-$nonce"))
if (-not $build.StartsWith($tempRoot,[StringComparison]::OrdinalIgnoreCase)) { throw 'Invalid temporary build path.' }
$seed="mvdw-a2-source:$nonce"
$tagged=$false
try {
    [IO.Directory]::CreateDirectory((Join-Path $build 'backend/src')) | Out-Null
    $sourceRoot=Join-Path $repo 'medusa/apps/backend'
    $sources=@(Get-A2SourceFiles (Join-Path $sourceRoot 'src'))
    $count=0
    foreach ($file in $sources) {
        $relative=$file.Substring($sourceRoot.Length).TrimStart([char]92,[char]47)
        if ((Get-Item -LiteralPath $file).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Source links forbidden.' }
        $target=Join-Path (Join-Path $build 'backend') $relative
        [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target)) | Out-Null
        [IO.File]::WriteAllBytes($target,[IO.File]::ReadAllBytes($file));$count++
    }
    foreach ($name in @('medusa-config.ts','tsconfig.json','package.json','instrumentation.ts')) {
        [IO.File]::WriteAllBytes((Join-Path $build "backend/$name"),[IO.File]::ReadAllBytes((Join-Path $sourceRoot $name)))
    }
    if ($count -eq 0) { throw 'No backend sources staged.' }
    D ($docker+@('tag',$base.Id,$seed)) | Out-Null;$tagged=$true
    $recipe=@"
FROM $seed
RUN node -e "const fs=require('fs');for(const p of ['/medusa/apps/backend/src','/medusa/apps/backend/.medusa'])fs.rmSync(p,{recursive:true,force:true});"
COPY backend/ /medusa/apps/backend/
"@
    [IO.File]::WriteAllText((Join-Path $build 'Dockerfile'),$recipe,(New-Object Text.UTF8Encoding($false)))
    D ($docker+@('build','--pull=false','--network=none','--tag','mvdw-a2-medusa:local',$build)) | Out-Null
    Write-Output "A2_OFFLINE_SOURCE_IMAGE=SUCCESS FILES=$count"
    $phase='compose-preflight'
    D ($compose+@('config','--quiet')) | Out-Null
    $resolvedConfig=D ($compose+@('config','--format','json')) | ConvertFrom-Json
    $service=$resolvedConfig.services.medusa
    if ($service.environment.DATABASE_URL -cne $appUrl -or $service.environment.MVDW_PAY_PROTECTION_ENABLED -cne 'true' -or
        $service.environment.STRIPE_CHECKOUT_ENVIRONMENT -cne 'test' -or
        $service.environment.STRIPE_API_KEY -cnotmatch '^(sk|rk)_test_' -or
        $service.environment.STRIPE_WEBHOOK_SECRET -cnotmatch '^whsec_' -or
        $service.image -cne 'mvdw-a2-medusa:local') { throw 'Resolved Compose activation configuration refused.' }
    if ($GuestStep5) {
        Test-GuestCompose
        Invoke-GuestStep5
        return
    }
    $phase='backend-recreation'
    if ($StaffAccessRefresh) {
        Assert-StaffRefreshCompose
        D ($compose+@('up','-d','--no-deps','--no-build','--pull','never','--force-recreate','medusa','server-dev')) | Out-Null
    } else {
        D ($compose+@('up','-d','--no-deps','--no-build','--pull','never','medusa')) | Out-Null
    }
    function Wait-Backend {
        $payload=@{source=$checkSource;preflight=$false}|ConvertTo-Json -Compress
        for ($attempt=0;$attempt -lt 40;$attempt++) {
            try {
                $result=D ($docker+@('exec','-i','-w','/medusa','ecom-modern-medusa','node','-e',$bootstrap)) $payload
                if ($result.Contains('A2_ACTIVATION_RUNTIME=SUCCESS')) { return }
            } catch { }
            Start-Sleep -Seconds 3
        }
        throw "Backend readiness failed. $script:lastDiagnostic Activation remains unvalidated; no migration or automatic rollback was run."
    }
    Wait-Backend
    Write-Output 'A2_LOCAL_RESTRICTED_RUNTIME=SUCCESS'
    if ($StaffAccessRefresh) {
        Test-StaffRefreshRuntime
        return
    }
    $phase='backend-restart'
    D ($compose+@('restart','medusa')) | Out-Null
    Wait-Backend
    Write-Output 'A2_LOCAL_RESTART=SUCCESS'
    $phase='checkout-loader-verification'
    $loaderPayload=@{source=$checkSource;preflight=$false;verifyLoader=$true}|ConvertTo-Json -Compress
    $loaderResult=D ($docker+@('exec','-i','-w','/medusa','ecom-modern-medusa','node','-e',$bootstrap)) $loaderPayload
    if (-not $loaderResult.Contains('A2_CHECKOUT_NODE16_LOADER=SUCCESS')) { throw 'Checkout loader verification missing.' }
    if (-not $loaderResult.Contains('A2_CHECKOUT_CART_HOOK_LOADER=SUCCESS')) { throw 'Checkout cart-hook verification missing.' }
    Write-Output 'A2_CHECKOUT_NODE16_LOADER=SUCCESS'
    Write-Output 'A2_CHECKOUT_CART_HOOK_LOADER=SUCCESS'
    Write-Output 'A2_LOCAL_ACTIVATION=SUCCESS'
    Write-Output 'A2_STOREFRONT_STRIPE_TEST=NOT_VALIDATED'
} finally {
    if ($tagged) { D ($docker+@('image','rm','--no-prune',$seed)) | Out-Null }
    $resolved=[IO.Path]::GetFullPath($build)
    if ($resolved -cne (Join-Path $tempRoot "a2-activation-$nonce") -or -not $resolved.StartsWith($tempRoot,[StringComparison]::OrdinalIgnoreCase)) { throw 'Temporary cleanup path mismatch.' }
    if (Test-Path -LiteralPath $resolved) { Remove-Item -LiteralPath $resolved -Recurse -Force }
}
