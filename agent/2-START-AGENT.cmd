@echo off
cd /d "%~dp0"
if not exist station.json (
  echo First run 1-CONNECT-PRINTER.cmd.
  pause
  exit /b 1
)
py -3 station.py
pause
