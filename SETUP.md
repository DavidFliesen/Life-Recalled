# Life Recalled 0.3 • free beta

## Upgrade from 0.2 or 0.3.x

For the existing Windows deployment extract the new version in a separate folder. Double-click Update-Life-Recalled.cmd. It locates the existing Life-Recalled-main/pilot.json on your Desktop. If it cannot find it, copy just pilot.json into this folder. The helper builds upgrade.json with the existing D1 ID and a new rate-limit binding, runs tests, and deploys through your existing Wrangler session. The launcher opens David’s Worker address on success. No database migration or new secrets are needed. For subsequent deployments use upgrade.json, not the old pilot.json. The previous CREATE_CODE is unused. Preserve the existing vault key. The status endpoint should report the version in web/version.js, ready true and at least one provider enabled. Other operators should deploy to their own accounts and use their own domain.

## New deployment only

Do steps 1–5 once as the app operator. Organizers only need step 6. Start with one provider. Google Drive is a good first test. No family files, invitation links or credentials belong in the repository. Never paste secrets into chat. Use a private, local folder on your Mac or Windows computer.

## 1. Prepare Cloudflare

Install [Node.js 24 LTS](https://nodejs.org/) and sign into [Cloudflare](https://dash.cloudflare.com/). Ensure Workers & Pages has a workers.dev subdomain. Download [the repository ZIP](https://github.com/DavidFliesen/Life-Recalled/archive/refs/heads/main.zip), extract it, then open Terminal or PowerShell inside Life-Recalled-main, the folder containing worker.mjs. Use a **new** Worker and database named life-recalled. If you already have resources with that name, check them before deploying to avoid replacing another project.

Run one command at a time. Approve Wrangler's Cloudflare login in your browser. The create command may offer to edit wrangler.jsonc. Decline that automatic edit, as configure.mjs makes a private local configuration.

```sh
npx wrangler@4 login
npx wrangler@4 d1 create life-recalled
node configure.mjs
```

Paste the database UUID from the command output when prompted. If the database exists, use its ID from D1 in the dashboard and skip creation. The helper generates pilot.json and a private .pilot-secrets.json. **Back up the vault key in a password manager.** On macOS press Command-Shift-period to see hidden files. Never commit or share the secrets file. On a new machine restore the same vault key first. Replacing the vault key prevents access to existing grants.

## 2. Create tables and publish the Worker

```sh
npx wrangler@4 d1 execute life-recalled --remote --file=schema.sql --config pilot.json
npx wrangler@4 deploy --config pilot.json
npx wrangler@4 secret bulk .pilot-secrets.json --config pilot.json
```

Run secret bulk only for a new installation. Subsequent code updates need deploy only unless the schema changes. Copy the HTTPS address ending in workers.dev printed during deployment. Visit that address followed by /api/status. Expect ready true. Both provider flags start false. This endpoint confirms configuration presence only. No secret values appear. Keep request logs private and avoid recording callback URLs, authorization headers and request bodies.

The exact callback for BOTH providers is your Worker address followed by /api/callback. Example only:

```text
https://life-recalled.YOUR-SUBDOMAIN.workers.dev/api/callback
```

Use the production Worker URL, no trailing slash after callback. Never register the GitHub Pages address as the callback. Keep the Worker address stable.

## 3. Google Drive

1. In [Google Cloud Console](https://console.cloud.google.com/) create or select a project and enable the [Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com).
2. In [Google Auth Platform](https://console.cloud.google.com/auth/overview) set up Branding as Life Recalled with your support and developer emails. Choose External under Audience, keep Testing for this pilot and add your Google account under Test users. Add other organizers as test users before they connect. Family contributors do not need to be test users.
3. Data Access → Add or remove scopes → select only https://www.googleapis.com/auth/drive.file for this integration. Do not select full Drive.
4. Clients → Create client → Web application. Add the exact Worker callback under Authorized redirect URIs. Save the client ID and client secret privately.
5. Run both commands and paste each matching value at its private prompt.

```sh
npx wrangler@4 secret put GOOGLE_ID --config pilot.json
npx wrangler@4 secret put GOOGLE_SECRET --config pilot.json
```

With Google External Testing, Drive refresh tokens normally expire after seven days. Reconnect from Manage memorial using the same account. Address Google's publishing requirements before offering longer-term access. Do not rely on testing mode through a service date without checking.

## 4. Dropbox

1. At [Dropbox App Console](https://www.dropbox.com/developers/apps) choose Create app → Scoped access → App folder. Choose an available app name. This is the developer registration, separate from the name of the memorial.
2. On Permissions enable files.metadata.read, files.content.read and files.content.write. Submit changes. In Settings add the exact same Worker callback under OAuth 2 redirect URIs and press Add. Enable additional organizer accounts for development if required.
3. Enter the app key and app secret at the prompts.

```sh
npx wrangler@4 secret put DROPBOX_KEY --config pilot.json
npx wrangler@4 secret put DROPBOX_SECRET --config pilot.json
```

Refresh /api/status. Configured providers should now show true. If permissions change, reconnect. Before a broader release review provider app approval requirements.

## 5. Connect GitHub Pages

Open [site.js in GitHub](https://github.com/DavidFliesen/Life-Recalled/edit/main/site.js). Put only the public Worker origin between the empty quotes on the appOrigin line. Commit to main. No credentials, callback suffix, invitation or private fragment go there. The [Pages site](https://davidfliesen.github.io/Life-Recalled/) will display Open Life Recalled after Pages publishes. You can use the Worker directly from step 2 even before this edit. Add the Worker site to your phone home screen, not the Pages introduction. A fresh standalone session needs the private link again.

## 6. Create a memorial and test on two devices

1. Open the Worker site and enter the person's name and optional dates. Select a cloud provider. Only configured providers appear. No billing, app password or creation code is required.
2. Choose Continue and approve access with the organizer's Google or Dropbox account. The server holds an encrypted temporary draft while authorization is pending. It expires after ten minutes and expired drafts are purged on later authorization attempts. The permanent memorial is created only after the provider confirms folder access.
3. Save your private organizer link in a password manager. It controls the memorial. Use Invite family for relatives. Under Manage memorial you can see the folder name. Google creates it in My Drive. Dropbox uses Apps / your app. Keep the folder and files in place. Only files added through this app enter the index.
4. Upload disposable test media first. Confirm the original in cloud storage. Use Invite family and save that link. Send the SAME family link to contributors, never the management link. Replacing the family link invalidates all older invitations. Anyone with the current link can read, download and contribute without a provider account.
5. Open that link on a second device or private browser. Verify viewing and adding a photo, short video and audio clip. Refresh on the organizer device. Test individual downloads, selected ZIP, full ZIP and link replacement. Check a second memorial with a different organizer. Confirm no shared files or controls. Repeat for both providers before relying on them.
6. Disconnect removes the stored grant and family access. Revoke the grant at the provider if needed. Provider revocation may also affect other memorials using that same account. Original files stay in cloud storage. Reconnect the original account to restore access and generate a new invitation.

## Limits and troubleshooting

- 75 MB per original, 2 GB per memorial, subject to provider capacity. Preview fetches original bytes. Images above 6 MB show a tile until opened. ZIP downloads above 300 MB need desktop Chrome/Edge with the save picker or smaller batches. No offline family media. The gallery needs internet access. HEIC, MOV and some audio codecs depend on device playback support.
- Redirect mismatch means check the exact HTTPS callback, including case and slashes. If the browser loses the return session, reopen the saved management link in a regular browser tab. On mobile avoid signing in through an embedded mail or social browser.
- Storage failure can indicate an expired grant, a changed folder, missing permissions, quota or a network issue. Check the original account before retrying. Interrupted saves can leave an orphan original or an incorrect counter. There is no automatic cloud rescan. Do not move files manually.
- Cloudflare processes media in transit. D1 stores names, dates, filenames, sizes, provider object IDs, hashed access links and encrypted refresh tokens. It does not store media bytes. Back up the database, vault key and original files separately. The app operator controls the server and can access it. This is not end-to-end encryption.
- Private pilot only. Links are bearer credentials. No per-person revocation, recovery, moderation, automatic deletion, malware scanning, rate controls or public signup. Upload formats are checked by extension only. Keep the creation code and invitations within trusted groups. Review privacy, retention, recovery and abuse protection before wider use.
- Run node test.mjs on Node 24 for local simulated checks. It does not contact real cloud accounts. The Python v0.1 files and public/ are legacy, not used by v0.2. Existing data is not automatically migrated.

[Cloudflare D1](https://developers.cloudflare.com/d1/) · [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/) · [Drive permissions](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) · [Dropbox OAuth](https://developers.dropbox.com/oauth-guide)
