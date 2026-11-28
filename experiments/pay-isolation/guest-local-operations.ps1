# Shared local guest operations. No standalone side effects.
function Read-GuestContainer([string]$Id) {
    return (D ($docker+@('inspect','--format','{{json .}}',$Id)) | ConvertFrom-Json)
}
function Get-GuestEnv($Container) {
    $result=@{}
    foreach ($line in $Container.Config.Env) {
        $separator=$line.IndexOf('=')
        if ($separator -lt 0) { throw 'Invalid container environment entry.' }
        $result[$line.Substring(0,$separator)]=$line.Substring($separator+1)
    }
    return $result
}
function Initialize-GuestStep5 {
    $script:phase='guest-configuration-inputs'
    if ($context -cne 'desktop-linux') { throw 'Approved desktop-linux context required.' }
    $script:guestFile=Join-Path $folder 'guest-local.env'
    # Validate inputs at the new injection boundary; never generate or rotate.
    $script:guestKeys=@{}
    foreach ($entry in @($folder,$guestFile)) {
        $item=Get-Item -LiteralPath $entry -Force
        while ($null -ne $item) {
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Guest credential links forbidden.' }
            if ($item -is [IO.DirectoryInfo]) { $item=$item.Parent } else { $item=$item.Directory }
        }
        foreach ($rule in (Get-Acl -LiteralPath $entry).Access) {
            if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -notin $allowed) { throw 'Guest credentials are not private.' }
        }
    }
    $lines=[IO.File]::ReadAllLines($guestFile)
    $names=@('MVDW_GUEST_INTERNAL_SECRET','MVDW_GUEST_LIMIT_PEPPER','MVDW_GUEST_FIRST_ACCESS_SECRET')
    if ($lines.Count -ne 3) { throw 'Unexpected guest credential file; retained unchanged.' }
    for ($i=0;$i -lt 3;$i++) {
        if ($lines[$i] -cnotmatch ('^'+$names[$i]+'=([a-f0-9]{64})$')) { throw 'Unexpected guest credential format.' }
        $script:guestKeys[$names[$i]]=$Matches[1]
        if ([Environment]::GetEnvironmentVariable($names[$i])) { throw 'Ambiguous guest shell override.' }
    }
    if (@($script:guestKeys.Values | Select-Object -Unique).Count -ne 3) { throw 'Independent guest keys required.' }
    $script:guestBefore=@{medusa=$old}
    foreach ($name in @('postgres','server-dev','server-prod')) {
        $id=(D ($docker+@('compose','--project-name','ecom-modern-dockerise','--project-directory',$repo,'-f',(Join-Path $repo 'compose.yaml'),'ps','--all','--quiet',$name))).Trim()
        if ($id) { $script:guestBefore[$name]=Read-GuestContainer $id }
        elseif ($name -ne 'server-prod') { throw 'Required local service absent.' }
    }
    foreach ($name in $script:guestBefore.Keys) {
        $c=$script:guestBefore[$name]
        if ($c.Config.Labels.'com.docker.compose.project' -cne 'ecom-modern-dockerise' -or $c.Config.Labels.'com.docker.compose.service' -cne $name) { throw 'Local service identity mismatch.' }
        if ($name -ne 'server-prod' -and -not $c.State.Running) { throw 'Required local service is stopped.' }
    }
    $pg=$script:guestBefore.postgres
    if ($pg.Image -cne $manifest.imageId -or $pg.State.Health.Status -cne 'healthy') { throw 'PostgreSQL image or health changed.' }
    $script:guestVolume=@($pg.Mounts | Where-Object Destination -eq '/var/lib/postgresql/data')
    if ($script:guestVolume.Count -ne 1 -or $script:guestVolume[0].Type -cne 'volume') { throw 'Expected PostgreSQL persistent volume required.' }
}
function Test-GuestCompose([switch]$ExpressOnly) {
    $script:phase='guest-resolved-configuration'
    $expected=@{
        'server-dev'=@('127.0.0.1:5000:5000');'server-prod'=@('127.0.0.1:5001:5000')
        postgres=@('127.0.0.1:5432:5432');medusa=@('127.0.0.1:9000:9000')
    }
    $script:guestExpectedPorts=$expected
    foreach ($name in @($expected.Keys)) {
        $s=$resolvedConfig.services.$name
        $ports=@($s.ports | ForEach-Object { "$($_.host_ip):$($_.published):$($_.target)" } | Sort-Object)
        if (($ports -join ',') -cne (($expected[$name] | Sort-Object) -join ',')) { throw 'Local publication configuration refused.' }
        foreach ($key in $guestKeys.Keys) {
            $want=''
            if ($name -eq 'medusa' -or ($name -eq 'server-dev' -and $key -eq 'MVDW_GUEST_INTERNAL_SECRET')) { $want=$guestKeys[$key] }
            $actual=''
            if ($s.environment.PSObject.Properties.Name -contains $key) { $actual=[string]$s.environment.$key }
            if ($actual -cne $want) { throw 'Guest secret recipient mismatch.' }
        }
        if ($guestBefore.ContainsKey($name) -and (-not $ExpressOnly -or $name -eq 'server-dev')) {
            $prior=Get-GuestEnv $guestBefore[$name]
            foreach ($key in $prior.Keys) {
                if ($key -notin @($guestKeys.Keys) -and $key -match 'SECRET|KEY|PASSWORD|DATABASE_URL|MVDW_PAY_|STRIPE_CHECKOUT_') {
                    if ([string]$s.environment.$key -cne $prior[$key]) { throw 'An existing protected setting would change.' }
                }
            }
        }
    }
    $proof=[string]$service.environment.MVDW_GUEST_CART_SECRET
    if ($proof.Length -lt 32 -or $proof -in @($guestKeys.Values)) { throw 'Independent existing cart proof required.' }
    if ($resolvedConfig.services.'server-dev'.environment.MVDW_GUEST_CART_SECRET -cne $proof -or
        $resolvedConfig.services.'server-dev'.environment.MVDW_GUEST_INTERNAL_URL -cne 'http://medusa:9000' -or
        $resolvedConfig.services.'server-dev'.environment.MVDW_GUEST_TRUSTED_PROXIES -cne '[]') { throw 'Guest channel configuration refused.' }
    $volume=@($resolvedConfig.services.postgres.volumes | Where-Object target -eq '/var/lib/postgresql/data')
    if ($volume.Count -ne 1 -or $volume[0].type -cne 'volume' -or
        $resolvedConfig.volumes.($volume[0].source).name -cne $guestVolume[0].Name) { throw 'PostgreSQL volume would change.' }
    # Confirm all existing images needed for recreation are present before stopping anything.
    foreach ($name in @('postgres','server-dev','server-prod')) {
        if ($ExpressOnly -and $name -ne 'server-dev') { continue }
        if ($guestBefore.ContainsKey($name)) {
            $image=''
            if ($resolvedConfig.services.$name.PSObject.Properties.Name -contains 'image') { $image=$resolvedConfig.services.$name.image }
            if (-not $image) { $image='ecom-modern-dockerise-'+$name }
            $imageId=(D ($docker+@('image','inspect',$image,'--format','{{.Id}}'))).Trim()
            if ($imageId -cne $guestBefore[$name].Image) { throw 'Recreation would replace an existing dependency image.' }
        }
    }
    Write-Output 'GUEST_STEP_5_4_CONFIGURATION=SUCCESS'
}
function Assert-GuestExpressCheckout($Environment,[string]$ExpectedFlag) {
    if ($Environment['NODE_ENV'] -cne 'development' -or
        $Environment['MVDW_GUEST_CHECKOUT_ENABLED'] -cne $ExpectedFlag -or
        $Environment['MVDW_GUEST_ORDER_ORIGIN'] -cne 'http://127.0.0.1:5000') {
        throw 'Express guest checkout configuration differs from the requested authorization.'
    }
}
function Assert-GuestMedusaCheckout($Environment,[string]$ExpectedFlag) {
    if ($Environment['NODE_ENV'] -cne 'development' -or
        $Environment['MVDW_GUEST_CHECKOUT_ENABLED'] -cne $ExpectedFlag -or
        $Environment['MVDW_GUEST_ORDER_ORIGIN'] -cne 'http://127.0.0.1:5000') {
        throw 'Medusa guest checkout configuration differs from the requested authorization.'
    }
}
function Assert-GuestCheckoutCompose {
    $express=@{}
    foreach ($property in $resolvedConfig.services.'server-dev'.environment.PSObject.Properties) {
        $express[$property.Name]=[string]$property.Value
    }
    Assert-GuestExpressCheckout $express $guestCheckoutFlag
    $medusa=@{}
    foreach ($property in $resolvedConfig.services.medusa.environment.PSObject.Properties) {
        $medusa[$property.Name]=[string]$property.Value
    }
    Assert-GuestMedusaCheckout $medusa $guestMedusaCheckoutFlag
    foreach ($port in $resolvedConfig.services.'server-dev'.ports) {
        if ($port.protocol -cne 'tcp') { throw 'Unexpected Express port protocol.' }
    }
    if ([string]$resolvedConfig.services.'server-prod'.environment.MVDW_GUEST_CHECKOUT_ENABLED -cne '') {
        throw 'Production guest checkout authorization refused.'
    }
}
function Get-GuestContainerPorts($Container) {
    foreach ($port in $Container.HostConfig.PortBindings.PSObject.Properties) {
        if ($port.Name -cnotmatch '^([0-9]+)/tcp$') { throw 'Unexpected local port protocol.' }
        $target=$Matches[1]
        foreach ($binding in $port.Value) { "$($binding.HostIp):$($binding.HostPort):$target" }
    }
}
function Assert-GuestRecordedFiles($Container,[switch]$AllowStdinTransition) {
    $label=$Container.Config.Labels.PSObject.Properties['com.docker.compose.project.config_files']
    if (-not $label -or -not $label.Value) { throw 'Recorded local guest Compose files unavailable.' }
    $files=@($label.Value.Split(',') | ForEach-Object {
        if ($_.Trim() -ceq '-') { '-' } else { [IO.Path]::GetFullPath($_.Trim()) }
    })
    if (($files -join '|') -ieq ($composeFiles -join '|')) { return }
    if ($AllowStdinTransition -and ($files -join '|') -ieq (($composeFiles+@('-')) -join '|')) { return }
    throw 'Recorded local guest Compose files refused.'
}
function Write-GuestCheckoutState($Environment) {
    $state=if ($Environment['MVDW_GUEST_CHECKOUT_ENABLED'] -ceq 'local-a2') { 'ENABLED' } else { 'DISABLED' }
    Write-Output "GUEST_CHECKOUT=$state"
}
function Get-GuestCheckoutState($Environment) {
    if ($Environment['MVDW_GUEST_CHECKOUT_ENABLED'] -ceq 'local-a2') { return 'ENABLED' }
    if ($Environment['MVDW_GUEST_CHECKOUT_ENABLED'] -ceq 'disabled') { return 'DISABLED' }
    return 'INVALID'
}
function Get-GuestCheckoutRuntimeState {
    $states=@{express='UNKNOWN';medusa='UNKNOWN'}
    foreach ($entry in @(@{key='express';service='server-dev'},@{key='medusa';service='medusa'})) {
        try {
            $id=(D ($compose+@('ps','--all','--quiet',$entry.service))).Trim()
            if (-not $id) { continue }
            $container=Read-GuestContainer $id
            $states[$entry.key]=Get-GuestCheckoutState (Get-GuestEnv $container)
        } catch { }
    }
    return $states
}
function Write-GuestCheckoutFailureState([string]$FailedPhase) {
    $states=Get-GuestCheckoutRuntimeState
    throw "Guest checkout transition failed at $FailedPhase. Actual state: EXPRESS=$($states.express) MEDUSA=$($states.medusa). No automatic rollback was run."
}
function Wait-GuestCheckoutHealth([string]$Service) {
    $url=if ($Service -eq 'medusa') { 'http://127.0.0.1:9000/health' } else { 'http://127.0.0.1:5000/' }
    $script:phase="guest-$Service-health"
    for ($attempt=0;$attempt -lt 20;$attempt++) {
        try {
            $response=Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 3 -ErrorAction Stop
            if ($response.StatusCode -eq 200) { return }
        } catch { }
        Start-Sleep -Seconds 2
    }
    throw "$Service health not validated."
}
function Set-GuestCheckoutService([string]$Service,[string]$ExpectedFlag) {
    $composeService=if ($Service -eq 'express') { 'server-dev' } else { 'medusa' }
    $before=$guestBefore[$composeService]
    $script:phase="guest-$Service-recreation"
    D ($compose+@('up','-d','--no-deps','--no-build','--pull','never','--force-recreate',$composeService)) | Out-Null
    $id=(D ($compose+@('ps','--all','--quiet',$composeService))).Trim()
    if (-not $id) { throw "$Service container unavailable after recreation." }
    $after=Read-GuestContainer $id
    Assert-GuestRecordedFiles $after
    if ($after.Id -ceq $before.Id -or -not $after.State.Running -or $after.Image -cne $before.Image -or
        $after.Config.Labels.'com.docker.compose.project' -cne 'ecom-modern-dockerise' -or
        $after.Config.Labels.'com.docker.compose.service' -cne $composeService -or
        (@(Get-GuestContainerPorts $after | Sort-Object) -join ',') -cne (($guestExpectedPorts[$composeService] | Sort-Object) -join ',')) {
        throw "$Service recreation not validated."
    }
    $afterEnv=Get-GuestEnv $after
    if ($Service -eq 'express') { Assert-GuestExpressCheckout $afterEnv $ExpectedFlag }
    else { Assert-GuestMedusaCheckout $afterEnv $ExpectedFlag }
    foreach ($property in $resolvedConfig.services.$composeService.environment.PSObject.Properties) {
        if ([string]$afterEnv[$property.Name] -cne [string]$property.Value) {
            throw "Actual $Service environment differs from resolved configuration."
        }
    }
}
function Invoke-GuestExpressCheckout {
    $script:phase='guest-checkout-preflight'
    try {
        $before=$guestBefore['server-dev']
        Assert-GuestRecordedFiles $guestBefore.medusa
        # Only the explicit Express recreation can replace the documented stdin overlay.
        Assert-GuestRecordedFiles $before -AllowStdinTransition
        $backendEnv=Get-GuestEnv $guestBefore.medusa
        $medusaState=Get-GuestCheckoutState $backendEnv
        if ($medusaState -eq 'INVALID') { throw 'Existing Medusa guest authorization is not explicit.' }
        Assert-GuestMedusaCheckout $backendEnv $(if ($medusaState -eq 'ENABLED') { 'local-a2' } else { 'disabled' })
        if ($backendEnv['MVDW_GUEST_ORDER_ORIGIN'] -cne 'http://127.0.0.1:5000' -or
            $backendEnv['MVDW_PAY_PROTECTION_ENABLED'] -cne 'true' -or
            $backendEnv['STRIPE_CHECKOUT_ENVIRONMENT'] -cne 'test' -or
            $backendEnv['STRIPE_API_KEY'] -cnotmatch '^(sk|rk)_test_' -or
            $backendEnv['DATABASE_URL'] -cne $appUrl -or
            $guestBefore.medusa.Config.Image -cne 'mvdw-a2-medusa:local') {
            throw 'Existing protected local test backend required.'
        }
        $resolvedConfig=D ($compose+@('config','--format','json')) | ConvertFrom-Json
        $service=$resolvedConfig.services.medusa
        Test-GuestCompose -ExpressOnly | Out-Null
        Assert-GuestCheckoutCompose
        foreach ($name in $guestBefore.Keys) {
            $actual=@(Get-GuestContainerPorts $guestBefore[$name] | Sort-Object)
            if (($actual -join ',') -cne (($guestExpectedPorts[$name] | Sort-Object) -join ',')) {
                throw 'Existing local publication mismatch.'
            }
        }
        $beforeEnv=Get-GuestEnv $before
        $expressState=Get-GuestCheckoutState $beforeEnv
        if ($expressState -eq 'INVALID') { throw 'Existing Express guest authorization is not explicit.' }
        Assert-GuestExpressCheckout $beforeEnv $(if ($expressState -eq 'ENABLED') { 'local-a2' } else { 'disabled' })
        $expressConfig=$resolvedConfig.services.'server-dev'
        foreach ($property in $expressConfig.environment.PSObject.Properties) {
            if ($property.Name -in @('NODE_ENV','MVDW_GUEST_CHECKOUT_ENABLED')) { continue }
            if ([string]$beforeEnv[$property.Name] -cne [string]$property.Value) {
                throw 'Express settings outside guest checkout authorization would change.'
            }
        }
        if ($guestCheckoutFlag -ceq 'local-a2') {
            if ($medusaState -ne 'ENABLED') { Set-GuestCheckoutService medusa $guestMedusaCheckoutFlag }
            Wait-GuestCheckoutHealth medusa
            if ($expressState -ne 'ENABLED') { Set-GuestCheckoutService express $guestCheckoutFlag }
            Wait-GuestCheckoutHealth express
        } else {
            if ($expressState -ne 'DISABLED') { Set-GuestCheckoutService express $guestCheckoutFlag }
            Wait-GuestCheckoutHealth express
            if ($medusaState -ne 'DISABLED') { Set-GuestCheckoutService medusa $guestMedusaCheckoutFlag }
            Wait-GuestCheckoutHealth medusa
        }
        $states=Get-GuestCheckoutRuntimeState
        $expectedState=if ($guestCheckoutFlag -ceq 'local-a2') { 'ENABLED' } else { 'DISABLED' }
        if ($states.express -cne $expectedState -or $states.medusa -cne $expectedState) {
            throw "Effective checkout state differs from requested $expectedState."
        }
        Write-Output "GUEST_CHECKOUT=$expectedState EXPRESS=$($states.express) MEDUSA=$($states.medusa)"
    } catch {
        $failedPhase=$script:phase
        Write-GuestCheckoutFailureState $failedPhase
    }
}
function Invoke-GuestStep5 {
    Assert-GuestCheckoutCompose
    $script:phase='guest-local-recreation'
    # Recreate stopped prod too: docker start must not revive an old public binding.
    if ($guestBefore.ContainsKey('server-prod')) {
        D ($compose+@('create','--no-deps','--no-build','--pull','never','--force-recreate','server-prod')) | Out-Null
    }
    D ($compose+@('up','-d','--no-build','--pull','never','--force-recreate','postgres','medusa','server-dev')) | Out-Null
    if ($guestBefore.ContainsKey('server-prod') -and $guestBefore['server-prod'].State.Running) {
        D ($compose+@('start','server-prod')) | Out-Null
    }
    $script:phase='guest-loaded-configuration'
    $script:guestAfter=@{}
    foreach ($name in $guestBefore.Keys) {
        $id=(D ($compose+@('ps','--all','--quiet',$name))).Trim()
        $c=Read-GuestContainer $id
        $script:guestAfter[$name]=$c
        if ($c.Id -ceq $guestBefore[$name].Id) { throw 'Old container configuration still active.' }
        if ($c.State.Running -ne ($name -ne 'server-prod' -or $guestBefore[$name].State.Running)) { throw 'Unexpected service running state.' }
        $ports=@($c.HostConfig.PortBindings.PSObject.Properties | ForEach-Object {
            $target=$_.Name.Split('/')[0]
            foreach ($binding in $_.Value) { "$($binding.HostIp):$($binding.HostPort):$target" }
        } | Sort-Object)
        if (($ports -join ',') -cne (($guestExpectedPorts[$name] | Sort-Object) -join ',')) { throw 'Actual local publication mismatch.' }
        $envMap=Get-GuestEnv $c
        if ($name -eq 'server-dev') { Assert-GuestExpressCheckout $envMap $guestCheckoutFlag }
        foreach ($property in $resolvedConfig.services.$name.environment.PSObject.Properties) {
            if ([string]$envMap[$property.Name] -cne [string]$property.Value) { throw 'Actual service environment differs from resolved configuration.' }
        }
    }
    $mount=@($guestAfter.postgres.Mounts | Where-Object Destination -eq '/var/lib/postgresql/data')
    if ($mount.Count -ne 1 -or $mount[0].Name -cne $guestVolume[0].Name) { throw 'Persistent volume identity mismatch.' }
    Write-Output 'GUEST_RECREATION_AND_LOOPBACK_PUBLICATIONS=SUCCESS'
    Write-Output 'GUEST_SECRETS_TARGETED_NO_PROD_INJECTION=SUCCESS'
    $script:phase='guest-service-health'
    # Readiness polls only health; do not retry the signed probes or business operations.
    for ($attempt=0;$attempt -lt 40;$attempt++) {
        $ready=$false
        try {
            $pg=Read-GuestContainer $guestAfter.postgres.Id
            $m=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:9000/health' -TimeoutSec 3
            $s=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5000/' -TimeoutSec 3
            $ready=($pg.State.Health.Status -ceq 'healthy' -and $m.StatusCode -eq 200 -and $s.StatusCode -eq 200)
        } catch { }
        if ($ready) { break }
        Start-Sleep -Seconds 3
    }
    if (-not $ready) { throw 'Services not healthy; no automatic retry or rollback.' }
    if ($guestBefore.ContainsKey('server-prod') -and $guestBefore['server-prod'].State.Running) {
        $p=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5001/' -TimeoutSec 5
        if ($p.StatusCode -ne 200) { throw 'Production service health not validated.' }
    }
    Write-Output 'GUEST_SERVICES_HEALTH=SUCCESS'
    $script:phase='guest-targeted-runtime-probes'
    $source=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'guest-local-check.cjs'))
    $hashes=@{}
    foreach ($file in $sources) {
        $relative=$file.Substring((Join-Path $repo 'medusa/apps/backend').Length).TrimStart([char]92,[char]47).Replace([char]92,[char]47)
        $hashes[$relative]=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
    }
    $payload=@{source=$source;mode='backend';hashes=$hashes}|ConvertTo-Json -Depth 6 -Compress
    $result=D ($docker+@('exec','-i','-w','/medusa',$guestAfter.medusa.Id,'node','-e',$bootstrap)) $payload
    if (-not $result.Contains('GUEST_LOADED_BACKEND_AND_ROLE=SUCCESS')) { throw 'Backend runtime marker absent.' }
    Write-Output $result
    $expressBootstrap='const fs=require(''node:fs''),Module=require(''node:module'');const p=JSON.parse(fs.readFileSync(0,''utf8''));const m=new Module(''/usr/src/app/guest-step5-check.cjs'');m.paths=Module._nodeModulePaths(''/usr/src/app'');m._compile(p.source,''/usr/src/app/guest-step5-check.cjs'');m.exports.check(p).catch(()=>{process.exitCode=1});'
    $payload=@{source=$source;mode='express'}|ConvertTo-Json -Compress
    $result=D ($docker+@('exec','-i','-w','/usr/src/app',$guestAfter['server-dev'].Id,'node','-e',$expressBootstrap)) $payload
    if (-not $result.Contains('GUEST_SIGNED_HTTP_BYTES_REPLAY_AND_BFF=SUCCESS')) { throw 'Signed HTTP runtime marker absent.' }
    Write-Output $result
    Write-Output 'GUEST_STEP_5=SUCCESS'
    Write-GuestCheckoutState (Get-GuestEnv $guestAfter['server-dev'])
    Write-Output 'RESTORE_REHEARSAL=NOT_VALIDATED'
}
