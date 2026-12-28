@echo off
setlocal
cd /d "%~dp0"
set "PATH=%CD%\.npm\runtime\node_modules\node-win-x64\bin;%PATH%"
set "EXPO_HOME=%CD%\.expo"
set "EXPO_NO_TELEMETRY=1"
set "EXPO_OFFLINE=1"
set "GOAL_SYSTEM_FONTS=1"
node node_modules/expo/bin/cli export -p web --max-workers 2 --output-dir dist
if errorlevel 1 exit /b 1
if exist "dist\assets\assets\fonts\*.otf" exit /b 1
