$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
# Extract only the pure configuration guard; never load credentials or use Docker.
$tokens=$null; $errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'guest-local-operations.ps1'),[ref]$tokens,[ref]$errors)
if ($errors.Count) { throw 'Guest operations syntax failed.' }
foreach ($name in @('Get-GuestEnv','Test-GuestCompose')) {
    $found=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name},$true))
    if ($found.Count -ne 1) { throw 'Expected guard function missing.' }
    . ([scriptblock]::Create($found[0].Extent.Text))
}
$guestKeys=@{MVDW_GUEST_INTERNAL_SECRET=('a'*64);MVDW_GUEST_LIMIT_PEPPER=('b'*64);MVDW_GUEST_FIRST_ACCESS_SECRET=('c'*64)}
$guestBefore=@{medusa=[pscustomobject]@{Config=[pscustomobject]@{Env=@('STRIPE_API_KEY=sk_test_fiction=value',('MVDW_GUEST_CART_SECRET='+('d'*64)))}}}
$guestVolume=@([pscustomobject]@{Name='fiction-pg-volume'})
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
$resolvedConfig=Fixture; $service=$resolvedConfig.services.medusa
Test-GuestCompose | Out-Null
$rejected=0
foreach ($fault in @('prod-secret','public-port','extra-publication','volume-change','stripe-change','shared-proof')) {
    $resolvedConfig=Fixture; $service=$resolvedConfig.services.medusa
    switch ($fault) {
        'prod-secret' { $resolvedConfig.services.'server-prod'.environment.MVDW_GUEST_INTERNAL_SECRET=$guestKeys.MVDW_GUEST_INTERNAL_SECRET }
        'public-port' { $resolvedConfig.services.postgres.ports[0].host_ip='0.0.0.0' }
        'extra-publication' { $resolvedConfig.services.medusa.ports+=@{host_ip='0.0.0.0';published='9001';target=9000} }
        'volume-change' { $resolvedConfig.volumes.data.name='different-volume' }
        'stripe-change' { $service.environment.STRIPE_API_KEY='sk_test_changed' }
        'shared-proof' { $service.environment.MVDW_GUEST_CART_SECRET=$guestKeys.MVDW_GUEST_FIRST_ACCESS_SECRET }
    }
    $failed=$false
    try { Test-GuestCompose | Out-Null } catch { $failed=$true }
    if (-not $failed) { throw 'Unsafe configuration accepted.' }
    $rejected++
}
if ($rejected -ne 6) { throw 'Guard cases incomplete.' }
Write-Output 'GUEST_STEP5_CONFIGURATION_GUARDS=SUCCESS CASES=6'
