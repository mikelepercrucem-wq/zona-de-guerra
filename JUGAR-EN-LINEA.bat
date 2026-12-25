@echo off
title Zona de Guerra - en linea
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Falta instalar Node.js. Descargalo gratis en https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules call npm install
node jugar-en-linea.js
pause
