@echo off
rem Builds the version friends open into dist\online. Publishes nothing.
setlocal
cd /d "%~dp0"
set "PATH=%CD%\.npm\runtime\node_modules\node-win-x64\bin;%PATH%"
set "EXPO_HOME=%CD%\.expo"
set "EXPO_NO_TELEMETRY=1"
set "EXPO_OFFLINE=1"
set "GOAL_SYSTEM_FONTS=1"
set "GOAL_BASE=/goal-app-draft"
set "EXPO_PUBLIC_FONTSHARE=1"
node node_modules/expo/bin/cli export -p web --max-workers 2 --output-dir dist/online
if errorlevel 1 exit /b 1
node scripts/finish-online.mjs dist/online
if errorlevel 1 exit /b 1
