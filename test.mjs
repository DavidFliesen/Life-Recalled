import {DatabaseSync} from 'node:sqlite'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import worker from './worker.mjs'
import {archive} from './web/zip.js'
const db=new DatabaseSync(':memory:')
db.exec(readFileSync('schema.sql','utf8'))
const env={DB:{prepare(q){
 const st=db.prepare(q);let params=[]
 return {bind(...a){params=a;return this},first(){return st.get(...params)},all(){return {results:st.all(...params)}},run(){return st.run(...params)}}
},batch(list){list.forEach(x=>x.run())}},GOOGLE_ID:'a',GOOGLE_SECRET:'b',DROPBOX_KEY:'c',DROPBOX_SECRET:'d',CREATE_CODE:'x'.repeat(20),VAULT_KEY:'v'.repeat(50)}
globalThis.FixedLengthStream=class extends TransformStream{constructor(){super()}}
const origin='https://pilot.example'
const ok=x=>Response.json(x)
let folder,content
globalThis.fetch=async (url,opt)=>{
 if(url.endsWith('/token'))return ok({access_token:'access',refresh_token:'private-refresh'})
 if(url.endsWith('create_folder_v2')){
  folder=JSON.parse(opt.body).path.toLowerCase();return ok({metadata:{id:'id:test'}})
 }
 if(url.endsWith('get_metadata'))return ok({id:'id:test',path_lower:folder})
 if(url.includes('uploadType=resumable'))return new Response(null,{headers:{location:'https://www.googleapis.com/send'}})
 if(url.endsWith('/send')||url.endsWith('/upload')){
  content=await new Response(opt.body).text()
  return ok({id:'file'})
 }
 if(url.endsWith('/download')||url.endsWith('alt=media'))return new Response(content)
 if(url.endsWith('/files'))return ok({id:'gfolder'})
 throw Error(url)
}
async function call(path,key,body,headers={}){
 const req=new Request(origin+'/api/'+path,{method:body?'POST':'GET',headers:{origin,Authorization:'Bearer '+key,...headers},body})
 return worker.fetch(req,env,{waitUntil(){}})
}
const post=(path,key,x={})=>call(path,key,JSON.stringify(x),{'Content-Length':String(JSON.stringify(x).length)})
assert.equal((await post('new',null,{code:'bad'})).status,403)
let previous
for(const provider of ['google','dropbox']){
 const {owner}=await (await post('new',null,{name:'Test',dates:'',provider,code:env.CREATE_CODE})).json()
 const res=await post('connect',owner)
 const cookie=res.headers.get('set-cookie').split(';')[0]
 const state=new URL((await res.json()).url).searchParams.get('state')
 const cb='callback?code=demo&state='+state
 assert.equal((await call(cb)).status,400)
 assert.equal((await call(cb,null,null,{cookie})).headers.get('location'),origin+'/?storage=connected')
 assert.equal((await call(cb,null,null,{cookie})).status,400)
 const {guest}=await (await post('invite',owner)).json()
 assert.equal((await post('connect',guest)).status,403)
 assert.equal((await post('disconnect',guest)).status,403)
 assert.equal((await post('invite',guest)).status,403)
 assert.equal((await call('upload?name=t.html',guest,'x',{'Content-Length':'1'})).status,415)
 assert.equal((await call('upload?name=t.jpg',guest,'x',{'Content-Length':'80000000'})).status,413)
 for(const ext of ['jpg','mp4','wav']){
  const r=await call('upload?name=test.'+ext,guest,'memory',{'Content-Length':'6'})
  assert.equal(r.status,200)
  const {id}=await r.json()
  assert.equal(await (await call('file?id='+id,owner)).text(),'memory')
  if(previous)assert.equal((await call('file?id='+previous,guest)).status,404)
  if(ext==='wav')previous=id
 }
 assert.equal((await (await call('page',guest)).json()).items.length,3)
 await post('invite',owner)
 assert.equal((await call('page',guest)).status,403)
 assert(!db.prepare('SELECT credential FROM memorials WHERE provider=?').get(provider).credential.includes('private-refresh'))
}
const zip=await archive([{name:'test.png'},{name:'test.png'}],()=>new Blob(['original']))
assert.equal(zip.size>200,true)
if(process.argv[2])writeFileSync(process.argv[2],new Uint8Array(await zip.arrayBuffer()))
console.log('PASS · both simulated providers, OAuth state, uploads, downloads, tenant boundaries, revocation, ZIP')
