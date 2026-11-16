param([switch]$CompensationOnly, [switch]$RecoveryOnly, [switch]$CollectionOnly, [switch]$GuestOnly, [switch]$GuestAccessOnly, [switch]$GuestViewOnly, [switch]$GuestStockOnly, [switch]$GuestLimitsOnly, [switch]$GuestExchangeOnly, [switch]$GuestChannelOnly)
if ($GuestChannelOnly) { $GuestLimitsOnly = $true }
if ($GuestExchangeOnly) { $GuestAccessOnly = $true }
if ($GuestViewOnly) { $GuestAccessOnly = $true }
if ($GuestStockOnly) { $GuestOnly = $true }
# Local isolated Medusa validation. No application .env or Compose invocation.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
if ([IO.Path]::GetFullPath((Get-Location).Path).TrimEnd('\','/') -cne $root.TrimEnd('\','/')) {
    throw 'Run from the repository root.'
}
$artifact = Join-Path $PSScriptRoot 'schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48'
$pins = @{
    'schema.dump' = 'a3664e8b316199059cdd92e4387dc429396ac6226df583100a649c950f424fb2'
    'review.sql' = 'be4e617e6cfdf6340946fe79958097635a7ee6857c8e813ebdc889a8e5fd00be'
    'source-inventory.json' = '5b8eb1384a7a4c9a960a8527cf345061530b33c18539cee016ef5ea2a3f48650'
    'toc.txt' = 'c56c2d9019b3d18707692d7ae766750daea628fdf7087e8ee5f0e8f4d6db5fc3'
    'manifest.json' = 'c4b46b105b3b65ece6b6fa689fb7d405b4585c09010cb0f2e78700536272a1ce'
}
foreach ($name in $pins.Keys) {
    $hash = (Get-FileHash -LiteralPath (Join-Path $artifact $name) -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($hash -cne $pins[$name]) { throw "Artifact SHA256 mismatch: $name" }
}
$lab = Join-Path $PSScriptRoot 'capture-durable.sql'
$prepared = Join-Path $root 'medusa/apps/backend/src/modules/stripe-reconciliation/prepared-migrations/capture-r63.sql'
$captureHash = '40F8A30F262653A8174F8156226FBC7F23E2E79E93285813F30A38720B2307A1'
if ((Get-FileHash -LiteralPath $lab -Algorithm SHA256).Hash -cne $captureHash -or
    (Get-FileHash -LiteralPath $prepared -Algorithm SHA256).Hash -cne $captureHash) {
    throw 'Prepared capture differs from the validated laboratory candidate.'
}
Write-Output 'OFFLINE_ARTIFACT_INTEGRITY=SUCCESS'
& (Join-Path $PSScriptRoot 'validate-workflow-index.ps1') -MedusaIsolated -CompensationOnly:$CompensationOnly -RecoveryOnly:$RecoveryOnly -CollectionOnly:$CollectionOnly -GuestOnly:$GuestOnly -GuestAccessOnly:$GuestAccessOnly -GuestViewOnly:$GuestViewOnly -GuestStockOnly:$GuestStockOnly -GuestLimitsOnly:$GuestLimitsOnly -GuestExchangeOnly:$GuestExchangeOnly -GuestChannelOnly:$GuestChannelOnly
