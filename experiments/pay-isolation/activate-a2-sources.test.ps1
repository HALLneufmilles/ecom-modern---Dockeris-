$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
# Load only the inventory function, never execute the activation script.
$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'activate-a2-local.ps1'),[ref]$tokens,[ref]$errors)
if ($errors.Count) { throw 'Activation syntax failed.' }
$function=@($ast.FindAll({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Get-A2SourceFiles'},$true))
if ($function.Count -ne 1) { throw 'Expected one source inventory function.' }
. ([scriptblock]::Create($function[0].Extent.Text))
$temp=[IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$name='a2-source-test-'+[Guid]::NewGuid().ToString('N')
$root=Join-Path $temp $name
try {
    foreach ($file in @('route.ts','nested/service.ts','nested/runtime.cjs','runtime.test.cjs','.env','.env.local','fixture.key','image.png','route.spec.ts','service-account.json',
        'node_modules/dependency.js','nested/node_modules/dependency.js','__tests__/fixture.ts','.medusa/generated.js','.git/config.json')) {
        $target=Join-Path $root $file
        [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target)) | Out-Null
        [IO.File]::WriteAllText($target,'fiction')
    }
    $selected=@(Get-A2SourceFiles $root | Sort-Object)
    $expected=@((Join-Path $root 'nested/runtime.cjs'),(Join-Path $root 'nested/service.ts'),(Join-Path $root 'route.ts') | Sort-Object)
    if (($selected -join "`n") -cne ($expected -join "`n")) { throw 'Unexpected source selection.' }
    Write-Output 'A2_NATIVE_SOURCE_INVENTORY=SUCCESS'
} finally {
    $resolved=[IO.Path]::GetFullPath($root)
    if ($resolved -cne (Join-Path $temp $name) -or -not $resolved.StartsWith($temp,[StringComparison]::OrdinalIgnoreCase)) { throw 'Test cleanup path mismatch.' }
    if (Test-Path -LiteralPath $resolved) { Remove-Item -LiteralPath $resolved -Recurse -Force }
}
