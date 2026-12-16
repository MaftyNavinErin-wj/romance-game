@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if /i "%~1"=="--plan" (
  call Run-Romance-Browser.cmd --plan --handoff
  exit /b
)
call Run-Romance-Browser.cmd --run --handoff
set "RESULT=%ERRORLEVEL%"
pause
exit /b %RESULT%
