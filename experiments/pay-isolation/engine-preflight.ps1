param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[a-zA-Z0-9][a-zA-Z0-9_.-]*$')]
    [string] $Context,
    [switch] $Active,
    [string] $ExpectedEndpoint,
    [string] $ExpectedEngineId
)

$ErrorActionPreference = 'Stop'

if ($Active) {
    Write-Error 'BLOQUE : mode actif en cours de developpement ; protections non validees, aucune ressource creee.'
    exit 1
}

try {
    Get-Command docker -ErrorAction Stop | Out-Null
    foreach ($name in @('DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH')) {
        if ([Environment]::GetEnvironmentVariable($name, 'Process')) {
            throw "Cible Docker ambigue : $name est defini."
        }
    }
    $endpoint = & docker context inspect $Context --format '{{.Endpoints.docker.Host}}' 2>$null
    if ($LASTEXITCODE -ne 0 -or @($endpoint).Count -ne 1) { throw 'Contexte Docker introuvable ou ambigu.' }
    if ($endpoint -notin @('npipe:////./pipe/docker_engine', 'npipe:////./pipe/dockerDesktopLinuxEngine')) {
        throw 'Endpoint refuse : seul un pipe Docker local reconnu est accepte.'
    }
    $osType = @(& docker --context $Context info --format '{{.OSType}}' 2>$null)
    if ($LASTEXITCODE -ne 0) { throw 'Moteur Docker inaccessible.' }
    if ($osType.Count -ne 1 -or $osType[0] -ne 'linux') { throw 'Moteur Linux requis.' }
    $engineId = @(& docker --context $Context info --format '{{.ID}}' 2>$null)
    if ($LASTEXITCODE -ne 0 -or $engineId.Count -ne 1 -or [string]::IsNullOrWhiteSpace($engineId[0])) {
        throw 'Identite du moteur Docker impossible a etablir.'
    }
    $networks = @(& docker --context $Context network ls --quiet 2>$null)
    if ($LASTEXITCODE -ne 0) { throw 'Inventaire des reseaux impossible.' }
    & docker --context $Context image inspect postgres:15-alpine --format '{{.Id}}' 2>$null | Out-Null
    $imagePresent = $LASTEXITCODE -eq 0
    Write-Host "REUSSI : contexte local explicite $Context ; moteur Linux accessible ; $($networks.Count) reseau(x) inventorie(s)."
    Write-Host "IDENTITE A COMPARER AVANT TOUT ESSAI ACTIF : endpoint $endpoint ; ID moteur $($engineId[0])."
    if ($imagePresent) { Write-Host 'REUSSI : image postgres:15-alpine presente localement.' }
    else { Write-Host 'NON DEMONTRE : image postgres:15-alpine absente ou inspection impossible ; aucun telechargement.' }
    if ($Active) {
        if (-not $ExpectedEndpoint -or -not $ExpectedEngineId -or $endpoint -cne $ExpectedEndpoint -or $engineId[0] -cne $ExpectedEngineId) {
            throw 'Identite attendue du moteur ou endpoint incorrects ou absents.'
        }
        if (-not $imagePresent) { throw 'Image locale requise.' }
        & (Join-Path $PSScriptRoot 'engine-active.ps1') -Context $Context -ExpectedEndpoint $ExpectedEndpoint -ExpectedEngineId $ExpectedEngineId
        if (-not $?) { throw 'Test actif echoue.' }
        return
    }
    Write-Host 'NON DEMONTRE : equivalence avec un autre contexte, collisions, isolation, connexions, configuration Medusa effective et nettoyage actif.'
    Write-Host 'Aucune migration autorisee par ce resultat.'
} catch {
    Write-Error ("REFUSE : " + $_.Exception.Message)
    exit 1
}
