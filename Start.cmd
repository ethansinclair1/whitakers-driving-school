@echo off
cd /d "%~dp0"
for /f "delims=" %%D in ('powershell -NoProfile -Command "[Environment]::GetFolderPath('Desktop')"') do set "SCHOOL_CSV=%%D\Whitakers-Leeds.csv"
start "" http://127.0.0.1:8765
python app.py
pause
