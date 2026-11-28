param([switch]$DiagnoseOnly,[switch]$SynchronizeSecret)
# Future Checkout events only. Routing remains unchanged.
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
if ($DiagnoseOnly -and $SynchronizeSecret) { throw 'Select diagnostic or synchronization.' }
if (($DiagnoseOnly -or $SynchronizeSecret) -and
    ((Test-Path -LiteralPath Env:A2_EXPRESS_GUEST_CHECKOUT) -or
     (Test-Path -LiteralPath Env:A2_MEDUSA_GUEST_CHECKOUT_ENABLED))) {
    throw 'Ambiguous shell override: local guest checkout authorization'
}
foreach ($name in @('A2_STRIPE_WEBHOOK_SECRET','STRIPE_WEBHOOK_SECRET')) {
    if ([Environment]::GetEnvironmentVariable($name)) { throw "Ambiguous shell override: $name" }
}
function Invoke-A2PrivateProcess([string]$Executable,[string]$Arguments) {
    $settings=New-Object Diagnostics.ProcessStartInfo
    $settings.FileName=$Executable;$settings.Arguments=$Arguments
    $settings.UseShellExecute=$false;$settings.CreateNoWindow=$true
    $settings.RedirectStandardOutput=$true;$settings.RedirectStandardError=$true
    $child=New-Object Diagnostics.Process;$child.StartInfo=$settings
    try {
        if (-not $child.Start()) { throw 'Signing probe could not start.' }
        $stdout=$child.StandardOutput.ReadToEndAsync();$stderr=$child.StandardError.ReadToEndAsync()
        if (-not $child.WaitForExit(30000)) { $child.Kill();$child.WaitForExit();throw 'Signing probe timed out. Raw output withheld.' }
        $result=$stdout.GetAwaiter().GetResult();$null=$stderr.GetAwaiter().GetResult()
        if ($child.ExitCode -ne 0) { throw 'Signing probe failed. Raw output withheld.' }
        return $result.Trim()
    } finally { $child.Dispose() }
}
function Invoke-A2PrivateDocker([string[]]$Arguments) {
    $previous=$ErrorActionPreference
    try { $ErrorActionPreference='Continue';$output=& docker @Arguments 2>&1;$code=$LASTEXITCODE } finally { $ErrorActionPreference=$previous }
    if ($code -ne 0) { throw 'Local signing Docker operation failed. Raw output withheld; do not repeat blindly.' }
    return ($output | ForEach-Object { $_.ToString() }) -join "`n"
}
function Invoke-A2SigningCompose([string[]]$Arguments,[string]$MedusaCheckoutFlag) {
    if (-not $MedusaCheckoutFlag) { return Invoke-A2PrivateDocker $Arguments }
    # The entry guard requires an absent override. Expose the recorded state only to this Compose call.
    try {
        $env:A2_MEDUSA_GUEST_CHECKOUT_ENABLED=$MedusaCheckoutFlag
        Invoke-A2PrivateDocker $Arguments
    } finally {
        Remove-Item -LiteralPath Env:A2_MEDUSA_GUEST_CHECKOUT_ENABLED -ErrorAction Stop
    }
}
function Assert-A2AccountMatch([string]$BackendAccount,[string]$CliAccount) {
    if ($BackendAccount -cnotmatch '^acct_[A-Za-z0-9]+$' -or $BackendAccount -cne $CliAccount) { throw 'STRIPE_ACCOUNT_MISMATCH: no signing configuration changed.' }
}
function Assert-A2NoListener([object[]]$Processes) {
    if (@($Processes | Where-Object { $_.CommandLine -match '\blisten\b' }).Count) {
        throw 'Stop existing Stripe listeners with Ctrl+C before starting A2.'
    }
}
function Format-A2ListenerLine([string]$Line,[string]$ExpectedHash) {
    if ($Line -match 'whsec_[A-Za-z0-9]+') {
        $sha=[Security.Cryptography.SHA256]::Create()
        try { $actual=[BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($Matches[0]))).Replace('-','').ToLowerInvariant() } finally { $sha.Dispose() }
        if ($actual -cne $ExpectedHash) { throw 'STRIPE_SIGNING_SECRET_MISMATCH: listener stopped; backend configuration was not modified.' }
        return 'A2_CHECKOUT_LISTENER=READY SIGNATURE_CONFIG_MATCH=True'
    }
    if ($Line -match '\[([1-5][0-9]{2})\].*\b(evt_[A-Za-z0-9]+)\b') { return "A2_CHECKOUT_DELIVERY http=$($Matches[1]) event=$($Matches[2])" }
}
function Get-A2SigningHash([string]$Secret) {
    if ($Secret -cnotmatch '^whsec_[A-Za-z0-9]+$') { throw 'Invalid signing secret format. Raw output withheld.' }
    $sha=[Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($Secret))).Replace('-','').ToLowerInvariant() } finally { $sha.Dispose() }
}
function Get-A2RecordedGuestMode($Container,[string]$Root,[switch]$AllowBaseOnly) {
    $label=$Container.Config.Labels.PSObject.Properties['com.docker.compose.project.config_files']
    if (-not $label -or -not $label.Value) { throw 'Recorded Compose mode unavailable; use the A2 launcher explicitly before synchronization.' }
    $files=@($label.Value.Split(',') | ForEach-Object { [IO.Path]::GetFullPath($_.Trim()) })
    $base=@((Join-Path $Root 'compose.yaml'),(Join-Path $Root 'compose.a2-local.yaml'))
    $guest=@($base)+@(Join-Path $Root 'compose.guest-local.yaml')
    if (($files -join '|') -ieq ($guest -join '|')) { return $true }
    $baseOnly=$AllowBaseOnly -and $files.Count -eq 1 -and $files[0] -ieq $base[0]
    if (-not $baseOnly -and ($files -join '|') -ine ($base -join '|')) { throw 'Unrecognized Compose configuration; synchronization refused.' }
    foreach ($line in $Container.Config.Env) {
        if ($line -match '^MVDW_GUEST_(INTERNAL_SECRET|LIMIT_PEPPER|FIRST_ACCESS_SECRET|CHECKOUT_ENABLED)=.+$') {
            throw 'Guest settings conflict with recorded Compose mode; use the A2 launcher explicitly.'
        }
    }
    return $false
}
function New-A2SigningCompose([string]$Context,[string]$Root,[string]$Credentials,[string]$SigningFile,[bool]$IncludeSigning,[bool]$Guest) {
    $argsList=@('--context',$Context,'compose','--project-name','ecom-modern-dockerise','--project-directory',$Root)
    $rootEnv=Join-Path $Root '.env'
    if (Test-Path -LiteralPath $rootEnv) { $argsList+=@('--env-file',$rootEnv) }
    $argsList+=@('--env-file',$Credentials)
    if ($IncludeSigning) { $argsList+=@('--env-file',$SigningFile) }
    $argsList+=@('-f',(Join-Path $Root 'compose.yaml'),'-f',(Join-Path $Root 'compose.a2-local.yaml'))
    if ($Guest) { $argsList+=@('--env-file',(Join-Path (Split-Path -Parent $Credentials) 'guest-local.env'),'-f',(Join-Path $Root 'compose.guest-local.yaml')) }
    return $argsList
}
function Assert-A2GuestSigningCompose {
    # Initialize-GuestStep5 supplies the launcher's protected inputs and service identities.
    foreach ($name in @('medusa','server-dev','server-prod','postgres')) {
        $s=$config.services.$name
        foreach ($port in $s.ports) {
            if ($port.host_ip -cne '127.0.0.1') { throw 'Guest loopback isolation required.' }
            if (($port.PSObject.Properties.Name -contains 'published' -and [string]$port.published -ceq '5228') -or
                ($port.PSObject.Properties.Name -contains 'target' -and [string]$port.target -ceq '5173')) {
                throw 'Medusa Admin publication is not allowed.'
            }
        }
        foreach ($key in $guestKeys.Keys) {
            $want=''
            if ($name -eq 'medusa' -or ($name -eq 'server-dev' -and $key -eq 'MVDW_GUEST_INTERNAL_SECRET')) { $want=$guestKeys[$key] }
            $property=$s.environment.PSObject.Properties[$key]
            if ($property -and [string]$property.Value -cne $want) { throw 'Guest secret recipient mismatch.' }
            if ($want -and -not $property) { throw 'Guest secret unavailable.' }
        }
        if ($guestBefore.ContainsKey($name)) {
            foreach ($port in $guestBefore[$name].HostConfig.PortBindings.PSObject.Properties) {
                if ($port.Name -ceq '5173/tcp') { throw 'Medusa Admin publication is not allowed.' }
                foreach ($binding in $port.Value) {
                    if ($binding.HostIp -cne '127.0.0.1') { throw 'Running guest loopback isolation required.' }
                    if ($binding.PSObject.Properties.Name -contains 'HostPort' -and [string]$binding.HostPort -ceq '5228') {
                        throw 'Medusa Admin publication is not allowed.'
                    }
                }
            }
            $prior=Get-GuestEnv $guestBefore[$name]
            foreach ($key in $guestKeys.Keys) {
                $want=''
                if ($name -eq 'medusa' -or ($name -eq 'server-dev' -and $key -eq 'MVDW_GUEST_INTERNAL_SECRET')) { $want=$guestKeys[$key] }
                if ([string]$prior[$key] -cne $want) { throw 'Running guest credentials differ; use the guest launcher before synchronization.' }
            }
        }
    }
    $proof=[string]$service.environment.MVDW_GUEST_CART_SECRET
    $express=Get-GuestEnv $guestBefore['server-dev']
    $medusa=Get-GuestEnv $guestBefore.medusa
    if ($proof.Length -lt 32 -or $proof -in @($guestKeys.Values) -or
        $config.services.'server-dev'.environment.MVDW_GUEST_CART_SECRET -cne $proof -or
        $express['MVDW_GUEST_CART_SECRET'] -cne $proof -or
        $medusa['MVDW_GUEST_CART_SECRET'] -cne $proof -or
        $medusa['MVDW_GUEST_CHECKOUT_ENABLED'] -cne $guestMedusaCheckoutFlag -or
        $service.environment.MVDW_GUEST_CHECKOUT_ENABLED -cne $guestMedusaCheckoutFlag -or
        $service.environment.MVDW_GUEST_ORDER_ORIGIN -cne 'http://127.0.0.1:5000' -or
        $config.services.'server-dev'.environment.MVDW_GUEST_ORDER_ORIGIN -cne 'http://127.0.0.1:5000' -or
        $config.services.'server-dev'.environment.MVDW_GUEST_INTERNAL_URL -cne 'http://medusa:9000' -or
        $config.services.'server-dev'.environment.MVDW_GUEST_TRUSTED_PROXIES -cne '[]' -or
        $express['MVDW_GUEST_ORDER_ORIGIN'] -cne 'http://127.0.0.1:5000' -or
        $express['MVDW_GUEST_INTERNAL_URL'] -cne 'http://medusa:9000' -or
        $express['MVDW_GUEST_TRUSTED_PROXIES'] -cne '[]') { throw 'Guest channel configuration incompatible.' }
}
function Assert-A2SigningOnlyUpdate($Before,$After,[string]$ExpectedHash) {
    if ((Get-A2SigningHash $After.environment.STRIPE_WEBHOOK_SECRET) -cne $ExpectedHash) { throw 'Updated signing secret mismatch.' }
    $copy=$After | ConvertTo-Json -Depth 100 | ConvertFrom-Json
    $copy.environment.STRIPE_WEBHOOK_SECRET=$Before.environment.STRIPE_WEBHOOK_SECRET
    if (($copy | ConvertTo-Json -Depth 100 -Compress) -cne ($Before | ConvertTo-Json -Depth 100 -Compress)) { throw 'Signing-only Compose update refused.' }
}
foreach ($key in @('DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH','STRIPE_API_KEY')) {
    if ([Environment]::GetEnvironmentVariable($key)) { throw "Ambiguous shell override: $key" }
}
$context=(& docker context show)
if ($LASTEXITCODE -ne 0) { throw 'Docker context unavailable.' }
$endpoint=(& docker --context $context context inspect $context --format '{{.Endpoints.docker.Host}}')
if ($LASTEXITCODE -ne 0 -or $endpoint -notin @('npipe:////./pipe/docker_engine','npipe:////./pipe/dockerDesktopLinuxEngine')) { throw 'Local Docker endpoint required.' }
$manifest=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48/manifest.json') -Raw | ConvertFrom-Json
$engine=(& docker --context $context info --format '{{.ID}}')
if ($LASTEXITCODE -ne 0 -or $engine -cne $manifest.engine) { throw 'Engine identity mismatch.' }
$backend=(& docker --context $context inspect --format '{{json .}}' ecom-modern-medusa) | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or -not $backend.State.Running -or $backend.Config.Labels.'com.docker.compose.service' -cne 'medusa' -or
    $backend.Config.Labels.'com.docker.compose.project' -cne 'ecom-modern-dockerise') { throw 'Backend identity mismatch.' }
