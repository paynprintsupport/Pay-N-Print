@echo off
setlocal
cd /d "%~dp0"
py -3 -c "import sys; assert sys.version_info >= (3,11)" >nul 2>&1
if errorlevel 1 (
  echo Python 3.11 or newer is required. Install it from python.org first.
  pause
  exit /b 1
)
py -3 setup_station.py
pause
