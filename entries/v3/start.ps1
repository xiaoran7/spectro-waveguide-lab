$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$localPython = Join-Path $env:LOCALAPPDATA 'Programs\Python\Python313\python.exe'
if (Test-Path -LiteralPath $localPython) {
    & $localPython server.py
} elseif (Get-Command py -ErrorAction SilentlyContinue) {
    & py -3 server.py
} elseif (Get-Command python -ErrorAction SilentlyContinue) {
    & python server.py
} else {
    Write-Host 'Python 3.10+ is required: https://www.python.org/downloads/'
    Write-Host 'Install Python with PATH enabled, then run start.bat again.'
}
