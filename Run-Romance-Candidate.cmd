@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if /i "%~1"=="--plan" (
  call Run-Romance-Browser.cmd --plan --candidate
  exit /b
)
call Run-Romance-Browser.cmd --run --candidate
set "RESULT=%ERRORLEVEL%"
if "%~1"=="" pause
exit /b %RESULT%
