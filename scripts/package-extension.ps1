param([string]$Destination)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $root 'chrome-extension'
if (-not $Destination) {
    $Destination = Join-Path $root 'exports\prospectx-chrome.zip'
}
$Destination = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Destination)
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Destination) | Out-Null
Compress-Archive -Path (Join-Path $source '*') -DestinationPath $Destination -Force
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($Destination)
try {
    $required = @('manifest.json', 'popup.html', 'popup.js', 'background.js', 'style.css', 'icons/icon128.png')
    $names = $zip.Entries | ForEach-Object { $_.FullName.Replace('\','/') }
    foreach ($entry in $required) {
        if ($entry -notin $names) { throw "Missing extension package entry $entry." }
    }
} finally {
    $zip.Dispose()
}
Get-Item -LiteralPath $Destination
