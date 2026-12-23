@echo off
title BLOCKBOUND server
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo BLOCKBOUND needs Node.js. Get it at https://nodejs.org , install it, and open this file again.
  pause
  exit /b 1
)
node cloudflare\start.mjs %*
pause
