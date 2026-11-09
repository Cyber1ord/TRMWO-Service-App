@echo off
title TRMWO Podcast Recorder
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
set "URL=http://localhost:8190"
set "BR="
for %%P in ("%ProgramFiles%\Google\Chrome\Application\chrome.exe" "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" "%LocalAppData%\Google\Chrome\Application\chrome.exe" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe") do (
  if not defined BR if exist %%P set "BR=%%~P"
)
rem start the helper (it restarts itself if it ever stops) unless it is already running
netstat -ano | findstr ":8190 " | findstr LISTENING >nul
if errorlevel 1 start "TRMWO Podcast helper" /min "%~dp0run-helper.bat"
ping -n 4 127.0.0.1 >nul
if defined BR (
  start "" "%BR%" --app=%URL% --window-size=1500,900
) else (
  echo  Chrome or Edge was not found, so the app opens in your normal browser.
  start "" %URL%
)
exit /b 0
