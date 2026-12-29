@echo off
setlocal
cd /d "%~dp0"
title PayNPrint Secure Preview Setup
py -3 connect_firebase.py
if errorlevel 1 echo Install Python from https://www.python.org/downloads/windows/ then run again.
echo.
pause
