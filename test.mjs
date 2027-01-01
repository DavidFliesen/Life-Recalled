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
},batch(list){list.forEach(x=>x.run())}},GOOGLE_ID:'a',GOOGLE_SECRET:'b',DROPBOX_KEY:'c',DROPBOX_SECRET:'d',START_LIMIT:{limit:async()=>({success:true})},VAULT_KEY:'v'.repeat(50)}
globalThis.FixedLengthStream=class extends TransformStream{constructor(){super()}}
const origin='https://pilot.example'
const ok=x=>Response.json(x)
let folder,content
const cloudNames=[]
globalThis.fetch=async (url,opt)=>{
 if(url.endsWith('?fields=thumbnailLink'))return ok({thumbnailLink:'https://lh3.googleusercontent.com/preview'})
 if(url.endsWith('/preview')||url.endsWith('/get_thumbnail_v2'))return new Response('preview',{headers:{'Content-Type':'image/jpeg'}})
 if(opt.method==='PATCH' && url.endsWith('/file?fields=trashed'))return ok({trashed:JSON.parse(opt.body).trashed===true})
 if(url.endsWith('/delete_v2') && JSON.parse(opt.body).path==='file')return ok({})
 if(url.endsWith('/token'))return ok({access_token:'access',refresh_token:'private-refresh'})
 if(url.endsWith('create_folder_v2')){
  folder=JSON.parse(opt.body).path.toLowerCase();return ok({metadata:{id:'id:test'}})
 }
 if(url.endsWith('get_metadata'))return ok({id:'id:test',path_lower:folder})
 if(url.includes('uploadType=resumable'))cloudNames.push(JSON.parse(opt.body).name)
 if(url.endsWith('/upload'))cloudNames.push(JSON.parse(opt.headers['Dropbox-API-Arg']).path.split('/').pop())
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
const {VERSION}=await import('./web/version.js')
assert.match(VERSION,/^\d+\.\d+\.\d+$/)
assert.equal((await (await call('status')).json()).version,VERSION)
for(const file of ['index.html','web/index.html']){
 const html=readFileSync(file,'utf8')
 assert.equal(html.match(/id="footVersion"/g)?.length,1)
 assert(html.includes('brand.js') && html.includes('brand.css'))
}
const post=(path,key,x={})=>call(path,key,JSON.stringify(x),{'Content-Length':String(JSON.stringify(x).length)})
const count=()=>db.prepare('SELECT count(*) AS n FROM memorials').get().n
const create=provider=>post('new',null,{name:'Lawrence K. Fliesen',dates:'',provider})
const flow=async res=>{
 const cookie=res.headers.get('set-cookie').split(';')[0]
 const data=await res.json()
 assert(!data.owner)
 const target=new URL(data.url)
 assert.equal(target.searchParams.get('redirect_uri'),origin+'/api/callback')
 return {cookie,cb:'callback?code=demo&state='+target.searchParams.get('state')}
}
assert.equal((await create('fake')).status,400)
env.START_LIMIT.limit=async()=>({success:false})
assert.equal((await create('google')).status,429)
env.START_LIMIT.limit=async()=>({success:true})
const cancel=await flow(await create('google'))
assert.match((await call(cancel.cb.replace('code=demo','error=access_denied'),null,null,{cookie:cancel.cookie})).headers.get('location'),/cancelled$/)
const broken=await flow(await create('dropbox'))
const backup=globalThis.fetch
globalThis.fetch=async()=>new Response('Denied',{status:403})
assert.match((await call(broken.cb,null,null,{cookie:broken.cookie})).headers.get('location'),/failed$/)
globalThis.fetch=backup
assert.equal(count(),0)
const cleanups=[]
let previous
for(const provider of ['google','dropbox']){
 const otherPage=previous
 const before=count()
 const {cookie,cb}=await flow(await create(provider))
 assert.equal(count(),before)
 assert.match((await call(cb)).headers.get('location'),/expired$/)
 const location=(await call(cb,null,null,{cookie})).headers.get('location')
 assert.match(location,/storage=created#[0-9a-f]{64}$/)
 const owner=new URL(location).hash.slice(1)
 assert.equal(count(),before+1)
 assert.match((await call(cb,null,null,{cookie})).headers.get('location'),/expired$/)
 assert.equal(count(),before+1)
 const legacy=(provider==='google'?'a':'b').repeat(64)
 db.prepare('UPDATE memorials SET guest=? WHERE provider=?').run(Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(legacy))).toString('hex'),provider)
 assert.equal((await call('page',legacy)).status,200)
 assert.equal((await (await call('page',owner)).json()).invitation,legacy)
 const {guest}=await (await post('invite',owner)).json()
 assert.equal((await (await call('page',owner)).json()).invitation,guest)
 assert.equal((await (await call('page',guest)).json()).invitation,undefined)
 const drive='test_drive_video'
 assert.equal((await post('video',guest,{drive})).status,403)
 assert.equal((await post('video',owner,{drive:'bad/url'})).status,400)
 assert.equal((await post('video',owner,{drive})).status,200)
 assert.equal((await (await call('page',guest)).json()).drive,drive)
 const extra={slot:2,drive:'second_test_123',title:'Second tribute'}
 assert.equal((await post('video',guest,extra)).status,403)
 assert.equal((await post('video',owner,extra)).status,200)
 const videoPair=await (await call('page',guest)).json()
 assert.equal(videoPair.drive,drive)
 assert.deepEqual(videoPair.secondVideo,{drive:extra.drive,title:extra.title})
 assert.equal((await post('video',owner,{slot:2,drive:''})).status,200)
 assert.equal((await (await call('page',guest)).json()).drive,drive)
 assert.equal((await post('video',owner,{drive:''})).status,200)
 assert.equal((await (await call('page',guest)).json()).drive,'')
 assert.match(guest,/^[A-Za-z0-9_-]{22}$/)
 assert.equal((await call('page',legacy)).status,403)
 if(provider==='google'){
  for(const ownedByMe of [false,true]){
   const find=await flow(await post('find'))
   globalThis.fetch=async url=>url.endsWith('/token')?ok({access_token:'search'}):
    ok({files:[{id:'gfolder',ownedByMe},{id:'other',ownedByMe:true}]})
   const done=await call(find.cb,null,null,{cookie:find.cookie})
   globalThis.fetch=backup
   assert.equal(done.headers.get('location'),origin+'/?storage=found')
   const receipt=done.headers.get('set-cookie').match(/lrfind=[a-f0-9]+/)[0]
   const redeem=()=>call('mine',null,'{}',{cookie:receipt})
   assert.equal((await post('mine',guest)).status,403)
   const found=await (await redeem()).json()
   assert.equal((await redeem()).status,403)
   assert.equal(count(),before+1)
   assert.equal(found.length,ownedByMe?1:0)
   if(ownedByMe){
    assert.equal((await (await call('page',found[0].key)).json()).owner,true)
    assert.equal((await call('page',found[0].key.slice(0,-6)+'aaaaaa')).status,403)
    assert.equal((await (await call('page',guest)).json()).owner,false)
   }
  }
 }
 assert.equal((await post('connect',guest)).status,403)
 assert.equal((await post('disconnect',guest)).status,403)
 assert.equal((await post('invite',guest)).status,403)
 assert.equal((await call('upload?name=t.html',guest,'x',{'Content-Length':'1'})).status,415)
 assert.equal((await call('upload?name=t.jpg',guest,'x',{'Content-Length':'80000000'})).status,413)
 for(const ext of ['jpg','mp4','wav']){
  const r=await call('upload?name=test.'+ext,guest,'memory',{'Content-Length':'6','X-Contributor':'Jane%20Smith'})
  assert.equal(r.status,200)
  const {id}=await r.json()
  assert.equal(await (await call('file?id='+id,owner)).text(),'memory')
  if(previous)assert.equal((await call('file?id='+previous,guest)).status,404)
  if(ext==='wav')previous=id
 }
 assert.equal((await (await call('page',guest)).json()).items.length,3)
 const gallery=async k=>(await (await call('page',k)).json())
 const [photo,,first]=(await gallery(owner)).items
 assert.equal(photo.name,'Lawrence-Fliesen-0001.jpg')
 assert.equal(cloudNames.at(-3),photo.name)
 const move={from:photo.id,to:first.id},remove={item:photo.id}
 const thread='comments?item='+photo.id,mod='moderate?item='+photo.id
 const entry={author:' Jane Smith ',message:' A family trip '}
 for(const author of ['','   ',null,'\u200b'])assert.equal((await post(thread,guest,{...entry,author})).status,400)
 assert.equal((await post(thread,guest,{...entry,message:' '})).status,400)
 assert.equal((await post('comments?item='+first.id,guest,entry)).status,404)
 assert.equal((await post('moderate',guest,{enabled:false})).status,403)
 assert.equal((await post(mod,guest,{enabled:false})).status,403)
 const posted=await (await post(thread,guest,entry)).json()
 assert.equal((await call('activity',guest)).status,403)
 assert.equal((await post('visit',guest,{author:' '})).status,400)
 for(let n=0;n<2;n++)assert.equal((await post('visit',guest,entry)).status,200)
 const stats=(await (await call('activity',owner)).json()).results
 for(const kind of ['comment','visit','upload'])assert.equal(stats.find(x=>x.kind===kind&&x.author==='Jane Smith')?.n,kind==='upload'?3:1)
 assert.equal(posted.entries[0].author,'Jane Smith')
 assert.equal((await call('guestbook',guest)).status,200)
 assert.deepEqual((await (await call('guestbook',guest)).json()).entries,[])
 assert.equal((await post('guestbook',guest,{author:' ',message:'Hi'})).status,400)
 const tribute=(await (await post('guestbook',guest,entry)).json()).entries[0]
 assert.equal(tribute.author,'Jane Smith')
 assert.equal((await post('guestbook',guest,{remove:tribute.id})).status,403)
 assert.equal((await post('guestbook',guest,{enabled:false})).status,403)
 assert.equal((await post('guestbook',owner,{enabled:false})).status,200)
 assert.equal((await post('guestbook',guest,entry)).status,409)
 assert.equal((await (await call('activity',owner)).json()).results.find(x=>x.kind==='tribute').n,1)
 assert.equal((await post('guestbook',owner,{enabled:true})).status,200)
 assert.deepEqual((await (await post('guestbook',owner,{remove:tribute.id})).json()).entries,[])
 const removal={remove:posted.entries[0].id}
 assert.equal((await post(mod,guest,removal)).status,403)
 for(const endpoint of [mod,'moderate']){
  assert.equal((await post(endpoint,owner,{enabled:false})).status,200)
  assert.equal((await post(thread,guest,entry)).status,409)
  assert.equal((await (await call(thread,guest)).json()).entries.length,1)
  assert.equal((await post(endpoint,owner,{enabled:true})).status,200)
 }
 assert.equal((await post(thread,owner,entry)).status,200)
 assert.equal((await (await post(mod,owner,removal)).json()).entries.length,1)
 assert.equal((await gallery(guest)).items.find(x=>x.id===photo.id).commentCount,1)
 assert.equal((await post('delete',guest,remove)).status,403)
 assert.equal((await post('move',guest,move)).status,403)
 assert.equal((await post('delete',owner,{item:first.id})).status,404)
 if(otherPage){
  assert.equal((await post('delete',owner,{item:otherPage})).status,404)
  assert.equal((await post('move',owner,{from:photo.id,to:otherPage})).status,409)
 }
 assert.equal((await post('move',owner,move)).status,200)
 assert.equal((await gallery(guest)).items[2].id,photo.id)
 globalThis.fetch=async(url,opt)=>url.endsWith('/token')?backup(url,opt):new Response(null,{status:403})
 assert.equal((await post('delete',owner,remove)).status,502)
 assert.equal((await gallery(guest)).used,18)
 globalThis.fetch=backup
 assert.equal((await post('delete',owner,remove)).status,200)
 assert.equal(db.prepare('SELECT count(*) n FROM comments WHERE item=?').get(photo.id).n,0)
 assert.equal((await post('delete',owner,remove)).status,404)
 assert.equal((await gallery(guest)).used,12)
 assert.equal((await call('file?id='+photo.id,guest)).status,404)
 const pair=await Promise.all([guest,owner].map(key=>call('upload?name=x.PNG',key,'x',{'Content-Length':'1'})))
 const expected=['Lawrence-Fliesen-0002.png','Lawrence-Fliesen-0003.png']
 assert.deepEqual(cloudNames.slice(-2).sort(),expected)
 const rows=(await gallery(owner)).items
 const photos=await Promise.all(pair.map(async r=>{assert.equal(r.status,200);const {id}=await r.json();return rows.find(x=>x.id===id)}))
 assert.deepEqual(photos.map(x=>x.name).sort(),expected)
 for(const x of photos)assert.equal((await post('delete',owner,{item:x.id})).status,200)
 // Selection order must survive refresh and append after manual sorting.
 const prior=(await gallery(owner)).items.map(x=>x.id)
 const batch=[]
 for(const name of ['Z.heic','A.png','M.jpg']){
  const r=await call('upload?name='+name,guest,'x',{'Content-Length':'1'})
  batch.push((await r.json()).id)
 }
 for(const viewer of [guest,owner])assert.deepEqual((await gallery(viewer)).items.map(x=>x.id),[...prior,...batch])
 assert.equal(await (await call('file?id='+batch[0]+'&preview=1',guest)).text(),'preview')
 const grouped=await post('previews',guest,{ids:batch})
 assert.equal(grouped.status,200)
 assert.match(grouped.headers.get('cache-control'),/no-store/)
 const images=await grouped.formData()
 for(const item of batch)assert.equal(await images.get(item).text(),'preview')
 assert.equal((await post('previews',guest,{ids:[batch[0],'0'.repeat(32)]})).status,404)
 assert.equal((await post('previews',guest,{ids:Array(7).fill(batch[0])})).status,400)
 assert.equal((await post('delete-photos',guest,{ids:batch})).status,403)
 assert.equal((await post('delete-photos',owner,{ids:[batch[0],first.id]})).status,409)
 assert.equal((await post('delete-photos',owner,{ids:Array(7).fill(batch[0])})).status,400)
 assert.equal((await post('delete-photos',owner,{ids:batch})).status,200)
 const replacement=await (await post('invite',owner)).json()
 assert.equal((await call('page',guest)).status,403)
 assert(!db.prepare('SELECT credential FROM memorials WHERE provider=?').get(provider).credential.includes('private-refresh'))
 cleanups.push(async()=>{
 const id=(await gallery(owner)).id
 const destroy=(key,phrase)=>post('remove-memorial',key,{id,phrase})
 const phrase='DELETE '+id.slice(-6).toUpperCase()
 assert.equal((await destroy(replacement.guest,phrase)).status,403)
 assert.equal((await destroy(owner,'DELETE')).status,400)
 assert.equal((await gallery(owner)).items.length,2)
 const files=(await gallery(owner)).items.map(x=>x.id)
 const request={id,phrase,mode:'delete',remaining:files.length,files}
 assert.equal((await post('remove-files',replacement.guest,request)).status,403)
 assert.equal((await post('remove-files',owner,{...request,files:['unknown']})).status,409)
 assert.equal((await post('remove-memorial',owner,request)).status,409)
 globalThis.fetch=async()=>new Response('offline',{status:503})
 assert.equal((await post('remove-files',owner,request)).status,502)
 assert.equal((await gallery(owner)).items.length,2)
 globalThis.fetch=backup
 if(provider==='google'){
  const part={...request,files:files.slice(0,1)}
  assert.equal((await post('remove-files',owner,{...part,remaining:1})).status,409)
  db.prepare('UPDATE memorials SET used=used+1 WHERE id=?').run(id)
  assert.equal((await post('remove-files',owner,part)).status,409)
  db.prepare('UPDATE memorials SET used=used-1 WHERE id=?').run(id)
  assert.equal((await post('remove-files',owner,part)).status,200)
  assert.equal((await gallery(owner)).removing,true)
  assert.equal((await call('page',replacement.guest)).status,409)
  assert.equal((await call('upload?name=x.jpg',owner,'x',{'Content-Length':'1'})).status,409)
  assert.equal((await post('invite',owner)).status,409)
  const resume={...request,files:files.slice(1),remaining:1}
  globalThis.fetch=async()=>new Response('offline',{status:503})
  assert.equal((await post('remove-files',owner,resume)).status,502)
  globalThis.fetch=backup
  assert.equal((await gallery(owner)).items.length,1)
  assert.equal((await post('remove-files',owner,resume)).status,200)
  assert.equal((await gallery(owner)).items.length,0)
  db.prepare('UPDATE memorials SET used=1 WHERE id=?').run(id)
  assert.equal((await post('remove-memorial',owner,request)).status,409)
  db.prepare('UPDATE memorials SET used=0 WHERE id=?').run(id)
  assert.equal((await post('remove-memorial',owner,request)).status,200)
 }else{
  globalThis.fetch=async()=>{throw Error('Keep must never touch cloud files')}
  assert.equal((await destroy(owner,phrase)).status,200)
  globalThis.fetch=backup
 }
 assert.equal((await call('page',owner)).status,403)
 assert.equal((await call('page',replacement.guest)).status,403)
 for(const table of ['gallery_order','items','approvals'])assert(!db.prepare('SELECT 1 FROM '+table+' WHERE page=?').get(id))
 assert.equal(count(),before)
}
 )
}
for(const cleanup of cleanups.reverse())await cleanup()
const zip=await archive([{name:'test.png'},{name:'test.png'}],()=>new Blob(['original']))
assert.equal(zip.size>200,true)
if(process.argv[2])writeFileSync(process.argv[2],new Uint8Array(await zip.arrayBuffer()))
console.log('PASS · both simulated providers, OAuth state, uploads, downloads, tenant boundaries, revocation, ordering, organizer deletion, ZIP')

for(const slug of ['privacy','terms']){
 const html=readFileSync('web/'+slug+'.html','utf8')
 assert.match(html,/href="\/legal.css"/)
 assert.doesNotMatch(html,/<style| style=/)
 for(const suffix of ['', '/', '.html']){
  const url='https://liferecalled.arteziq.com/'+slug
  const result=await worker.fetch(new Request(url+suffix),{ASSETS:{fetch(req){
   assert.equal(req.url,url)
   return new Response(html,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':'attachment'}})
  }}})
  assert.equal(result.status,200)
  assert.equal(result.headers.get('Content-Disposition'),'inline')
  assert.match(result.headers.get('Content-Type'),/^text\/html/)
  assert.equal(await result.text(),html)
 }
}

for(const page of ['index','privacy','terms']){
 const footer=readFileSync('web/'+page+'.html','utf8').split('<footer')[1]?.split('</footer>')[0]
 assert.ok(footer?.includes('href="/privacy"'),page+' needs privacy link')
 assert.ok(footer?.includes('href="/terms"'),page+' needs terms link')
}
