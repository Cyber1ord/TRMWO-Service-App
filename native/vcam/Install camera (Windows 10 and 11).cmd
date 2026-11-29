@echo off
title Revival Studio Camera - install
rem Installs the "Revival Studio Camera" (works on Windows 10 and 11, 64-bit).
rem It asks for administrator permission once.
net session >nul 2>&1
if errorlevel 1 (
  echo Asking for administrator permission...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
set "DEST=%ProgramFiles%\Revival Studio Camera"
echo Installing into "%DEST%" ...
if not exist "%DEST%" mkdir "%DEST%"
copy /y "%~dp0rsvcam-dshow.dll" "%DEST%\" >nul
if errorlevel 1 (
  echo.
  echo ERROR: could not copy rsvcam-dshow.dll. Is it in the same folder as this file?
  pause
  exit /b 1
)
powershell -NoProfile -Command "Unblock-File -Path '%DEST%\rsvcam-dshow.dll'" >nul 2>&1
regsvr32 /s "%DEST%\rsvcam-dshow.dll"
if errorlevel 1 (
  echo.
  echo ERROR: Windows could not register the camera ^(regsvr32 error %errorlevel%^).
  echo Please send a photo of this window.
  pause
  exit /b 1
)
echo.
echo DONE. "Revival Studio Camera" is installed.
echo.
echo Next: open rsvcam-receiver.exe (icon near the clock), choose the NDI source,
echo then close and reopen Zoom / Teams / Chrome and pick "Revival Studio Camera".
echo.
pause