$probe='const assert=require(''node:assert/strict'');assert.equal(process.env.MVDW_PAY_PROTECTION_ENABLED,''true'');assert.ok(/^(sk|rk)_test_/.test(process.env.STRIPE_API_KEY||''''));assert.ok(/^whsec_/.test(process.env.STRIPE_WEBHOOK_SECRET||''''));console.log(require(''node:crypto'').createHash(''sha256'').update(process.env.STRIPE_WEBHOOK_SECRET).digest(''hex''));'
$expected=(& docker --context $context exec $backend.Id node -e $probe)
if ($LASTEXITCODE -ne 0 -or $expected -cnotmatch '^[a-f0-9]{64}$') { throw 'Backend test signing configuration unavailable.' }
$stripe=(Get-Command stripe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
if ([IO.Path]::GetExtension($stripe) -ine '.exe') { throw 'Stripe CLI executable required.' }
if ($DiagnoseOnly -or $SynchronizeSecret) {
    # print-secret creates no forwarding listener and sends no business event.
    $probeStart=New-Object Diagnostics.ProcessStartInfo
    $probeStart.FileName=$stripe
    $probeStart.Arguments='listen --print-secret'
    $probeStart.UseShellExecute=$false;$probeStart.CreateNoWindow=$true
    $probeStart.RedirectStandardOutput=$true;$probeStart.RedirectStandardError=$true
    $probeProcess=New-Object Diagnostics.Process
    $probeProcess.StartInfo=$probeStart
    try {
        if (-not $probeProcess.Start()) { throw 'CLI signing probe did not start.' }
        $stdout=$probeProcess.StandardOutput.ReadToEndAsync()
        $stderr=$probeProcess.StandardError.ReadToEndAsync()
        if (-not $probeProcess.WaitForExit(30000)) { $probeProcess.Kill();$probeProcess.WaitForExit();throw 'CLI signing probe timed out. Raw output withheld.' }
        $cliText=$stdout.GetAwaiter().GetResult().Trim()
        $null=$stderr.GetAwaiter().GetResult()
        if ($probeProcess.ExitCode -ne 0) { throw 'CLI signing probe failed. Raw output withheld.' }
        $cliHash=Get-A2SigningHash $cliText
    } finally { $probeProcess.Dispose() }
    $repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
    $credentials=Join-Path $env:LOCALAPPDATA 'MVDW/A2-local/postgres.env'
    $folder=Split-Path -Parent $credentials
    $signingFile=Join-Path $folder 'stripe-local.env'
    $allowed=@([Security.Principal.WindowsIdentity]::GetCurrent().User.Value,'S-1-5-18')
    foreach ($entry in @($folder,$credentials,$signingFile)) {
        if (-not (Test-Path -LiteralPath $entry)) { continue }
        if ((Get-Item -LiteralPath $entry).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Credential links forbidden.' }
        foreach ($rule in (Get-Acl -LiteralPath $entry).Access) {
            if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -notin $allowed) { throw 'Credentials are not restricted.' }
        }
    }
    if (-not (Get-Acl -LiteralPath $folder).AreAccessRulesProtected) { throw 'Credential directory inheritance is enabled.' }
    $guestMode=Get-A2RecordedGuestMode $backend $repo
    $expressId=(Invoke-A2PrivateDocker @('--context',$context,'compose','--project-name','ecom-modern-dockerise','--project-directory',$repo,'-f',(Join-Path $repo 'compose.yaml'),'ps','--all','--quiet','server-dev')).Trim()
    if (-not $expressId) { throw 'Express service unavailable; Compose mode cannot be established.' }
    $expressContainer=Invoke-A2PrivateDocker @('--context',$context,'inspect','--format','{{json .}}',$expressId) | ConvertFrom-Json
    if ($expressContainer.Config.Labels.'com.docker.compose.project' -cne 'ecom-modern-dockerise' -or
        $expressContainer.Config.Labels.'com.docker.compose.service' -cne 'server-dev' -or
        (Get-A2RecordedGuestMode $expressContainer $repo -AllowBaseOnly) -ne $guestMode) { throw 'Express/Medusa Compose modes differ; use the A2 launcher explicitly.' }
    $guestMedusaCheckoutFlag=''
    if ($guestMode) {
        . (Join-Path $PSScriptRoot 'guest-local-operations.ps1')
        function D([string[]]$Arguments) { Invoke-A2PrivateDocker $Arguments }
        $docker=@('--context',$context);$old=$backend
        Initialize-GuestStep5
        $guestMedusaCheckoutFlag=(Get-GuestEnv $guestBefore.medusa)['MVDW_GUEST_CHECKOUT_ENABLED']
        if ($guestMedusaCheckoutFlag -notin @('local-a2','disabled')) {
            throw 'Effective Medusa guest checkout authorization is not an explicit supported state.'
        }
    }
    $compose=New-A2SigningCompose $context $repo $credentials $signingFile (Test-Path -LiteralPath $signingFile) $guestMode
    try { $configOutput=Invoke-A2SigningCompose ($compose+@('config','--format','json')) $guestMedusaCheckoutFlag } catch { throw 'Compose signing probe failed. Raw output withheld.' }
    try { $config=($configOutput -join "`n") | ConvertFrom-Json -ErrorAction Stop } catch { throw 'Compose signing probe format failed. Raw output withheld.' }
    $service=$config.services.medusa
    if ($guestMode) { Assert-A2GuestSigningCompose }
    if ($service.environment.MVDW_PAY_PROTECTION_ENABLED -cne 'true' -or
        $service.environment.STRIPE_CHECKOUT_ENVIRONMENT -cne 'test' -or
        $service.environment.STRIPE_API_KEY -cnotmatch '^(sk|rk)_test_') { throw 'Expected local test configuration required.' }
    $composeHash=Get-A2SigningHash $service.environment.STRIPE_WEBHOOK_SECRET
    if ($SynchronizeSecret) {
        Assert-A2NoListener @(Get-CimInstance Win32_Process -Filter "Name='stripe.exe'" -ErrorAction Stop)
        $accountProbe='const Stripe=require(''stripe'');new Stripe(process.env.STRIPE_API_KEY).accounts.retrieve().then(a=>{if(!/^acct_[A-Za-z0-9]+$/.test(a.id))process.exitCode=1;else console.log(a.id)}).catch(()=>{process.exitCode=1});'
        $backendAccount=Invoke-A2PrivateDocker @('--context',$context,'exec','-w','/medusa',$backend.Id,'node','-e',$accountProbe)
        try { $cliAccount=(Invoke-A2PrivateProcess $stripe 'get /v1/account' | ConvertFrom-Json -ErrorAction Stop).id } catch { throw 'CLI account probe failed. Raw output withheld.' }
        Assert-A2AccountMatch $backendAccount $cliAccount
        $url=[Uri]$service.environment.DATABASE_URL
        if ($service.image -cne 'mvdw-a2-medusa:local' -or $url.Host -cne 'postgres' -or $url.AbsolutePath -cne '/medusa' -or
            $url.UserInfo -cnotmatch '^mvdw_capture_app:' -or $backend.Config.Image -cne $service.image) { throw 'Restricted local A2 service required.' }
        $image=Invoke-A2PrivateDocker @('--context',$context,'image','inspect',$service.image,'--format','{{.Id}}')
        if ($image -cne $backend.Image) { throw 'Local image changed; signing synchronization refused.' }
        try { [IO.File]::WriteAllText($signingFile,"A2_STRIPE_WEBHOOK_SECRET=$cliText`n",(New-Object Text.UTF8Encoding($false))) } catch { throw 'Protected signing file write failed.' }
        $compose=New-A2SigningCompose $context $repo $credentials $signingFile $true $guestMode
        $updated=Invoke-A2SigningCompose ($compose+@('config','--format','json')) $guestMedusaCheckoutFlag
        try { $updatedService=($updated | ConvertFrom-Json -ErrorAction Stop).services.medusa } catch { throw 'Updated Compose probe failed. Raw output withheld.' }
        Assert-A2SigningOnlyUpdate $service $updatedService $cliHash
        Invoke-A2SigningCompose ($compose+@('up','-d','--no-deps','--no-build','--pull','never','--force-recreate','medusa')) $guestMedusaCheckoutFlag | Out-Null
        $ready=$false
        $healthProbe=$probe+'fetch(''http://127.0.0.1:9000/health'').then(r=>{if(!r.ok)process.exitCode=1}).catch(()=>{process.exitCode=1});'
        if ($guestMode) {
            $healthProbe='const keys=[''MVDW_GUEST_INTERNAL_SECRET'',''MVDW_GUEST_LIMIT_PEPPER'',''MVDW_GUEST_FIRST_ACCESS_SECRET'',''MVDW_GUEST_CART_SECRET'',''MVDW_GUEST_CHECKOUT_ENABLED''];const before=keys.map(k=>process.env[k]);require(''@medusajs/framework/utils'').loadEnv(process.env.NODE_ENV||''development'',process.cwd());require(''node:assert/strict'').ok(keys.every((k,i)=>before[i]&&process.env[k]===before[i]));'+$healthProbe
        }
        for ($attempt=0;$attempt -lt 30;$attempt++) {
            try { $loaded=Invoke-A2PrivateDocker @('--context',$context,'exec','-w','/medusa','ecom-modern-medusa','node','-e',$healthProbe);if ($loaded -ceq $cliHash) { $ready=$true;break } } catch { }
            Start-Sleep -Seconds 2
        }
        if (-not $ready) { throw 'Signing reload not validated. Do not repeat blindly.' }
        Write-Output 'A2_SIGNING_SECRET_SYNC=SUCCESS ACCOUNT_MATCH=True BACKEND_HEALTH=SUCCESS'
        $cliText=$null;$updated=$null;$config=$null;$configOutput=$null
        return
    }
    Write-Output "A2_SIGNING_DIAG CLI_MATCHES_BACKEND=$($cliHash -ceq $expected) COMPOSE_MATCHES_BACKEND=$($composeHash -ceq $expected) CLI_MATCHES_COMPOSE=$($cliHash -ceq $composeHash)"
    $config=$null;$configOutput=$null;$cliText=$null
    return
}
Assert-A2NoListener @(Get-CimInstance Win32_Process -Filter "Name='stripe.exe'" -ErrorAction Stop)
$start=New-Object Diagnostics.ProcessStartInfo
$start.FileName=$stripe
$start.Arguments='listen --events checkout.session.completed,checkout.session.async_payment_succeeded --forward-to http://127.0.0.1:9000/hooks/stripe-checkout'
$start.UseShellExecute=$false;$start.CreateNoWindow=$true
$start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true
$process=New-Object Diagnostics.Process
$process.StartInfo=$start
$started=$false
try {
    if (-not $process.Start()) { throw 'Stripe listener did not start.' }
    $started=$true
    $streams=@($process.StandardOutput,$process.StandardError)
    $reads=@($streams[0].ReadLineAsync(),$streams[1].ReadLineAsync())
    while ($null -ne $reads[0] -or $null -ne $reads[1]) {
        for ($i=0;$i -lt 2;$i++) {
            if ($null -ne $reads[$i] -and $reads[$i].IsCompleted) {
                $line=$reads[$i].GetAwaiter().GetResult()
                if ($null -eq $line) { $reads[$i]=$null;continue }
                $safe=Format-A2ListenerLine $line $expected
                if ($safe) { Write-Output $safe }
                $reads[$i]=$streams[$i].ReadLineAsync()
            }
        }
        Start-Sleep -Milliseconds 100
    }
    $process.WaitForExit()
    if ($process.ExitCode -ne 0) { throw "Stripe listener exited with code $($process.ExitCode). Raw output withheld." }
} finally {
    if ($started -and -not $process.HasExited) { $process.Kill();$process.WaitForExit() }
    $process.Dispose()
}
