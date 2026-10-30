@echo off
title Build the TRMWO Service App installer
cd /d "%~dp0"
echo.
echo  This makes the Windows installer for TRMWO Service App.
echo  It needs the internet the first time (about 150 MB of downloads) and takes a few minutes.
echo.
set "V="
set /p V=Version number (press Enter for 1.0.0):
if "%V%"=="" set V=1.0.0
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build.ps1" -Version %V%
if errorlevel 1 (
  echo.
  echo  The build stopped. The red message above says why.
) else (
  echo.
  echo  The installer is in the "dist" folder.
  start "" "%~dp0dist"
)
echo.
pause
