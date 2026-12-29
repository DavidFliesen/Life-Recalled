@echo off
setlocal
cd /d "%~dp0"
call npx --yes wrangler@4.177.0 pages deploy site --project-name arteziq-liferecalled --branch main
if errorlevel 1 goto failed
echo Next, add liferecalled.arteziq.com under Custom domains in the Cloudflare Pages dashboard.
echo Follow DOMAIN.md before changing Porkbun DNS.
pause
exit /b 0
:failed
echo Gateway deployment stopped. Check that the life-recalled Worker exists in this account.
pause
exit /b 1
