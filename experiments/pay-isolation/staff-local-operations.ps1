function Initialize-StaffLocalSecret {
    if (Test-Path -LiteralPath Env:MVDW_STAFF_INTERNAL_SECRET) { throw 'Unexpected B-01 shell override.' }
    $staffFile = Join-Path $folder 'staff-local.env'
    if (-not (Test-Path -LiteralPath $staffFile)) {
        $bytes = New-Object byte[] 32
        $random = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $random.GetBytes($bytes) } finally { $random.Dispose() }
        $secret = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
        $file = [IO.File]::Open($staffFile, [IO.FileMode]::CreateNew)
        try {
            $content = [Text.Encoding]::ASCII.GetBytes("MVDW_STAFF_INTERNAL_SECRET=$secret`n")
            $file.Write($content, 0, $content.Length)
        } finally { $file.Dispose() }
    }
    if ((Get-Item -LiteralPath $staffFile).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'B-01 credential links forbidden.' }
    foreach ($rule in (Get-Acl -LiteralPath $staffFile).Access) {
        if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -notin $allowed) {
            throw 'B-01 credentials are not private.'
        }
    }
    $keys = [IO.File]::ReadAllLines($staffFile)
    if ($keys.Count -ne 1 -or $keys[0] -cnotmatch '^MVDW_STAFF_INTERNAL_SECRET=[a-f0-9]{64}$') {
        throw 'Unexpected B-01 credential format.'
    }
}

function Assert-StaffRefreshCompose {
    Test-GuestCompose -ExpressOnly | Out-Null
    Assert-GuestCheckoutCompose
    $key = 'MVDW_STAFF_INTERNAL_SECRET'
    $secret = [string]$resolvedConfig.services.medusa.environment.$key
    if ($secret -cnotmatch '^[a-f0-9]{64}$' -or
        $secret -cne [string]$resolvedConfig.services.'server-dev'.environment.$key -or
        $secret -in @($guestKeys.Values) -or
        $resolvedConfig.services.'server-prod'.environment.PSObject.Properties.Name -contains $key -or
        $resolvedConfig.services.postgres.environment.PSObject.Properties.Name -contains $key) {
        throw 'B-01 secret recipients refused.'
    }
    foreach ($name in @('medusa', 'server-dev')) {
        $before = $guestBefore[$name]
        Assert-GuestRecordedFiles $before
        $actualPorts = @(Get-GuestContainerPorts $before | Sort-Object)
        if (($actualPorts -join ',') -cne (($guestExpectedPorts[$name] | Sort-Object) -join ',')) {
            throw 'Unexpected local service publication.'
        }
        $previous = Get-GuestEnv $before
        $environment = $resolvedConfig.services.$name.environment.PSObject.Properties
        foreach ($property in $environment) {
            if ($property.Name -eq $key) { continue }
            if ([string]$previous[$property.Name] -cne [string]$property.Value) {
                throw "Existing Compose environment would change for $name ($($property.Name))."
            }
        }
        foreach ($previousKey in $previous.Keys) {
            if ($previousKey -match '^(MVDW_|A2_|STRIPE_|MEDUSA_|AWS_|R2_|DATABASE_URL$|JWT_SECRET$|COOKIE_SECRET$)' -and -not $environment[$previousKey]) {
                throw "Existing protected environment entry would be lost for $name ($previousKey)."
            }
        }
    }
}

function Test-StaffRefreshRuntime {
    foreach ($name in @('medusa', 'server-dev')) {
        $id = (D ($compose+@('ps', '--quiet', $name))).Trim()
        $after = Read-GuestContainer $id
        if (-not $after.State.Running -or $after.Id -ceq $guestBefore[$name].Id) { throw 'Service was not recreated.' }
        Assert-GuestRecordedFiles $after
        $actualPorts = @(Get-GuestContainerPorts $after | Sort-Object)
        if (($actualPorts -join ',') -cne (($guestExpectedPorts[$name] | Sort-Object) -join ',')) { throw 'Service publication changed.' }
        $actual = Get-GuestEnv $after
        foreach ($property in $resolvedConfig.services.$name.environment.PSObject.Properties) {
            if ([string]$actual[$property.Name] -cne [string]$property.Value) { throw 'Service environment differs from the checked configuration.' }
        }
    }
    $pgId = (D ($compose+@('ps', '--quiet', 'postgres'))).Trim()
    if ($pgId -cne $guestBefore.postgres.Id) { throw 'PostgreSQL container identity changed.' }
    Wait-GuestCheckoutHealth express
    $expressId = (D ($compose+@('ps', '--quiet', 'server-dev'))).Trim()
    $probe = 'const assert=require(''node:assert/strict'');(async()=>{const origin=''http://127.0.0.1:5000'';const page=await fetch(origin+''/seller'');assert.equal(page.status,200);assert.ok((await page.text()).includes(''staff-login''));const response=await fetch(origin+''/seller/access/profile'',{headers:{Cookie:''mvdw_staff_session=''+''A''.repeat(43)}});assert.equal(response.status,401);console.log(''B01_LOCAL_STAFF_HTTP=SUCCESS'');})().catch(()=>{console.error(''B01_LOCAL_STAFF_HTTP=FAILED'');process.exitCode=1;});'
    $result = D ($docker+@('exec', $expressId, 'node', '-e', $probe))
    if (-not $result.Contains('B01_LOCAL_STAFF_HTTP=SUCCESS')) { throw 'Local staff HTTP readiness was not established.' }
    Write-Output 'B01_LOCAL_STAFF_HTTP=SUCCESS'
}
