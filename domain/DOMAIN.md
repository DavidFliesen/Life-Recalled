# Life Recalled custom address

Keep the existing life-recalled Worker, D1, secrets and Git integration. Leave workers.dev available for existing links. No Windows scripts are required.

1. Add https://liferecalled.arteziq.com/api/callback to the existing Google web client's authorized redirect URIs. Keep the original callback. Add the same URI to Dropbox when enabled.
2. Create a separate Cloudflare Pages project in the same account via Git integration. Select DavidFliesen/Life-Recalled, branch main, name arteziq-liferecalled, root domain (the repository folder), framework None, build command node --check site/_worker.js and output site. Disable preview builds. The domain/wrangler.toml file configures GALLERY to call life-recalled. Do not upload credentials to Pages.
3. Check https://arteziq-liferecalled.pages.dev/api/status for ready and google true before changing DNS. The home page on pages.dev intentionally shows only a setup message.
4. In Pages > Custom domains add liferecalled.arteziq.com. Copy the production pages.dev target. In Porkbun remove only the liferecalled URL forward. Check for a leftover ALIAS created by that forward and remove only that conflicting record. Create CNAME host liferecalled pointing at the production target, TTL 600. Leave nameservers and all other records alone.
5. Complete verification in Pages. Wait for Active and HTTPS. Test https://liferecalled.arteziq.com/api/status in a fresh private browser window to avoid the old cached 301. Test Google login, a disposable upload and a guest invitation in another browser. Keep organizer links private. Reinstall the PWA from the branded address.
6. After verification change appOrigin in site.js for the GitHub Pages introduction. To roll back DNS remove only the new CNAME and restore the prior forward to https://life-recalled.dfliesen.workers.dev/ if necessary.
