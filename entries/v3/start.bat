@echo off
setlocal
cd /d "%~dp0"
if exist "%LocalAppData%\Programs\Python\Python313\python.exe" (
  "%LocalAppData%\Programs\Python\Python313\python.exe" server.py
  goto end
)
where py >nul 2>nul
if not errorlevel 1 (
  py -3 -c "import sys;assert sys.version_info >= (3,10)" >nul 2>nul
  if not errorlevel 1 (
    py -3 server.py
    goto end
  )
)
where python >nul 2>nul
if not errorlevel 1 (
  python server.py
  goto end
)
echo Python 3.10+ is required. Download: https://www.python.org/downloads/
echo Install Python, enable PATH, then run this file again.
:end
pause
