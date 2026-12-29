@echo off
REM Runs Bloom in this window, to see any messages. Normally Windows starts it by itself.
cd /d "%~dp0"
node server.js
pause
