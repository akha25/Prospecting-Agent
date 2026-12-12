param([switch]$NoBrowser, [string]$PythonPath)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$python = if ($PythonPath) { (Resolve-Path -LiteralPath $PythonPath).Path } else { Join-Path $root '.venv\Scripts\python.exe' }
if (-not (Test-Path -LiteralPath $python)) {
    throw 'Create the Python virtual environment and install requirements first. See README.md.'
}
if (-not (Test-Path -LiteralPath (Join-Path $root 'frontend\dist\index.html'))) {
    throw 'Build the dashboard first. See README.md.'
}

Push-Location $root
try {
    if (-not $NoBrowser) {
        Start-Job -ScriptBlock {
            $url = 'http://127.0.0.1:8765'
            for ($attempt = 0; $attempt -lt 30; $attempt++) {
                try {
                    $health = Invoke-RestMethod "$url/api/health" -TimeoutSec 1
                    if ($health.status -eq 'ready') {
                        Start-Process $url
                        break
                    }
                } catch {}
                Start-Sleep -Seconds 1
            }
        } | Out-Null
    }
    & $python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8765 --no-proxy-headers
    if ($LASTEXITCODE -ne 0) { throw "PROSPECTX stopped with exit code $LASTEXITCODE." }
} finally {
    Pop-Location
}
