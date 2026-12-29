# Auto-deploy the existing Life Recalled Worker

In Cloudflare Workers & Pages, select the existing life-recalled Worker. Under Settings → Builds connect DavidFliesen/Life-Recalled. Give the GitHub integration access only to this repository. Use these settings.

| Field | Value |
| --- | --- |
| Production branch | main |
| Root | repository root (default) |
| Build command | `node build-cloudflare.mjs` |
| Deploy command | `npx --yes wrangler@4 deploy --config upgrade.json` |
| Build variable D1_DATABASE_ID | UUID from the existing life-recalled D1 database |
| Non-production branch builds | Off |

Use Node 24 for the build (set NODE_VERSION to 24.14.0 if the build system ignores .node-version). Keep all provider and vault secrets on the existing Worker. Never copy them into GitHub or build variables. Never deploy the placeholder configuration directly. If the connection form starts a build before variables are configured, save the variable and retry the build. The build runs syntax and simulated tests, then generates upgrade.json in the build workspace. No database migrations are run. Review any future schema changes separately.

After the first successful production build check https://life-recalled.dfliesen.workers.dev/api/status against web/version.js. Reload the app to see the new version. GitHub Pages publishes the introduction separately.
