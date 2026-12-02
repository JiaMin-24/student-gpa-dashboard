@echo off
cd /d "%~dp0"
where node >nul 2>nul
if not errorlevel 1 (
  node local.mjs
  goto finished
)
for /d %%D in ("%ProgramFiles%\WindowsApps\OpenAI.CodexPrimaryRuntime.*") do (
  if exist "%%~fD\dependencies\node\bin\node.exe" (
    "%%~fD\dependencies\node\bin\node.exe" local.mjs
    goto finished
  )
)
echo Install Node.js 24 or later and run this launcher again.
:finished
pause
