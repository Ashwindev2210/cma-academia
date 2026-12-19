@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Please run setup.bat first.
  pause
  exit /b 1
)
set "OPEN_BROWSER=1"
echo Starting CMA ACADEMIA on this computer.
echo Leave this window open. Press Ctrl+C here to stop.
".venv\Scripts\python.exe" app.py
if errorlevel 1 (
  echo Could not start. Check the error above or run setup.bat again.
  pause
  exit /b 1
)
