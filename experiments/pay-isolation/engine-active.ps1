param(
    [Parameter(Mandatory = $true)][string] $Context,
    [Parameter(Mandatory = $true)][string] $ExpectedEndpoint,
    [Parameter(Mandatory = $true)][string] $ExpectedEngineId
)
throw 'BLOQUE : runner actif en cours de developpement ; protections non validees.'
$ErrorActionPreference = 'Stop'
$run = [guid]::NewGuid().ToString('N')
$container = "pay-isolation-pg-$run"
$network = "pay-isolation-net-$run"
$label = 'mvdw.pay-isolation.run'
$oldPassword = [Environment]::GetEnvironmentVariable('POSTGRES_PASSWORD', 'Process')
$containerAttempted = $false
$networkAttempted = $false
$failed = $false
$netId = @()
$containerId = @()
$unexpectedVolumes = @()

function Invoke-Docker {
    param([Parameter(ValueFromRemainingArguments = $true)][string[]] $Arguments)
    $result = @(& docker --context $Context @Arguments 2>$null)
    if ($LASTEXITCODE -ne 0) { throw "Docker a echoue : $($Arguments[0]) $($Arguments[1])" }
    return $result
}
function Assert-Engine {
    foreach ($name in @('DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH')) {
        if ([Environment]::GetEnvironmentVariable($name, 'Process')) { throw "Cible Docker ambigue : $name." }
    }
    $ep = @(& docker context inspect $Context --format '{{.Endpoints.docker.Host}}' 2>$null)
    if ($LASTEXITCODE -ne 0 -or $ep.Count -ne 1 -or $ep[0] -cne $ExpectedEndpoint -or $ep[0] -notin @('npipe:////./pipe/docker_engine', 'npipe:////./pipe/dockerDesktopLinuxEngine')) { throw 'Endpoint moteur modifie ou refuse.' }
    $id = @(Invoke-Docker @('info', '--format', '{{.ID}}'))
    $os = @(Invoke-Docker @('info', '--format', '{{.OSType}}'))
    if ($id.Count -ne 1 -or $id[0] -cne $ExpectedEngineId -or $os.Count -ne 1 -or $os[0] -cne 'linux') { throw 'Identite du moteur modifiee ou refusee.' }
}
function Get-Names([string] $kind) {
    if ($kind -eq 'container') { return @(Invoke-Docker @('ps', '--all', '--format', '{{.Names}}')) }
    return @(Invoke-Docker @('network', 'ls', '--format', '{{.Name}}'))
}
function Get-Object([string] $kind, [string] $name) {
    $json = @(Invoke-Docker @($kind, 'inspect', $name)) -join "`n"
    $objects = @(ConvertFrom-Json -InputObject $json)
    if ($objects.Count -ne 1) { throw "Inspection ambigue : $name." }
    return $objects[0]
}
try {
    Assert-Engine
    $image = Get-Object 'image' 'postgres:15-alpine'
    $volumes = @($image.Config.Volumes.PSObject.Properties.Name)
    if ($image.Id -cnotmatch '^sha256:[a-f0-9]{64}$' -or $volumes.Count -ne 1 -or $volumes[0] -cne '/var/lib/postgresql/data') { throw 'Identite image ou declaration VOLUME inattendue ; creation refusee.' }
    if ((Get-Names 'container') -ccontains $container -or (Get-Names 'network') -ccontains $network) { throw 'Collision de nom ; creation refusee.' }
    Assert-Engine
    $networkAttempted = $true
    $netId = @(Invoke-Docker @('network', 'create', '--internal', '--driver', 'bridge', '--label', "$label=$run", $network))
    if ($netId.Count -ne 1 -or $netId[0] -cnotmatch '^[a-f0-9]{64}$') { throw 'Identifiant reseau complet indisponible.' }
    $net = Get-Object 'network' $network
    if ($net.Id -cne $netId[0] -or $net.Name -cne $network -or $net.Labels.$label -cne $run -or -not $net.Internal -or $net.Driver -cne 'bridge' -or @($net.Containers.PSObject.Properties).Count -ne 0) { throw 'Identite ou proprietes du reseau inattendues.' }
    $env:POSTGRES_PASSWORD = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
    $containerAttempted = $true
    $containerId = @(Invoke-Docker @('create', '--pull', 'never', '--name', $container, '--label', "$label=$run", '--network', $netId[0], '--tmpfs', '/var/lib/postgresql/data', '--env', 'POSTGRES_USER=pay_isolation_test', '--env', 'POSTGRES_DB=pay_isolation_test', '--env', 'POSTGRES_PASSWORD', $image.Id))
    if ($containerId.Count -ne 1 -or $containerId[0] -cnotmatch '^[a-f0-9]{64}$') { throw 'Identifiant conteneur complet indisponible.' }
    $obj = Get-Object 'container' $container
    $attached = @($obj.NetworkSettings.Networks.PSObject.Properties)
    $tmpfs = @($obj.HostConfig.Tmpfs.PSObject.Properties)
    if ($obj.Id -cne $containerId[0] -or $obj.Name -cne "/$container" -or $obj.Config.Labels.$label -cne $run -or $obj.Image -cne $image.Id -or $obj.HostConfig.Privileged -or $obj.HostConfig.NetworkMode -eq 'host' -or $obj.HostConfig.PublishAllPorts -or @($obj.HostConfig.PortBindings.PSObject.Properties | Where-Object { $_ }).Count -ne 0 -or @($obj.Mounts | Where-Object { $_ }).Count -ne 0 -or $tmpfs.Count -ne 1 -or $tmpfs[0].Name -cne '/var/lib/postgresql/data' -or @($obj.HostConfig.CapAdd | Where-Object { $_ }).Count -ne 0 -or $attached.Count -ne 1 -or $attached[0].Name -cne $network -or $attached[0].Value.NetworkID -cne $netId[0]) { throw 'Identite, reseau, privileges, ports ou montages inattendus.' }
    Assert-Engine
    Invoke-Docker @('start', $containerId[0]) | Out-Null
    $ready = $false
    for ($i = 0; $i -lt 30; $i++) {
        & docker --context $Context exec $containerId[0] pg_isready -U pay_isolation_test -d pay_isolation_test *> $null
        if ($LASTEXITCODE -eq 0) { $ready = $true; break }
        Start-Sleep -Seconds 1
    }
    if (-not $ready) { throw 'PostgreSQL jetable indisponible.' }
    $obj = Get-Object 'container' $container
    $net = Get-Object 'network' $network
    $attached = @($obj.NetworkSettings.Networks.PSObject.Properties)
    if (-not $obj.State.Running -or $obj.Id -cne $containerId[0] -or $obj.Config.Labels.$label -cne $run -or $obj.HostConfig.Privileged -or $obj.HostConfig.PublishAllPorts -or @($obj.HostConfig.PortBindings.PSObject.Properties | Where-Object { $_ }).Count -ne 0 -or @($obj.Mounts | Where-Object { $_ }).Count -ne 0 -or $attached.Count -ne 1 -or $attached[0].Name -cne $network -or $attached[0].Value.NetworkID -cne $netId[0] -or -not $attached[0].Value.EndpointID -or $net.Id -cne $netId[0] -or $net.Labels.$label -cne $run -or @($net.Containers.PSObject.Properties).Count -ne 1 -or -not $net.Containers.PSObject.Properties[$containerId[0]]) { throw 'Endpoint reseau, montages ou etat du conteneur inattendu.' }
    Write-Host 'REUSSI : PostgreSQL jetable disponible sur son reseau interne dedie.'
} catch {
    $failed = $true
    Write-Warning ("ECHEC : " + $_.Exception.Message)
} finally {
    [Environment]::SetEnvironmentVariable('POSTGRES_PASSWORD', $oldPassword, 'Process')
    try {
        if ($containerAttempted -or $networkAttempted) {
            Assert-Engine
            if ((Get-Names 'container') -ccontains $container) {
                $obj = Get-Object 'container' $container
                if (-not $containerAttempted -or $containerId.Count -ne 1 -or $containerId[0] -cnotmatch '^[a-f0-9]{64}$' -or $obj.Id -cne $containerId[0] -or $obj.Name -cne "/$container" -or $obj.Config.Labels.$label -cne $run) { throw "Suppression refusee : identite conteneur $container." }
                $unexpectedVolumes = @($obj.Mounts | Where-Object { $_.Type -eq 'volume' })
                if ($unexpectedVolumes.Count -gt 0) {
                    $failed = $true
                    Write-Warning ("STOCKAGE NON CONFIRME : volumes inattendus conserves : " + (($unexpectedVolumes | ForEach-Object { $_.Name }) -join ', '))
                }
                Invoke-Docker @('rm', '--force', $obj.Id) | Out-Null
            }
            if ((Get-Names 'container') -ccontains $container) { throw "Conteneur restant : $container." }
            if ((Get-Names 'network') -ccontains $network) {
                Assert-Engine
                $net = Get-Object 'network' $network
                if (-not $networkAttempted -or $netId.Count -ne 1 -or $netId[0] -cnotmatch '^[a-f0-9]{64}$' -or $net.Id -cne $netId[0] -or $net.Name -cne $network -or $net.Labels.$label -cne $run -or @($net.Containers.PSObject.Properties).Count -ne 0) { throw "Suppression refusee : identite ou endpoints du reseau $network." }
                Invoke-Docker @('network', 'rm', $net.Id) | Out-Null
            }
            if ((Get-Names 'network') -ccontains $network) { throw "Reseau restant : $network." }
            if ($unexpectedVolumes.Count -gt 0) { throw 'Volumes inattendus conserves ; nettoyage incomplet.' }
            Write-Host 'NETTOYAGE CONFIRME : conteneur et reseau absents ; stockage tmpfs detruit.'
        }
    } catch {
        $failed = $true
        Write-Warning ("NETTOYAGE NON CONFIRME : $($_.Exception.Message) ; inspecter conteneur $container et reseau $network dans le contexte $Context.")
    }
}
if ($failed) { throw 'Test actif ou nettoyage echoue.' }
