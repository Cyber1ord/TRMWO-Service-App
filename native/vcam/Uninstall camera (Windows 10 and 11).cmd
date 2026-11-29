@echo off
title Revival Studio Camera - uninstall
net session >nul 2>&1
if errorlevel 1 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
set "DEST=%ProgramFiles%\Revival Studio Camera"
echo Removing the Revival Studio Camera (Windows 10 and 11 type)...
taskkill /f /im rsvcam-receiver.exe >nul 2>&1
if exist "%DEST%\rsvcam-dshow.dll" regsvr32 /u /s "%DEST%\rsvcam-dshow.dll"
rem the DLL may still be in use by a camera app: delete it, or at the next restart
del /f /q "%DEST%\rsvcam-dshow.dll" >nul 2>&1
rmdir "%DEST%" >nul 2>&1
echo.
echo DONE. If an app (Zoom, Chrome...) was open, restart it or the computer once.
echo.
pause
