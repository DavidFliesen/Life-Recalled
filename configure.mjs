import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {createInterface} from 'node:readline/promises'
import {randomBytes} from 'node:crypto'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const rl=createInterface({input:process.stdin,output:process.stdout})
try{
 const id=(await rl.question('Paste the Cloudflare D1 database UUID for life-recalled: ')).trim()
 if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))throw Error('Use the database UUID, not the account ID.')
 const config=JSON.parse(readFileSync('wrangler.jsonc','utf8'))
 config.d1_databases[0].database_id=id
 writeFileSync('pilot.json',JSON.stringify(config,null,2))
 if(!existsSync('.pilot-secrets.json')){
  writeFileSync('.pilot-secrets.json',JSON.stringify({VAULT_KEY:randomBytes(32).toString('hex'),CREATE_CODE:randomBytes(16).toString('hex')},null,2),{flag:'wx',mode:0o600})
  console.log('Created .pilot-secrets.json locally. Back it up privately. Never replace a live vault key.')
 }
 console.log('Ready. Continue with the D1 schema step in SETUP.md.')
}finally{rl.close()}
