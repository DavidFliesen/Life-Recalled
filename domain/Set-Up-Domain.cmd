@echo off
setlocal
cd /d "%~dp0"
echo Create a NEW Cloudflare Pages project in the same account as life-recalled.
echo If the project exists already, close this window and use Deploy-Gateway.cmd after verifying ownership.
call npx --yes wrangler@4.177.0 pages project create arteziq-liferecalled --production-branch main
if errorlevel 1 goto failed
call Deploy-Gateway.cmd
exit /b
:failed
echo Project creation stopped. No DNS changes have been made.
pause
exit /b 1
