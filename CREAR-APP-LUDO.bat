@echo off
setlocal
title Crear app de Ludo con Trampas
cd /d "%~dp0app-ludo"
set "JAVA_HOME=%LOCALAPPDATA%\Android\jdk-21"
set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
if not exist "%JAVA_HOME%\bin\java.exe" (
  echo Falta Java 21 en %JAVA_HOME%
  goto error
)
if not exist "%ANDROID_HOME%\licenses" (
  echo Falta el SDK de Android en %ANDROID_HOME%
  goto error
)
if not exist node_modules call npm install
call npx cap sync android
if errorlevel 1 goto error
cd android
call .\gradlew.bat assembleDebug --console=plain
if errorlevel 1 goto error
copy /y "app\build\outputs\apk\debug\app-debug.apk" "%~dp0LudoConTrampas.apk" >nul
if errorlevel 1 goto error
echo.
echo Listo: %~dp0LudoConTrampas.apk
if not "%1"=="auto" pause
exit /b 0
:error
echo.
echo No se pudo crear la app. Revisa los mensajes de arriba.
if not "%1"=="auto" pause
exit /b 1
