@echo off
setlocal
cd /d "%~dp0"
echo PayNPrint ATM - printer completion logging
echo Run this setup once as administrator. No documents will be printed.
wevtutil sl Microsoft-Windows-PrintService/Operational /e:true
if errorlevel 1 (
  echo Failed to enable log. Use Run as administrator.
  pause
  exit /b 1
)
echo.
echo Configure station.json with your exact printer and SumatraPDF executable path.
echo The paired station.json is downloaded from the shop dashboard.
powershell -NoProfile -Command "Get-Printer | Select-Object Name,PrinterStatus | Format-Table -AutoSize"
echo.
echo Then run Start-Agent.cmd.
pause
