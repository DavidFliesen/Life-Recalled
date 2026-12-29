// Workers Builds only. Keep production binding details out of source control.
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { VERSION } from './web/version.js'
console.log('Building Life Recalled v' + VERSION + ' from commit ' + (process.env.WORKERS_CI_COMMIT_SHA || 'unknown').slice(0, 7))
const id = process.env.D1_DATABASE_ID?.trim()
if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id || '')) {
  throw Error('Set D1_DATABASE_ID in Workers Builds variables to the life-recalled database UUID.')
}
const config = JSON.parse(readFileSync('wrangler.jsonc','utf8'))
const db = config.d1_databases.find(x => x.binding === 'DB' && x.database_name === 'life-recalled')
if (!db || config.name !== 'life-recalled') throw Error('Unexpected Worker or database binding')
for (const f of ['worker.mjs','web/app.js','web/brand.js','web/sw.js','web/zip.js']) {
  execFileSync(process.execPath, ['--check', f], {stdio:'inherit'})
}
execFileSync(process.execPath, ['test.mjs'], {stdio:'inherit'})
db.database_id = id
writeFileSync('upgrade.json', JSON.stringify(config,null,2))
console.log('Validated Life Recalled v' + VERSION + ' for Workers Builds.')
