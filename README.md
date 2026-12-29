# Life Recalled • free beta
Free beta. No creation code, separate registration or payment. Each organizer chooses Google Drive or Dropbox and connects their own account. Invitees can view, upload and download without a provider login.

**[Start here — deployment and family walkthrough](SETUP.md)**

GitHub Pages serves the introduction at the root. Cloudflare Workers serves web/ plus the API in worker.mjs. D1 stores the index and encrypted grants. The older Python prototype is preserved below for local-only use. Do not mix its setup with 0.2.

---

Release checklist — update web/version.js once, run node test.mjs, then publish GitHub Pages and deploy the Worker. Each footer shows the version shipped on its own host.

## Archived v0.1 instructions

# Life Recalled • private family pilot
## Try it locally
Extract the entire ZIP into a private, persistent folder. Use Python 3.12 with pip and internet for setup. Windows users can run Start-Windows.bat with the Python launcher installed. On Mac, open Terminal in this folder and run bash Start-Mac.command. Keep the terminal open. Stop with Ctrl+C. For later offline launches run launch.py with the virtual environment's Python. The scripts install dependencies locally and open the organizer page. If the browser does not open, use the private URL in the terminal. Never share that URL. Anyone with it controls every page.

Create a memorial, add a few test files, then use Invite family to test in a separate private browser window. Opening another invitation in the same browser changes the active session. Choose Replace link to revoke an invitation. The local URL only works on that computer. Returning visitors can reuse their link after signing out or after seven days. Refresh the collection for new submissions.

Tap a tile to view or download. Check boxes across filters to select. One selection downloads directly. Multiple selections create a ZIP. Clear selection for the entire memorial, including files hidden by filters. ZIP names include numbers to preserve duplicate filenames. Originals are unchanged and can contain location metadata. Only share with trusted people. The invitation allows everyone holding it to read and contribute. There are no individual accounts or moderation tools.

## Dropbox (optional, one organizer for this installation)
1. In https://www.dropbox.com/developers/apps create a scoped Dropbox API application with App folder access. Enable files.content.write and submit permissions.
2. Register the exact redirect URI http://localhost:8000/callback or the hosted HTTPS origin followed by /callback.
3. For the desktop launcher create a private plain text file named dropbox.env beside launch.py with these two lines, replacing the values.

    DBX_KEY=your_app_key
    DBX_SECRET=your_app_secret

4. Restart and select Storage → Connect Dropbox. Approve with the organizer's account. Existing and future files from ALL memorials copy to Apps / your Dropbox app / Life Recalled / memorial ID. Storage shows the ID and pending count. Copies use unique prefixes. Reopen Storage to check progress. Retry after network or capacity issues. Keep the server running during transfer.
5. Disconnect forgets the local token. Also revoke access in Dropbox settings. Existing copies remain. Connecting another account will copy all originals there. No importing, two-way sync, custom existing folder, or Google Drive connection in this build. OAuth and transfers were tested with mocks only. Test a real upload before relying on it.

## Hosting for family use
Use one private server per organizer. The launchers are local only. For a hosted pilot use a persistent server with Python 3.12. Install requirements.txt in a virtual environment. Set ORIGIN to the exact public HTTPS address without trailing slash, DATA to a private persistent directory outside public, and DBX_KEY and DBX_SECRET in the server secret settings. Run from this directory behind an HTTPS reverse proxy on the same host at the domain root.

    python -m uvicorn server:app --host 127.0.0.1 --port 8000 --workers 1 --no-access-log

Only expose the HTTPS proxy. Allow upload bodies slightly above the item limit, long ZIP timeouts and byte ranges. Apply rate limits, disable query-string logging, restrict startup logs and protect the disk and backups with encryption. The owner link is printed at startup. The data folder holds the owner key, original files, thumbnails, SQLite index, invitations and a Dropbox refresh token in plaintext. Never put this folder or dropbox.env into a repository. Back up the entire directory while stopped and test restoration. Dropbox copies alone cannot restore the database.

Default ITEM_MB=100 (maximum 140), TOTAL_MB=2000 per memorial, decimal units. Change environment variables before startup. Allow extra space for previews and a full temporary ZIP per simultaneous download. Monitor free space across all pages. No automatic deletion. Files remain until the operator removes them. Dropbox capacity is separate. Before public use add verified media validation, malware screening, organizer removal and consent controls, retention policies and abuse protection. Current extension checks are for a trusted pilot only.

On iPad or iPhone open the hosted address in Safari and use Share → Add to Home Screen. If installation opens without a session, reopen the private invitation in the browser. The app shell caches only branding and static UI. Gallery access requires the server. Formats include JPG, PNG, GIF, WebP, HEIC/HEIF, MP4, MOV, WebM, M4V, MP3, M4A, WAV, AAC, OGG and FLAC. Browser preview support varies. HEIC and some phone video codecs may require downloading. No transcoding, upscaling or tribute editor yet.

## Verification
Run python test_server.py in the environment. The test uses an isolated directory and mocked Dropbox. For device acceptance check upload, playback, checkbox selection, ZIP extraction, guest link revocation and home-screen launch on real devices. Browser and live Dropbox verification are outstanding.

