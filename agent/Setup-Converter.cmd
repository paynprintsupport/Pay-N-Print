@echo off
setlocal
cd /d "%~dp0"
echo PayNPrint ATM - local document converter
echo Install LibreOffice from https://www.libreoffice.org/download/ and Python 3.11 or newer.
echo Run this setup as a standard Windows account, not administrator.
py -3 -m pip install --user "PyMuPDF==1.26.5" "Pillow==12.0.0"
if errorlevel 1 exit /b 1
echo Check libreoffice path in station.json. Use non-sensitive sample files for pilot only.
pause
