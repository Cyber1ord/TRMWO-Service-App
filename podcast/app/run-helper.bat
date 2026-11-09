@echo off
title TRMWO Podcast Recorder - helper (keep this window open)
cd /d "%~dp0"
:loop
node stream-helper.js
echo.
echo  The helper stopped. Starting it again in 2 seconds... (close this window to stop it for good)
ping -n 3 127.0.0.1 >nul
goto loop
