@echo off
cd /d "%~dp0"
py -3 -m venv .venv && .venv\Scripts\python -m pip install -r requirements.txt && .venv\Scripts\python launch.py
pause
