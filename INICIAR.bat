@echo off
title Zona de Guerra
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Falta instalar Node.js. Descargalo gratis en https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules call npm install
start "" http://localhost:3000
node server.js
pause
