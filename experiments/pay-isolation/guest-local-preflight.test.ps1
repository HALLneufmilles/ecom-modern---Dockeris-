$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
# Extract only the pure configuration guard; never load credentials or use Docker.
$tokens=$null; $errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'guest-local-operations.ps1'),[ref]$tokens,[ref]$errors)
if ($errors.Count) { throw 'Guest operations syntax failed.' }
foreach ($name in @('Read-GuestContainer','Get-GuestEnv','Test-GuestCompose','Assert-GuestExpressCheckout','Assert-GuestCheckoutCompose',
    'Get-GuestContainerPorts','Assert-GuestRecordedFiles','Invoke-GuestExpressCheckout','Write-GuestCheckoutState')) {
    $found=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name},$true))
    if ($found.Count -ne 1) { throw 'Expected guard function missing.' }
    . ([scriptblock]::Create($found[0].Extent.Text))
}
$guestKeys=@{MVDW_GUEST_INTERNAL_SECRET=('a'*64);MVDW_GUEST_LIMIT_PEPPER=('b'*64);MVDW_GUEST_FIRST_ACCESS_SECRET=('c'*64)}
$guestBefore=@{medusa=[pscustomobject]@{Config=[pscustomobject]@{Env=@('STRIPE_API_KEY=sk_test_fiction=value',('MVDW_GUEST_CART_SECRET='+('d'*64)))}}}
$guestVolume=@([pscustomobject]@{Name='fiction-pg-volume'})
function D { throw 'Docker must never be called by these configuration fixtures.' }
function Fixture {
    $config=[ordered]@{services=[ordered]@{};volumes=@{data=@{name='fiction-pg-volume'}}}
    foreach ($name in @('server-dev','server-prod','postgres','medusa')) {
        $ports=switch ($name) { 'server-dev' {@(5000,5000)} 'server-prod' {@(5001,5000)} 'postgres' {@(5432,5432)} 'medusa' {@(9000,9000)} }
        $envMap=[ordered]@{}
        foreach ($key in $guestKeys.Keys) {
            $envMap[$key]=''
            if ($name -eq 'medusa' -or ($name -eq 'server-dev' -and $key -eq 'MVDW_GUEST_INTERNAL_SECRET')) { $envMap[$key]=$guestKeys[$key] }
        }
        $envMap.MVDW_GUEST_CART_SECRET='d'*64
        $envMap.MVDW_GUEST_INTERNAL_URL='http://medusa:9000'
        $envMap.MVDW_GUEST_TRUSTED_PROXIES='[]'
        $envMap.STRIPE_API_KEY='sk_test_fiction=value'
        $config.services[$name]=@{environment=$envMap;ports=@(@{host_ip='127.0.0.1';published=[string]$ports[0];target=$ports[1]})}
    }
    $config.services.medusa.ports+=@{host_ip='127.0.0.1';published='5228';target=5173}
    $config.services.postgres.volumes=@(@{type='volume';source='data';target='/var/lib/postgresql/data'})
    return ($config | ConvertTo-Json -Depth 10 | ConvertFrom-Json)
}
$accepted=0
foreach ($adminPublished in @($false,$true)) {
    $resolvedConfig=Fixture; $service=$resolvedConfig.services.medusa
    if (-not $adminPublished) { $service.ports=@($service.ports | Where-Object published -ne '5228') }
    Test-GuestCompose | Out-Null
    $ports=@($service.ports | ForEach-Object { "$($_.host_ip):$($_.published):$($_.target)" } | Sort-Object)
    if (($guestExpectedPorts.medusa | Sort-Object) -join ',' -cne ($ports -join ',')) { throw 'Runtime port expectations differ from accepted configuration.' }
    $accepted++
}
$rejected=0
foreach ($fault in @('prod-secret','public-port','extra-publication','volume-change','stripe-change','shared-proof',
    'admin-ipv4','admin-ipv6','admin-no-host','admin-lan','admin-wrong-target','admin-wrong-published','admin-duplicate','admin-extra-public',
    'api-missing','api-ipv4','api-ipv6','api-no-host','api-only-admin')) {
    $resolvedConfig=Fixture; $service=$resolvedConfig.services.medusa
    switch ($fault) {
        'prod-secret' { $resolvedConfig.services.'server-prod'.environment.MVDW_GUEST_INTERNAL_SECRET=$guestKeys.MVDW_GUEST_INTERNAL_SECRET }
        'public-port' { $resolvedConfig.services.postgres.ports[0].host_ip='0.0.0.0' }
        'extra-publication' { $resolvedConfig.services.medusa.ports+=@{host_ip='0.0.0.0';published='9001';target=9000} }
        'volume-change' { $resolvedConfig.volumes.data.name='different-volume' }
        'stripe-change' { $service.environment.STRIPE_API_KEY='sk_test_changed' }
        'shared-proof' { $service.environment.MVDW_GUEST_CART_SECRET=$guestKeys.MVDW_GUEST_FIRST_ACCESS_SECRET }
        'admin-ipv4' { $service.ports[1].host_ip='0.0.0.0' }
        'admin-ipv6' { $service.ports[1].host_ip='::' }
        'admin-no-host' { $service.ports[1].PSObject.Properties.Remove('host_ip') }
        'admin-lan' { $service.ports[1].host_ip='192.0.2.1' }
        'admin-wrong-target' { $service.ports[1].target=5174 }
        'admin-wrong-published' { $service.ports[1].published='5229' }
        'admin-duplicate' { $service.ports+=@{host_ip='127.0.0.1';published='5228';target=5173} }
        'admin-extra-public' { $service.ports+=@{host_ip='::';published='5228';target=5173} }
        'api-missing' { $service.ports=@() }
        'api-ipv4' { $service.ports[0].host_ip='0.0.0.0' }
        'api-ipv6' { $service.ports[0].host_ip='::' }
        'api-no-host' { $service.ports[0].PSObject.Properties.Remove('host_ip') }
        'api-only-admin' { $service.ports=@($service.ports[1]) }
    }
    $failed=$false
    try { Test-GuestCompose | Out-Null } catch { $failed=$true }
    if (-not $failed) { throw 'Unsafe configuration accepted.' }
    $rejected++
}
if ($accepted -ne 2 -or $rejected -ne 19) { throw 'Guard cases incomplete.' }
Write-Output "GUEST_STEP5_CONFIGURATION_GUARDS=SUCCESS ACCEPTED=$accepted REJECTED=$rejected"

