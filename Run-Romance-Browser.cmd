@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "NODE_EXE="
if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE_EXE for %%N in (node.exe) do set "NODE_EXE=%%~$PATH:N"
if not defined NODE_EXE for /d %%D in ("%ProgramFiles%\WindowsApps\OpenAI.CodexPrimaryRuntime*") do if exist "%%~fD\dependencies\node\bin\node.exe" set "NODE_EXE=%%~fD\dependencies\node\bin\node.exe"
if not defined NODE_EXE for /f "delims=" %%D in ('powershell.exe -NoProfile -NonInteractive -Command "foreach($pkg in (Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' -ErrorAction SilentlyContinue)){ $pkg.InstallLocation }"') do if exist "%%D\dependencies\node\bin\node.exe" set "NODE_EXE=%%D\dependencies\node\bin\node.exe"
if not defined NODE_EXE (
  echo Node.js was not found. No tests started.
  if "%~1"=="" pause
  exit /b 1
)
set "SCOPE="
if /i "%~2"=="--handoff" set "SCOPE=--handoff"
if /i "%~2"=="--rulings" set "SCOPE=--rulings"
if /i "%~2"=="--candidate" set "SCOPE=--candidate"
if /i "%~2"=="--city" set "SCOPE=--city"
if /i "%~1"=="--plan" (
  "%NODE_EXE%" tools\r118-browser.cjs --plan %SCOPE%
  exit /b
)
echo Running Project Romance offline browser tests. No personal browser profile is used.
"%NODE_EXE%" tools\r118-browser.cjs --run %SCOPE%
set "RESULT=%ERRORLEVEL%"
echo Results are in tests\artifacts\accept118 under the batch directory printed above.
if "%~1"=="" pause
exit /b %RESULT%
