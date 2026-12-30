@echo off
setlocal
cd /d "%~dp0"
if exist "%~dp0runtime\node.exe" (set "NODE=%~dp0runtime\node.exe") else (set "NODE=node")
set "PNP_DATA_DIR=%LOCALAPPDATA%\PayNPrint\Server"
"%NODE%" host\prepare-config.mjs || (echo Failed to prepare settings. & pause & exit /b 1)
"%NODE%" --env-file="%PNP_DATA_DIR%\server.env" host\server.mjs
echo Server stopped. Check the message above.
pause
