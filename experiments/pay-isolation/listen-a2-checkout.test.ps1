$ErrorActionPreference='Stop'
$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'listen-a2-checkout.ps1'),[ref]$tokens,[ref]$errors)
if ($errors.Count) { throw 'Listener syntax failed.' }
$fn=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Format-A2ListenerLine'},$true))
if ($fn.Count -ne 1) { throw 'Expected one output filter.' }
. ([scriptblock]::Create($fn[0].Extent.Text))
$sha=[Security.Cryptography.SHA256]::Create()
try { $hash=[BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes('whsec_fiction'))).Replace('-','').ToLowerInvariant() } finally { $sha.Dispose() }
if ((Format-A2ListenerLine 'Ready! Your webhook signing secret is whsec_fiction' $hash) -cne 'A2_CHECKOUT_LISTENER=READY SIGNATURE_CONFIG_MATCH=True') { throw 'Expected matching secret.' }
$refused=$false
try { Format-A2ListenerLine 'Ready! whsec_wrong' $hash | Out-Null } catch { $refused=$_.Exception.Message.StartsWith('STRIPE_SIGNING_SECRET_MISMATCH:') }
if (-not $refused) { throw 'Mismatch must stop the listener.' }
if ($null -ne (Format-A2ListenerLine 'untrusted raw output' $hash)) { throw 'Raw output must be withheld.' }
if ((Format-A2ListenerLine '[200] POST endpoint [evt_fiction]' $hash) -cne 'A2_CHECKOUT_DELIVERY http=200 event=evt_fiction') { throw 'Delivery classification failed.' }
Write-Output 'A2_CHECKOUT_LISTENER_FILTER=SUCCESS'
$hashFunction=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-A2SigningHash'},$true))
if ($hashFunction.Count -ne 1) { throw 'Expected one signing hash helper.' }
. ([scriptblock]::Create($hashFunction[0].Extent.Text))
if ((Get-A2SigningHash 'whsec_fiction') -cne $hash) { throw 'Diagnostic hash differs from listener comparison.' }
$invalidRefused=$false
try { Get-A2SigningHash 'warning whsec_fiction' | Out-Null } catch { $invalidRefused=$true }
if (-not $invalidRefused) { throw 'Untrusted probe output must be refused.' }
Write-Output 'A2_SIGNING_DIAGNOSTIC_FILTER=SUCCESS'
foreach ($name in @('Assert-A2AccountMatch','Assert-A2NoListener','Invoke-A2PrivateProcess')) {
    $definitions=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name},$true))
    if ($definitions.Count -ne 1) { throw 'Expected one safety helper.' }
    . ([scriptblock]::Create($definitions[0].Extent.Text))
}
Assert-A2AccountMatch 'acct_fiction' 'acct_fiction'
$refused=$false
try { Assert-A2AccountMatch 'acct_fiction' 'acct_other' } catch { $refused=$true }
if (-not $refused) { throw 'Different accounts must refuse synchronization.' }
Assert-A2NoListener @([pscustomobject]@{CommandLine='stripe version'})
$refused=$false
try { Assert-A2NoListener @([pscustomobject]@{CommandLine='stripe listen --forward-to endpoint'}) } catch { $refused=$true }
if (-not $refused) { throw 'An existing listener must prevent a second listener.' }
# Exercise private native stdout/stderr handling with fictional data only.
$shell=(Get-Process -Id $PID).Path
$payload=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes("[Console]::Out.Write('whsec_fiction');[Console]::Error.Write('warning');exit 0"))
if ((Invoke-A2PrivateProcess $shell "-NoProfile -EncodedCommand $payload") -cne 'whsec_fiction') { throw 'Native output capture failed.' }
$payload=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes("[Console]::Error.Write('whsec_fiction');exit 1"))
$refused=$false
try { Invoke-A2PrivateProcess $shell "-NoProfile -EncodedCommand $payload" | Out-Null } catch {
    $refused=$true
    if ($_.Exception.Message -match 'whsec_') { throw 'Private native error leaked output.' }
}
if (-not $refused) { throw 'Nonzero native exit must fail.' }
Write-Output 'A2_SIGNING_SYNC_SAFETY=SUCCESS'

