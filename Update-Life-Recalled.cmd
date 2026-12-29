@echo off
setlocal
cd /d "%~dp0"
echo Life Recalled free beta - administrator update
node upgrade.mjs
if errorlevel 1 goto failed
node test.mjs
if errorlevel 1 goto failed
call npx --yes wrangler@4.177.0 deploy --config upgrade.json
if errorlevel 1 goto failed
echo Deployment completed. Open the app and check the version in the footer.
start "" "https://life-recalled.dfliesen.workers.dev/"
pause
exit /b 0
:failed
echo Update stopped. Check the message above. Do not post credentials.
pause
exit /b 1
