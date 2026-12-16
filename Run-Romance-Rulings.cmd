@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if /i "%~1"=="--plan" (
  call Run-Romance-Browser.cmd --plan --rulings
  exit /b
)
call Run-Romance-Browser.cmd --run --rulings
set "RESULT=%ERRORLEVEL%"
pause
exit /b %RESULT%
