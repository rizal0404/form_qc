@echo off
set "SCRIPT_DIR=%~dp0"
cd /d "%SCRIPT_DIR%.."
echo [%DATE% %TIME%] Starting Neon View Refresh... >> "scripts\logs\refresh_neon.log"
python "scripts\refresh_neon_views.py" >> "scripts\logs\refresh_neon.log" 2>&1
echo [%DATE% %TIME%] Finished Neon View Refresh. >> "scripts\logs\refresh_neon.log"
