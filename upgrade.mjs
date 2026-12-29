// Operator-only upgrade. Do not read or replace any secret file.
import {readFileSync,existsSync,writeFileSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {homedir} from 'node:os'
import {fileURLToPath} from 'node:url'
process.chdir(dirname(fileURLToPath(import.meta.url)))
const paths=[
 process.argv[2], 'pilot.json',join(homedir(),'Desktop','Life-Recalled-main','pilot.json'),
 process.env.OneDrive && join(process.env.OneDrive,'Desktop','Life-Recalled-main','pilot.json')
].filter(Boolean)
const path=paths.find(p=>existsSync(p))
if(!path)throw Error('Copy pilot.json from your old Life-Recalled-main folder into this folder and run again.')
const old=JSON.parse(readFileSync(path,'utf8'))
const db=old.d1_databases?.find(x=>x.binding==='DB'&&x.database_name==='life-recalled')
if(old.name!=='life-recalled'||!db||!/^([0-9a-f]{8}-)([0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(db.database_id))
 throw Error('Expected the existing Life Recalled pilot.json. Nothing deployed.')
const config=JSON.parse(readFileSync('wrangler.jsonc','utf8'))
config.d1_databases[0].database_id=db.database_id
writeFileSync('upgrade.json',JSON.stringify(config,null,2))
console.log('Ready to update life-recalled using the existing database. No secrets or database records will be replaced.')