# Pure command/configuration tests: no Docker, Stripe, credentials or services.
foreach ($name in @('Get-A2RecordedGuestMode','New-A2SigningCompose','Assert-A2GuestSigningCompose','Assert-A2SigningOnlyUpdate')) {
    $definitions=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name},$true))
    if ($definitions.Count -ne 1) { throw 'Expected synchronization helper.' }
    . ([scriptblock]::Create($definitions[0].Extent.Text))
}
& {
    function Test-Path { param($LiteralPath) return $script:fictionRootEnv }
    function Reject([scriptblock]$Action) {
        $failed=$false
        try { & $Action | Out-Null } catch { $failed=$true }
        if (-not $failed) { throw 'Unsafe signing configuration accepted.' }
    }
    $root=Join-Path $PSScriptRoot 'fiction-repo'
    $credentials=Join-Path $root 'private/postgres.env';$signing=Join-Path $root 'private/stripe-local.env'
    foreach ($script:fictionRootEnv in @($false,$true)) {
        foreach ($guest in @($false,$true)) {
            foreach ($signingExists in @($false,$true)) {
                $command=@(New-A2SigningCompose 'fiction-context' $root $credentials $signing $signingExists $guest)
                $files=@();$envs=@()
                for ($i=0;$i -lt $command.Count;$i++) {
                    if ($command[$i] -eq '-f') { $files+=$command[$i+1] }
                    if ($command[$i] -eq '--env-file') { $envs+=$command[$i+1] }
                }
                $expectedFiles=@((Join-Path $root 'compose.yaml'),(Join-Path $root 'compose.a2-local.yaml'))
                $expectedEnvs=@()
                if ($script:fictionRootEnv) { $expectedEnvs+=Join-Path $root '.env' }
                $expectedEnvs+=$credentials
                if ($signingExists) { $expectedEnvs+=$signing }
                if ($guest) {
                    $expectedFiles+=Join-Path $root 'compose.guest-local.yaml'
                    $expectedEnvs+=Join-Path $root 'private/guest-local.env'
                }
                if (($files -join '|') -cne ($expectedFiles -join '|') -or ($envs -join '|') -cne ($expectedEnvs -join '|')) { throw 'Compose inputs/order changed.' }
                $container=[pscustomobject]@{Config=[pscustomobject]@{Labels=[pscustomobject]@{'com.docker.compose.project.config_files'=($files -join ',')};Env=@()}}
                if ((Get-A2RecordedGuestMode $container $root) -ne $guest) { throw 'Recorded mode misidentified.' }
                $recreation=$command+@('up','-d','--no-deps','--no-build','--pull','never','--force-recreate','medusa')
                if ($recreation[-1] -cne 'medusa' -or $recreation -notcontains '--no-deps') { throw 'Recreation scope changed.' }
            }
        }
    }
    foreach ($files in @('',(Join-Path $root 'compose.yaml'),(($expectedFiles+@(Join-Path $root 'other.yaml')) -join ','),(($expectedFiles[1],$expectedFiles[0]) -join ','))) {
        $container.Config.Labels.'com.docker.compose.project.config_files'=$files
        Reject { Get-A2RecordedGuestMode $container $root }
    }
    $container.Config.Labels.'com.docker.compose.project.config_files'=((Join-Path $root 'compose.yaml'),(Join-Path $root 'compose.a2-local.yaml')) -join ','
    $container.Config.Env=@('MVDW_GUEST_INTERNAL_SECRET=fiction')
    Reject { Get-A2RecordedGuestMode $container $root }
    $container.Config.Labels.'com.docker.compose.project.config_files'=Join-Path $root 'compose.yaml'
    $container.Config.Env=@()
    if (Get-A2RecordedGuestMode $container $root -AllowBaseOnly) { throw 'Base-only Express must remain connected mode.' }
    Reject { Get-A2RecordedGuestMode $container $root }
    $container.Config.Env=@('MVDW_GUEST_INTERNAL_SECRET=fiction')
    Reject { Get-A2RecordedGuestMode $container $root -AllowBaseOnly }

    $before=[pscustomobject]@{image='fiction';environment=[pscustomobject]@{STRIPE_WEBHOOK_SECRET='whsec_fiction';DATABASE_URL='fiction';MVDW_GUEST_INTERNAL_SECRET='fiction'};ports=@('loopback');volumes=@('fiction')}
    $after=$before | ConvertTo-Json -Depth 10 | ConvertFrom-Json
    $after.environment.STRIPE_WEBHOOK_SECRET='whsec_newfiction'
    $expected=Get-A2SigningHash 'whsec_newfiction'
    Assert-A2SigningOnlyUpdate $before $after $expected
    foreach ($fault in @('guest','database','image','ports','volumes','signing')) {
        $after=$before | ConvertTo-Json -Depth 10 | ConvertFrom-Json
        $after.environment.STRIPE_WEBHOOK_SECRET='whsec_newfiction'
        switch ($fault) {
            guest { $after.environment.MVDW_GUEST_INTERNAL_SECRET='changed' }
            database { $after.environment.DATABASE_URL='changed' }
            image { $after.image='changed' }
            ports { $after.ports=@('public') }
            volumes { $after.volumes=@('changed') }
            signing { $after.environment.STRIPE_WEBHOOK_SECRET='whsec_wrong' }
        }
        Reject { Assert-A2SigningOnlyUpdate $before $after $expected }
    }
}
Write-Output 'A2_SIGNING_COMPOSE_PRESERVATION=SUCCESS'