& {
    $composeFiles=@('compose.yaml','compose.a2-local.yaml','compose.guest-local.yaml') |
        ForEach-Object { Join-Path $PSScriptRoot $_ }
    $compose=@('fiction-compose')
    $appUrl='postgresql://fiction@postgres:5432/medusa'
    function Make-Container($name,$envMap,$ports,$id,$files) {
        $bindings=[ordered]@{}
        foreach ($port in $ports) {
            $bindings[([string]$port.target)+'/tcp']=@([pscustomobject]@{HostIp=$port.host_ip;HostPort=$port.published})
        }
        $image='fiction-image'
        if ($name -eq 'medusa') { $image='mvdw-a2-medusa:local' }
        [pscustomobject]@{
            Id=$id; Image=$image; State=[pscustomobject]@{Running=$true}
            HostConfig=[pscustomobject]@{PortBindings=[pscustomobject]$bindings}
            Config=[pscustomobject]@{
                Image=$image
                Env=@($envMap.GetEnumerator() | ForEach-Object { $_.Key+'='+$_.Value })
                Labels=[pscustomobject]@{
                    'com.docker.compose.project'='ecom-modern-dockerise'
                    'com.docker.compose.service'=$name
                    'com.docker.compose.project.config_files'=($files -join ',')
                }
            }
        }
    }
    function D([string[]]$Arguments) {
        $command=$Arguments -join ' '
        switch -CaseSensitive ($command) {
            'fiction-compose config --format json' { return ($fixture | ConvertTo-Json -Depth 20) }
            '--context fiction image inspect ecom-modern-dockerise-server-dev --format {{.Id}}' { return 'fiction-image' }
            'fiction-compose up -d --no-deps --no-build --pull never --force-recreate server-dev' {
                $calls.Add($command)
                return
            }
            'fiction-compose ps --all --quiet server-dev' { return 'new' }
            '--context fiction inspect --format {{json .}} new' { return ($newContainer | ConvertTo-Json -Depth 20) }
            default { throw "Unexpected mocked operation: $command" }
        }
    }
    function Invoke-WebRequest { [pscustomobject]@{StatusCode=200} }
    $docker=@('--context','fiction')
    foreach ($scenario in @('enable','disable','wrong-origin','wrong-node-env','wrong-flag','unknown-overlay','wrong-runtime-flag')) {
        $calls=New-Object 'System.Collections.Generic.List[string]'
        $guestCheckoutFlag=if ($scenario -eq 'disable') { 'disabled' } else { 'local-a2' }
        $fixture=Fixture
        $fixture.services.medusa.ports=@($fixture.services.medusa.ports | Where-Object published -ne '5228')
        $guestBefore=@{}
        foreach ($name in @('server-dev','server-prod','postgres','medusa')) {
            $entry=$fixture.services.$name
            $envMap=@{}
            foreach ($p in $entry.environment.PSObject.Properties) { $envMap[$p.Name]=$p.Value }
            $envMap.NODE_ENV='development'
            $envMap.MVDW_GUEST_ORDER_ORIGIN='http://127.0.0.1:5000'
            $envMap.MVDW_GUEST_CHECKOUT_ENABLED=''
            foreach ($port in $entry.ports) { $port | Add-Member NoteProperty protocol 'tcp' }
            $files=$composeFiles
            if ($name -eq 'server-dev') {
                $envMap.MVDW_GUEST_CHECKOUT_ENABLED=$guestCheckoutFlag
                $files=$composeFiles+@('-')
                if ($scenario -eq 'unknown-overlay') { $files=$composeFiles+@('other.yaml') }
            }
            if ($name -eq 'medusa') {
                $envMap.MVDW_GUEST_CHECKOUT_ENABLED='local-a2'
                $envMap.MVDW_PAY_PROTECTION_ENABLED='true'
                $envMap.STRIPE_CHECKOUT_ENVIRONMENT='test'
                $envMap.DATABASE_URL=$appUrl
                $envMap.STRIPE_WEBHOOK_SECRET='whsec_configfiction'
            }
            $entry.environment=[pscustomobject]$envMap
            if ($name -eq 'server-dev') {
                $actual=$envMap.Clone()
                if ($scenario -eq 'wrong-runtime-flag') { $actual.MVDW_GUEST_CHECKOUT_ENABLED='disabled' }
                $newContainer=Make-Container $name $actual $entry.ports 'new' $composeFiles
                $envMap=$envMap.Clone()
                $envMap.MVDW_GUEST_CHECKOUT_ENABLED='local-a2'
            }
            if ($name -eq 'medusa') {
                $envMap=$envMap.Clone()
                $envMap.STRIPE_WEBHOOK_SECRET='whsec_runtimefiction'
            }
            $guestBefore[$name]=Make-Container $name $envMap $entry.ports 'old' $files
        }
        switch ($scenario) {
            'wrong-origin' { $fixture.services.'server-dev'.environment.MVDW_GUEST_ORDER_ORIGIN='http://localhost:5000' }
            'wrong-node-env' { $fixture.services.'server-dev'.environment.NODE_ENV='production' }
            'wrong-flag' { $fixture.services.'server-dev'.environment.MVDW_GUEST_CHECKOUT_ENABLED='true' }
        }
        $failure=$null
        try { $result=Invoke-GuestExpressCheckout } catch { $failure=$_ }
        if ($scenario -in @('enable','disable')) {
            if ($failure) { throw $failure }
            $expected=if ($scenario -eq 'enable') { 'ENABLED' } else { 'DISABLED' }
            if ($calls.Count -ne 1 -or $result -cne "GUEST_CHECKOUT=$expected") { throw 'Explicit checkout transition not confirmed.' }
        } else {
            $expectedCalls=if ($scenario -eq 'wrong-runtime-flag') { 1 } else { 0 }
            if (-not $failure -or $calls.Count -ne $expectedCalls) { throw "Guest checkout protection failed: $scenario" }
        }
    }
}
Write-Output 'GUEST_EXPRESS_CHECKOUT_TRANSITION=SUCCESS'
