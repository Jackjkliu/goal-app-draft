@echo off
cd /d "%~dp0"
setlocal
set "PATH=%CD%\.npm\runtime\node_modules\node-win-x64\bin;%PATH%"
set "EXPO_NO_TELEMETRY=1"
set "EXPO_HOME=%CD%\.expo"
node node_modules/expo/bin/cli start --offline --port 8082
