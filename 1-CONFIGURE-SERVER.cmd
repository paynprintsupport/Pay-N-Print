@echo off
setlocal
cd /d "%~dp0"
if exist "%~dp0runtime\node.exe" (set "NODE=%~dp0runtime\node.exe") else (set "NODE=node")
"%NODE%" host\prepare-config.mjs || (echo Failed to prepare settings. & pause & exit /b 1)
notepad "%LOCALAPPDATA%\PayNPrint\Server\server.env"
echo Save and close Notepad, then run 2-START-SERVER.cmd.
pause
