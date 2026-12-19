@echo off
setlocal
cd /d "%~dp0"
echo CMA ACADEMIA - local setup
if exist ".venv\Scripts\python.exe" goto install
py -3.12 -V >nul 2>&1
if not errorlevel 1 (
  py -3.12 -m venv .venv
  goto install
)
python -c "import sys; sys.exit(sys.version_info < (3, 11))" >nul 2>&1
if errorlevel 1 goto missing
python -m venv .venv
:install
if not exist ".venv\Scripts\python.exe" goto failed
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r requirements.txt
if errorlevel 1 goto failed
if not exist ".env" copy /y ".env.example" ".env" >nul
".venv\Scripts\python.exe" -c "from academia import create_app; create_app()"
if errorlevel 1 goto failed
echo Ready. Double-click start.bat to open CMA ACADEMIA.
echo To enable AI tutors, follow the Ollama steps in README.md.
pause
exit /b 0
:missing
echo Install Python 3.12 64-bit from python.org and select Add python.exe to PATH.
echo Then close this window and run setup.bat again.
pause
exit /b 1
:failed
echo Setup failed. Read the error above. Check internet access and folder permissions.
pause
exit /b 1