$guestAst=[System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'guest-local-operations.ps1'),[ref]$tokens,[ref]$errors)
if ($errors.Count) { throw 'Guest helper syntax failed.' }
$definition=@($guestAst.FindAll({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-GuestEnv'},$true))
. ([scriptblock]::Create($definition[0].Extent.Text))
& {
    $script:guestMedusaCheckoutFlag='local-a2'
    function New-Fixture {
        $script:guestKeys=@{MVDW_GUEST_INTERNAL_SECRET=('a'*64);MVDW_GUEST_LIMIT_PEPPER=('b'*64);MVDW_GUEST_FIRST_ACCESS_SECRET=('c'*64)}
        $script:config=[pscustomobject]@{services=[pscustomobject]@{}}
        $script:guestBefore=@{}
        foreach ($name in @('medusa','server-dev','server-prod','postgres')) {
            $envMap=[ordered]@{MVDW_GUEST_CART_SECRET=('d'*64);MVDW_GUEST_CHECKOUT_ENABLED='local-a2';MVDW_GUEST_ORDER_ORIGIN='http://127.0.0.1:5000';MVDW_GUEST_INTERNAL_URL='http://medusa:9000';MVDW_GUEST_TRUSTED_PROXIES='[]'}
            if ($name -eq 'medusa') { $envMap.MVDW_GUEST_CHECKOUT_ENABLED=$guestMedusaCheckoutFlag }
            foreach ($key in $guestKeys.Keys) {
                $envMap[$key]=''
                if ($name -eq 'medusa' -or ($name -eq 'server-dev' -and $key -eq 'MVDW_GUEST_INTERNAL_SECRET')) { $envMap[$key]=$guestKeys[$key] }
            }
            $config.services | Add-Member -NotePropertyName $name -NotePropertyValue ([pscustomobject]@{environment=[pscustomobject]$envMap;ports=@([pscustomobject]@{host_ip='127.0.0.1'})})
            $script:guestBefore[$name]=[pscustomobject]@{Config=[pscustomobject]@{Env=@($envMap.GetEnumerator() | ForEach-Object { $_.Key+'='+$_.Value })};HostConfig=[pscustomobject]@{PortBindings=[pscustomobject]@{'fiction/tcp'=@([pscustomobject]@{HostIp='127.0.0.1'})}}}
        }
        $script:service=$config.services.medusa
    }
    New-Fixture
    Assert-A2GuestSigningCompose
    $guestMedusaCheckoutFlag='disabled'
    $config.services.medusa.environment.MVDW_GUEST_CHECKOUT_ENABLED='disabled'
    $guestBefore.medusa.Config.Env=@($guestBefore.medusa.Config.Env | ForEach-Object {
        if ($_ -match '^MVDW_GUEST_CHECKOUT_ENABLED=') { 'MVDW_GUEST_CHECKOUT_ENABLED=disabled' } else { $_ }
    })
    Assert-A2GuestSigningCompose
    # The diagnostic/sync resolves Express closed without recreating the running authorized container.
    $config.services.'server-dev'.environment.MVDW_GUEST_CHECKOUT_ENABLED='disabled'
    Assert-A2GuestSigningCompose
    foreach ($fault in @('missing-key','prod-recipient','express-pepper','running-secret','running-proof','public-config','public-running',
        'admin-config','admin-runtime','medusa-config-flag','medusa-runtime-flag','channel-origin','channel-url','shared-proof')) {
        $guestMedusaCheckoutFlag='local-a2'
        New-Fixture
        switch ($fault) {
            missing-key { $service.environment.PSObject.Properties.Remove('MVDW_GUEST_INTERNAL_SECRET') }
            prod-recipient { $config.services.'server-prod'.environment.MVDW_GUEST_FIRST_ACCESS_SECRET='fiction' }
            express-pepper { $config.services.'server-dev'.environment.MVDW_GUEST_LIMIT_PEPPER='fiction' }
            running-secret { $guestBefore['server-dev'].Config.Env=@('MVDW_GUEST_INTERNAL_SECRET=fiction') }
            running-proof { $guestBefore.medusa.Config.Env=@($guestBefore.medusa.Config.Env | Where-Object { $_ -notmatch '^MVDW_GUEST_CART_SECRET=' }) }
            public-config { $service.ports[0].host_ip='0.0.0.0' }
            public-running { $guestBefore.medusa.HostConfig.PortBindings.'fiction/tcp'[0].HostIp='0.0.0.0' }
            admin-config { $service.ports+=@([pscustomobject]@{host_ip='127.0.0.1';published='5228';target=5173}) }
            admin-runtime {
                $guestBefore.medusa.HostConfig.PortBindings | Add-Member -NotePropertyName '5173/tcp' -NotePropertyValue @([pscustomobject]@{HostIp='127.0.0.1';HostPort='5228'})
            }
            medusa-config-flag { $service.environment.MVDW_GUEST_CHECKOUT_ENABLED='disabled' }
            medusa-runtime-flag {
                $guestBefore.medusa.Config.Env=@($guestBefore.medusa.Config.Env | ForEach-Object {
                    if ($_ -match '^MVDW_GUEST_CHECKOUT_ENABLED=') { 'MVDW_GUEST_CHECKOUT_ENABLED=disabled' } else { $_ }
                })
            }
            channel-origin { $config.services.'server-dev'.environment.MVDW_GUEST_ORDER_ORIGIN='http://localhost:5000' }
            channel-url { $config.services.'server-dev'.environment.MVDW_GUEST_INTERNAL_URL='http://other:9000' }
            shared-proof { $service.environment.MVDW_GUEST_CART_SECRET=$guestKeys.MVDW_GUEST_FIRST_ACCESS_SECRET }
        }
        $failed=$false
        try { Assert-A2GuestSigningCompose } catch { $failed=$true }
        if (-not $failed) { throw 'Unsafe guest synchronization accepted.' }
    }
}
Write-Output 'A2_SIGNING_GUEST_GUARDS=SUCCESS'

# Run the Compose boundary in the caller's process with a simulated Docker command.
$definition=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Invoke-A2SigningCompose'},$true)
. ([scriptblock]::Create($definition.Extent.Text))
& {
    function Assert-NoGuestOverride {
        if ((Test-Path Env:A2_MEDUSA_GUEST_CHECKOUT_ENABLED) -or (Test-Path Env:A2_EXPRESS_GUEST_CHECKOUT)) {
            throw 'Expected both process overrides to be absent.'
        }
    }
    function Invoke-A2PrivateDocker([string[]]$Arguments) {
        if ($env:A2_MEDUSA_GUEST_CHECKOUT_ENABLED -cne $recorded -or (Test-Path Env:A2_EXPRESS_GUEST_CHECKOUT)) {
            throw 'Simulated Compose received an unexpected guest authorization.'
        }
        if ($Arguments -contains $failAt) { throw 'Simulated Compose failure.' }
        return 'simulated'
    }
    Assert-NoGuestOverride
    foreach ($recorded in @('disabled','local-a2')) {
        foreach ($failAt in @('none','up')) {
            $failed=$false
            try {
                foreach ($operation in @('config','config','up')) {
                    $result=Invoke-A2SigningCompose @('compose',$operation) $recorded
                    if ($result -cne 'simulated') { throw 'Missing simulated Compose result.' }
                }
            } catch {
                if ($_.Exception.Message -cne 'Simulated Compose failure.') { throw }
                $failed=$true
            }
            Assert-NoGuestOverride
            if ($failed -ne ($failAt -eq 'up')) { throw 'Unexpected synchronization result.' }
        }
    }
}
Write-Output 'A2_SIGNING_GUEST_ENV_CLEANUP=SUCCESS'
