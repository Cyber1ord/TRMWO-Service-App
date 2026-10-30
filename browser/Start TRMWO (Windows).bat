@echo off
title TRMWO Service App - stream helper
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js is not installed.
  echo  Download the LTS version from https://nodejs.org , install it, then run this file again.
  echo.
  pause
  exit /b 1
)
start "" "http://localhost:8090"
node stream-helper.js
pause
