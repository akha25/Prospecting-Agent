param([string]$Destination)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $root 'chrome-extension-standalone'
if (-not $Destination) {
    $manifest = Get-Content -LiteralPath (Join-Path $source 'manifest.json') -Raw | ConvertFrom-Json
    $Destination = Join-Path $root "releases\prospectx-standalone-$($manifest.version).zip"
}
$Destination = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Destination)
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Destination) | Out-Null
Compress-Archive -Path (Join-Path $source '*') -DestinationPath $Destination -Force
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($Destination)
try {
    $required = @('manifest.json', 'index.html', 'style.css', 'app.mjs', 'engine.mjs', 'catalog.mjs', 'background.js', 'catalog/universities.json', 'catalog/seeds.json', 'catalog/HIPO-LICENSE.txt', 'catalog/README.txt', 'icons/icon16.png', 'icons/icon32.png', 'icons/icon48.png', 'icons/icon128.png')
    $names = $zip.Entries | ForEach-Object { $_.FullName.Replace('\', '/') }
    foreach ($entry in $required) {
        if ($entry -notin $names) { throw "Missing extension package entry $entry." }
    }
} finally {
    $zip.Dispose()
}
Get-Item -LiteralPath $Destination
