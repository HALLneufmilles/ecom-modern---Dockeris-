# Review and retain this file separately before using -Install.
param([switch]$Install)
$ErrorActionPreference = 'Stop'
if ($Install) { throw 'Installation suspended: trusted baseline and effective access require review.' }
$source = [IO.Path]::GetFullPath((Get-Location).Path)
$parent = 'C:\ProgramData\MvdwLab'
$target = Join-Path $parent 'baseline'
$pins = [ordered]@{
    'experiments/pay-isolation/.gitignore' = 'BD77341CCADB0A7D95C65E84A999F332A286A3C6D0554A3B90A373645ADF6BAF'
    'experiments/pay-isolation/campaign-session.cjs' = '29B1B0CFD5D322F9EC3CFBDD166812663FD83C7D8892584ED5C8510B24617E95'
    'experiments/pay-isolation/validate-medusa-isolated.ps1' = 'F06EED5F234C447E8FE2C3413653CD1CB8197DDD3E414E56E4E01C67E39E9B1E'
    'experiments/pay-isolation/validate-workflow-index.ps1' = 'EC1533DF220A9B3C9E4267FE8AA5C5B8285E47B56CC858637D00654753C04397'
    'experiments/pay-isolation/schema-copy.cjs' = 'D150FB1B68117EBFA9214BFF86F4AC5DE074FB46B4C13C34CBC1CE69C0161C0F'
    'experiments/pay-isolation/schema-inventory.sql' = '930D886E882C92F9BDB47B1C10F1697346A270B6EF0EF88C2F6821DDAD10D788'
    'experiments/pay-isolation/workflow-index-evidence.sql' = '687EBDBB1750B59ADBC28EA7C06B74DBA2767EFADB0F35D74D1288F50267EAD7'
    'experiments/pay-isolation/capture-real.cjs' = 'B19ECBACE87CC7C0C421253FEAA08689655BC7885B12735780A841F5D46B8616'
    'experiments/pay-isolation/capture-roles.cjs' = '4ED73E36AD772597462A428FAF272C88FB632A6BF82FBCBF5D78DD5C9A2D8614'
    'experiments/pay-isolation/capture-durable.sql' = '40F8A30F262653A8174F8156226FBC7F23E2E79E93285813F30A38720B2307A1'
    'experiments/pay-isolation/dependencies.Dockerfile' = '67E85B9C7F80FF60E214098F5546E40A6D48CF067DD4BCE55E7FCBF9CE706F86'
    'experiments/pay-isolation/validate-a2-reusable.ps1' = 'B93A6BFA4BFE785120A0DED84B95BAD6ECA50CB5177C0C327180F8F0D5B2F6AD'
    'experiments/pay-isolation/medusa-isolated.cjs' = 'A3795EA07C5CE7D270A03F70BCD12C1676AC97EFC779116BA7F98971097C0215'
    'experiments/pay-isolation/medusa-isolated-cleanup.cjs' = '43E1CD821CC841B442ACDECA69C0E1DE9C46A07733E8D3EC24BE39B7E7A14DAB'
    'experiments/pay-isolation/medusa-isolated-runtime.cjs' = 'A618BB26DDE2C594DB9F657D5257B8146DAED563B41755DBD9AEDE700DF63DA4'
    'experiments/pay-isolation/medusa-isolated-config.cjs' = 'D12EB966BA54DFE41172B2999108B3BE7D0D91CB785165FAEC6A2B3CB957DCFE'
    'experiments/pay-isolation/migration-proof.cjs' = '1C65A494F2CDE27E5768BD1355DECBFBF02967400CCBAB6A4F481A944696FAE9'
    'experiments/pay-isolation/migration-source-lock.json' = 'A628A9639A50DAE2B5510E9DE1FBD0C3EA3AA7529D69936CBA29E2D1E4E855D0'
    'experiments/pay-isolation/pay01-compensation.cjs' = '11491B1879B2572EDACFA5DAE432999275EF4D554558B04B26AC87709C406906'
    'experiments/pay-isolation/pay01-workflow.cjs' = '0FFA6D0F377F65CE6B6FFEC51A94735CB3C78FEB3D76AC8B58DF1832E84A65AB'
    'experiments/pay-isolation/pay01-event-handler.cjs' = 'C4915974930768067838E22FA0C089A501131E5CC5D676B60431B4E2DB8B8C77'
    'experiments/pay-isolation/pay01-signed-webhook.cjs' = '98B25C95EEB3A79A1880654AF8108C9D121DC75D642EEBA729B6173ACF2C4B93'
    'experiments/pay-isolation/pay02-native.cjs' = '1256148A83161BE6844AA95716A8D92B098D9CC419D600BA136A52029DB1142E'
    'experiments/pay-isolation/schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48/schema.dump' = 'A3664E8B316199059CDD92E4387DC429396AC6226DF583100A649C950F424FB2'
    'experiments/pay-isolation/schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48/review.sql' = 'BE4E617E6CFDF6340946FE79958097635A7EE6857C8E813EBDC889A8E5FD00BE'
    'experiments/pay-isolation/schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48/manifest.json' = 'C4B46B105B3B65ECE6B6FA689FB7D405B4585C09010CB0F2E78700536272A1CE'
    'experiments/pay-isolation/schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48/source-inventory.json' = '5B8EB1384A7A4C9A960A8527CF345061530B33C18539CEE016EF5EA2A3F48650'
    'experiments/pay-isolation/schema-artifacts/412d8ae9-ac22-4bab-a691-7d7cc7d25b48/toc.txt' = 'C56C2D9019B3D18707692D7AE766750DAEA628FDF7087E8EE5F0E8F4D6DB5FC3'
    'medusa/package-lock.json' = 'DB5DBF28660C9E894B3F6CB3947F5787FC9E24E30FD7B6F41DAD18783BF55525'
    'medusa/apps/backend/src/modules/stripe-reconciliation/refund-recovery.ts' = '2798CC6C67397254F86BFB6E730D9491E68363A81C5056CA2A4A2C799D04C638'
    'medusa/apps/backend/src/modules/stripe-reconciliation/cart-compensation.ts' = 'A478218F2BD406484AFC7EF9A4EB29EA2ACB2308D69E4CABA820D39FC15B6E5D'
    'medusa/apps/backend/src/modules/stripe-reconciliation/cart-lock.ts' = 'D1419003401E0BC4A0BA408B9A95515D40B1A786B5181AF870D48D89C306F6BE'
    'medusa/apps/backend/src/modules/stripe-reconciliation/complete-cart.ts' = 'C6D8EFAA9AA55CED7403EBE78AE7BC08793FEC48A0CAAA5F1A31F1F19A7B8248'
    'medusa/apps/backend/src/utils/cart-inventory-availability.ts' = '0E5A0AD94B16D0DD2EAC283928F8D844F62EF6DEE1785F25EA4BCEB7195E4A29'
    'medusa/apps/backend/src/workflows/hooks/validate-complete-cart-inventory.ts' = '59FEE0B33760DBBD12BCE89262E3D8FE4C15EC16A9E2D3B59E38EC74C18E6B60'
    'medusa/apps/backend/src/api/hooks/stripe-checkout/route.ts' = 'BDF862EEA2C283ADB31B622DBE7332AAFAD4E829DEA897CCC1F4FB0CC1055FB1'
    'medusa/apps/backend/src/modules/stripe-checkout/service.ts' = '9173AEC51BA57B428748C3B338EB26D718D9EC99B2D2D7A2F9C270ED6DC9B6D5'
    'medusa/apps/backend/src/modules/stripe-reconciliation/prepared-migrations/Migration20261107000000.js' = 'EB4160CD9030BB6D4B9595941305918A732A189850E0F77873EE55D92588B11C'
    'medusa/apps/backend/src/modules/stripe-reconciliation/prepared-migrations/Migration20261108000000.js' = '3FD6A3B7EA567860751725081302210FA4FA364D231F42CC701B7549DF8322AA'
    'medusa/apps/backend/src/modules/stripe-reconciliation/prepared-migrations/refund-recovery.sql' = '38417BBD5AB0EF5068CEEB6F200434301B3AFFC201E8EA68BFDC7FDAF74D3F88'
    'medusa/apps/backend/src/modules/stripe-reconciliation/prepared-migrations/capture-r63.sql' = '40F8A30F262653A8174F8156226FBC7F23E2E79E93285813F30A38720B2307A1'
}
function Assert-PhysicalPath([string]$Path) {
    while ($Path) {
        $item = Get-Item -Force -LiteralPath $Path
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Redirected installation path: $Path" }
        $Path = [IO.Path]::GetDirectoryName($Path)
    }
}
if ($Install) {
    # The operator provisions a private parent directory before installation.
    Assert-PhysicalPath $parent
    $directory = Get-Item -LiteralPath $parent
    if (-not $directory.PSIsContainer -or ($directory.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Unsafe installation parent.' }
}
foreach ($name in $pins.Keys) {
    $file = Join-Path $source $name
    if ($Install) { Assert-PhysicalPath $file }
    if ((Get-FileHash -LiteralPath $file).Hash -cne $pins[$name]) { throw "Source mismatch: $name" }
}
if ($Install) {
    New-Item -ItemType Directory -Path $target -ErrorAction Stop | Out-Null
    foreach ($name in $pins.Keys) {
        $file = Join-Path $source $name
        $copy = Join-Path $target $name
        [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($copy)) | Out-Null
        Assert-PhysicalPath ([IO.Path]::GetDirectoryName($copy))
        $bytes = [IO.File]::ReadAllBytes($file)
        $stream = [IO.File]::Open($copy, 'CreateNew', 'Write', 'None')
        try { $stream.Write($bytes, 0, $bytes.Length) } finally { $stream.Dispose() }
        if ((Get-FileHash -LiteralPath $copy).Hash -cne $pins[$name]) { throw "Copy mismatch: $name" }
    }
}
Write-Output "BASELINE_FILES_VERIFIED=$($pins.Count)"
