import {VERSION} from './web/version.js'
// One capability pair and one encrypted provider grant per memorial.
const enc = new TextEncoder()
const hex = data => Array.from(new Uint8Array(data), b => b.toString(16).padStart(2,'0')).join('')
const rand = () => hex(crypto.getRandomValues(new Uint8Array(32)))
const digest = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)))
const json = Response.json.bind(Response)
const now = () => Math.floor(Date.now()/1000)
const maxFile = 75000000, maxPage = 2000000000
function requireThat(ok, message='Please reopen your private link.', status=403) {
 if (!ok) throw new Response(message,{status})
}
async function crypt(env,id,value,read=false) {
 const key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode(env.VAULT_KEY)),'AES-GCM',false,['encrypt','decrypt'])
 const bytes=read?Uint8Array.from(atob(value),c=>c.charCodeAt(0)):null
 const iv=read?bytes.slice(0,12):crypto.getRandomValues(new Uint8Array(12))
 const params={name:'AES-GCM',iv,additionalData:enc.encode(id)}
 if(read) return new TextDecoder().decode(await crypto.subtle.decrypt(params,key,bytes.slice(12)))
 const sealed=await crypto.subtle.encrypt(params,key,enc.encode(value))
 let raw=String.fromCharCode(...iv)
 const data=new Uint8Array(sealed)
 for(let i=0;i<data.length;i+=8192)raw+=String.fromCharCode(...data.subarray(i,i+8192))
 return btoa(raw)
}
function provider(e,p) {
 if(p==='google') return {id:e.GOOGLE_ID,secret:e.GOOGLE_SECRET,auth:'https://accounts.google.com/o/oauth2/v2/auth',token:'https://oauth2.googleapis.com/token'}
 if(p==='dropbox') return {id:e.DROPBOX_KEY,secret:e.DROPBOX_SECRET,auth:'https://www.dropbox.com/oauth2/authorize',token:'https://api.dropboxapi.com/oauth2/token'}
 return {}
}
async function remote(url,opts) {
 const res=await fetch(url,opts)
 if(!res.ok){
  await res.body?.cancel()
  throw new Response(res.status===401?'Organizer must reconnect storage.':'Storage request failed ('+res.status+'). Check permissions, available space and connection.',{status:502})
 }
 return res
}
async function tokens(e,p,params) {
 const cfg=provider(e,p)
 const res=await remote(cfg.token,{method:'POST',body:new URLSearchParams({client_id:cfg.id,client_secret:cfg.secret,...params})})
 return res.json()
}
const auth=t=>({Authorization:'Bearer '+t})
const drive='https://www.googleapis.com/drive/v3/files'
const dbx='https://content.dropboxapi.com/2/files/'
const googleScope='https://www.googleapis.com/auth/drive.file'
async function googleFile(token,id){
 return (await remote(drive+'/'+encodeURIComponent(id)+'?fields=id,trashed,mimeType',{headers:auth(token)})).json()
}
async function folderFor(page,t){
 const name='Life Recalled - '+page.id
 if(page.provider==='google'){
  if(page.folder){
   const f=await googleFile(t,page.folder)
   requireThat(!f.trashed && f.mimeType==='application/vnd.google-apps.folder','Reconnect the original Drive account and restore the memorial folder.',409)
   return f.id
  }
  return (await (await remote(drive,{method:'POST',headers:{...auth(t),'Content-Type':'application/json'},body:JSON.stringify({name,mimeType:'application/vnd.google-apps.folder'})})).json()).id
 }
 const path='/'+name
 const res=await remote('https://api.dropboxapi.com/2/files/'+(page.folder?'get_metadata':'create_folder_v2'),{method:'POST',headers:{...auth(t),'Content-Type':'application/json'},body:JSON.stringify({path:page.folder||path})})
 const info=await res.json()
 return page.folder?info.id:info.metadata.id
}
async function store(page,t,id,mime,body,bytes){
 const headers=auth(t)
 if(page.provider==='google'){
  const init=await remote('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id',{method:'POST',headers:{...headers,'Content-Type':'application/json','X-Upload-Content-Type':mime,'X-Upload-Content-Length':String(bytes)},body:JSON.stringify({name:id,parents:[page.folder]})})
  const url=init.headers.get('location')
  requireThat(url && new URL(url).origin==='https://www.googleapis.com','Drive session unavailable',502)
  return (await (await remote(url,{method:'PUT',headers:{...headers,'Content-Type':mime},body})).json()).id
 }
 const meta=await (await remote('https://api.dropboxapi.com/2/files/get_metadata',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({path:page.folder})})).json()
 requireThat(meta.id===page.folder && meta.path_lower && /^\/life recalled - [a-f0-9]{24}$/.test(meta.path_lower),'Restore the original Dropbox folder name and location.',409)
 const args={path:meta.path_lower+'/'+id,mode:'add',autorename:false,mute:true}
 return (await (await remote(dbx+'upload',{method:'POST',headers:{...headers,'Content-Type':'application/octet-stream','Dropbox-API-Arg':JSON.stringify(args).replace(/[^\x00-\x7f]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'))},body})).json()).id
}
const types={
 jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp',heic:'image/heic',heif:'image/heif',
 mp4:'video/mp4',mov:'video/quicktime',webm:'video/webm',m4v:'video/mp4',
 m4a:'audio/mp4',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',flac:'audio/flac',aac:'audio/aac'
}
const photoTable='CREATE TABLE IF NOT EXISTS photo_numbers (page TEXT PRIMARY KEY REFERENCES memorials(id) ON DELETE CASCADE, last INTEGER NOT NULL)'
async function photoName(sql,page,ext){
 const parts=page.name.normalize('NFC').trim().split(/\s+/)
 const stem=(parts.length>1?[parts[0],parts.at(-1)]:parts)
  .map(part=>part.replace(/[^\p{L}\p{N}\p{M}’'-]/gu,'')).filter(Boolean).join('-')||'Photo'
 await sql(photoTable).run()
 // Reserve before streaming so simultaneous contributors never share a name.
 const {last}=await sql('INSERT INTO photo_numbers(page,last) VALUES (?,1) ON CONFLICT(page) DO UPDATE SET last=last+1 RETURNING last',page.id).first()
 return stem+'-'+String(last).padStart(4,'0')+'.'+ext
}
const removingTable='CREATE TABLE IF NOT EXISTS removing (page TEXT PRIMARY KEY REFERENCES memorials(id) ON DELETE CASCADE)'
const initialized=new WeakSet()
async function route(r,e,ctx){
 const u=new URL(r.url), path=u.pathname, origin=u.origin, callback=origin+'/api/callback'
 // Serve public policies inline, even if the asset binding supplies download headers.
 const policy=/^\/(privacy|terms)(?:\.html|\/)?$/.exec(path)
 if(policy && ['GET','HEAD'].includes(r.method)){
  const asset=await e.ASSETS.fetch(new Request(origin+'/'+policy[1],{method:r.method}))
  if(asset.status!==200)return asset
  const headers=new Headers(asset.headers)
  headers.set('Content-Type','text/html; charset=utf-8')
  headers.set('Content-Disposition','inline')
  headers.set('Cache-Control','no-cache')
  return new Response(asset.body,{headers})
 }
 if(!path.startsWith('/api/'))return e.ASSETS.fetch(r)
 const sql=(q,...a)=>a.length?e.DB.prepare(q).bind(...a):e.DB.prepare(q)
 const ready=!!(e.DB && e.VAULT_KEY?.length>=32 && e.START_LIMIT)
 const enabled=p=>!!(provider(e,p).secret && provider(e,p).id)
 if(path==='/api/status')return json({version:VERSION,ready,google:enabled('google'),dropbox:enabled('dropbox'),maxFile,maxPage})
 requireThat(ready,'Organizer setup is incomplete. Check the Cloudflare secrets and D1 binding.',503)
 const post=r.method==='POST'
 if(post)requireThat(r.headers.get('origin')===origin)
 const input=async()=>{
  requireThat(Number(r.headers.get('content-length')||99999)<4096,'Invalid request',400)
  return r.json()
 }
 async function authorize(p,existing,draft){
  const state=rand(),nonce=rand(),cfg=provider(e,p)
  const hash=await digest(state)
  // Only the browser that began the flow can use this single-use approval.
  const value=existing||'new:'+await crypt(e,hash,JSON.stringify(draft))
  await e.DB.batch([
   sql('DELETE FROM approvals WHERE page=? OR expires<=?',value,now()),
   sql('INSERT INTO approvals VALUES(?,?,?,?)',hash,value,await digest(nonce),now()+600)
  ])
  const params=new URLSearchParams({response_type:'code',client_id:cfg.id,redirect_uri:callback,state,...(p==='google'?{access_type:draft?.findOnly?'online':'offline',prompt:draft?.findOnly?'select_account':'consent select_account',scope:googleScope}:{token_access_type:'offline'})})
  return json({url:cfg.auth+'?'+params},{headers:{'Set-Cookie':'lrstate='+nonce+'; Secure; HttpOnly; SameSite=Lax; Path=/api/callback; Max-Age=600'}})
 }
 if(post && path==='/api/find'){
  requireThat(enabled('google'))
  const limit=await e.START_LIMIT.limit({key:await digest(r.headers.get('CF-Connecting-IP')||'unknown')})
  requireThat(limit.success,'Please wait a minute before trying again.',429)
  return authorize('google',null,{provider:'google',findOnly:true})
 }
 const receiptCookie='; Secure; HttpOnly; SameSite=Strict; Path=/api/mine; Max-Age='
 if(post && path==='/api/mine'){
  const receipt=r.headers.get('Cookie')?.match(/(?:^|; *)lrfind=([a-f0-9]{64})/)?.[1]
  requireThat(receipt,'Please sign in again to find your memorials.')
  const hash=await digest(receipt)
  const record=await sql("DELETE FROM approvals WHERE state=? AND browser='found' AND expires>? RETURNING page",hash,now()).first()
  requireThat(record,'Search expired. Please try again.')
  return json(JSON.parse(await crypt(e,'found:'+hash,record.page,true)),{headers:{'Set-Cookie':'lrfind='+receiptCookie+'0'}})
 }
 if(post && path==='/api/new'){
  const {name,dates,provider:p}=await input()
  requireThat(enabled(p)&&typeof name==='string'&&name.trim()&&name.length<=90&&typeof dates==='string'&&dates.length<=90,'Check the name, dates and provider.',400)
  const limit=await e.START_LIMIT.limit({key:await digest(r.headers.get('CF-Connecting-IP')||'unknown')})
  requireThat(limit.success,'Please wait a minute before starting another memorial.',429)
  return authorize(p,null,{name:name.trim(),dates:dates.trim(),provider:p,id:rand().slice(0,24)})
 }
 if(r.method==='GET' && path==='/api/callback'){
  const nonce=r.headers.get('Cookie')?.match(/(?:^|; *)lrstate=([a-f0-9]{64})/)?.[1]
  const hash=await digest(u.searchParams.get('state')||'')
  const finish=(status,owner='')=>new Response(null,{status:303,headers:{
   Location:origin+'/?storage='+status+(owner?'#'+owner:''),
   'Set-Cookie':'lrstate=; HttpOnly; Secure; SameSite=Lax; Path=/api/callback; Max-Age=0'
  }})
  if(!nonce)return finish('expired')
  const approval=await sql('DELETE FROM approvals WHERE state=? AND browser=? AND expires>? RETURNING page',hash,await digest(nonce),now()).first()
  if(!approval)return finish('expired')
  if(!u.searchParams.get('code'))return finish('cancelled')
  try{
   const fresh=approval.page.startsWith('new:')
   const page=fresh?JSON.parse(await crypt(e,hash,approval.page.slice(4),true)):
    await sql('SELECT * FROM memorials WHERE id=?',approval.page).first()
   const t=await tokens(e,page.provider,{grant_type:'authorization_code',code:u.searchParams.get('code'),redirect_uri:callback})
   if(fresh && page.findOnly){
    requireThat(t.access_token)
    const matches=[]
    const query=new URLSearchParams({q:"trashed = false and 'me' in owners and mimeType = 'application/vnd.google-apps.folder'",fields:'nextPageToken,files(id,ownedByMe)',pageSize:'100',spaces:'drive'})
    for(let n=0; ;n++){
     requireThat(n<10)
     const data=await (await remote(drive+'?'+query,{headers:auth(t.access_token)})).json()
     const ids=data.files.filter(f=>f.ownedByMe===true && f.id).map(f=>f.id)
     if(ids.length){
      const rows=await sql("SELECT id,owner,name,dates,(SELECT count(*) FROM items WHERE page=memorials.id) AS total FROM memorials WHERE provider='google' AND credential IS NOT NULL AND folder IN ("+ids.map(()=>'?').join(',')+")",...ids).all()
      for(const {id,owner,name,dates,total} of rows.results){
       const key='org.'+await crypt(e,'organizer-v1',JSON.stringify({id,owner}))
       matches.push({id,name,dates,total,key})
      }
     }
     if(!data.nextPageToken)break
     query.set('pageToken',data.nextPageToken)
    }
    // Redeem once from this browser. No account data or management links in the URL.
    const receipt=rand(), lookup=await digest(receipt)
    await sql('INSERT INTO approvals VALUES(?,?,?,?)',lookup,await crypt(e,'found:'+lookup,JSON.stringify(matches)),'found',now()+300).run()
    const response=finish('found')
    response.headers.append('Set-Cookie','lrfind='+receipt+receiptCookie+'300')
    return response
   }
   requireThat(t.refresh_token && t.access_token)
   const folder=await folderFor(page,t.access_token)
   requireThat(folder && (!page.folder || folder===page.folder))
   const grant=await crypt(e,page.id,t.refresh_token)
   if(fresh){
    const owner=rand()
    await sql('INSERT INTO memorials(id,name,dates,owner,provider,folder,credential) VALUES(?,?,?,?,?,?,?)',page.id,page.name,page.dates,await digest(owner),page.provider,folder,grant).run()
    return finish('created',owner)
   }
   const updated=await sql('UPDATE memorials SET folder=?,credential=? WHERE id=? AND folder IS ? AND credential IS ? RETURNING id',folder,grant,page.id,page.folder,page.credential).first()
   return finish(updated?'connected':'failed')
  }catch{return finish('failed')}
 }
 const bearer=r.headers.get('Authorization')||''
 let page,owner
 if(bearer.startsWith('Bearer org.')){
  let proof
  try{proof=JSON.parse(await crypt(e,'organizer-v1',bearer.slice(11),true))}catch{requireThat(false)}
  page=await sql("SELECT * FROM memorials WHERE id=? AND owner=? AND provider='google'",proof.id,proof.owner).first()
  owner=true
 }else{
  const token=bearer.match(/^Bearer ([a-f0-9]{64}|[A-Za-z0-9_-]{22})$/)?.[1]
  requireThat(token)
  const h=await digest(token)
  page=await sql('SELECT * FROM memorials WHERE owner=? OR guest=?',h,h).first()
  owner=page?.owner===h
 }
 requireThat(page)
 const id=page.id,p=page.provider
 if(!initialized.has(e.DB))await sql(removingTable).run()
 const removing=!!await sql('SELECT 1 FROM removing WHERE page=?',id).first()
 if(removing)requireThat(owner && ['/api/page','/api/remove-files','/api/remove-memorial','/api/connect','/api/file'].includes(path),'Memorial deletion in progress.',409)
 const access=async()=> (await tokens(e,p,{grant_type:'refresh_token',refresh_token:await crypt(e,id,page.credential,true)})).access_token
 const deletionHeaders=async()=>({...auth(await access()),'Content-Type':'application/json'})
 async function removeFile(file,headers){
  const item=file.id
  if(p==='google'){
   const result=await remote(drive+'/'+encodeURIComponent(file.remote)+'?fields=trashed',{method:'PATCH',headers,body:JSON.stringify({trashed:true})})
   requireThat((await result.json()).trashed,'Drive did not confirm the move to Trash.',502)
  }else{
   await remote('https://api.dropboxapi.com/2/files/delete_v2',{method:'POST',headers,body:JSON.stringify({path:file.remote})})
  }
  await e.DB.batch([
   sql('UPDATE memorials SET used=MAX(0,used-COALESCE((SELECT bytes FROM items WHERE page=? AND id=?),0)) WHERE id=?',id,item,id),
   sql('DELETE FROM items WHERE page=? AND id=?',id,item)
  ])
 }
 if(post && (path==='/api/remove-memorial'||path==='/api/remove-files')){
  requireThat(owner)
  const {id:target,phrase,mode='keep',files,remaining}=await input()
  requireThat(target===id && phrase==='DELETE '+id.slice(-6).toUpperCase() && ['keep','delete'].includes(mode),'Check the confirmation code.',400)
  if(path==='/api/remove-files'){
   requireThat(mode==='delete' && page.credential && Array.isArray(files) && files.length>0 && files.length<=10)
   const rows=await sql('SELECT id,remote FROM items WHERE page=? AND id IN ('+files.map(()=>'?').join(',')+')',id,...files).all()
   requireThat(rows.results.length===files.length,'Gallery changed. Refresh before continuing.',409)
   const headers=await deletionHeaders()
   // Freeze before the first cloud operation. Reservations include in-flight bytes.
   if(!removing){
    requireThat(Number.isSafeInteger(remaining)&&remaining>=files.length,'Refresh before deleting uploads.',409)
    const locked=await sql(`INSERT OR IGNORE INTO removing SELECT id FROM memorials WHERE id=?
     AND used=COALESCE((SELECT SUM(bytes) FROM items WHERE page=?),0)
     AND (SELECT count(*) FROM items WHERE page=?)=? RETURNING page`,id,id,id,remaining).first()
    requireThat(locked,'Gallery changed or uploads are in progress. Refresh and try again.',409)
   }
   for(const file of rows.results)await removeFile(file,headers)
   return json(true)
  }
  // A concurrent upload reserves bytes before the cloud write. Never silently
  // leave new files behind when the organizer chose to remove every upload.
  const condition=mode==='delete'?' AND used=0 AND NOT EXISTS (SELECT 1 FROM items WHERE page=?)':' AND used=COALESCE((SELECT SUM(bytes) FROM items WHERE page=?),0)'
  const args=[id,id]
  await e.DB.batch([
   sql('CREATE TABLE IF NOT EXISTS family_links (page TEXT PRIMARY KEY REFERENCES memorials(id) ON DELETE CASCADE, hash TEXT NOT NULL, sealed TEXT NOT NULL)'),
   sql('CREATE TABLE IF NOT EXISTS featured_video (page TEXT PRIMARY KEY REFERENCES memorials(id) ON DELETE CASCADE, drive TEXT NOT NULL)'),
   sql('CREATE TABLE IF NOT EXISTS gallery_order (page TEXT PRIMARY KEY, sequence TEXT NOT NULL)'),
   sql('DELETE FROM memorials WHERE id=?'+condition,...args),
   ...['approvals','gallery_order','items'].map(table=>sql('DELETE FROM '+table+' WHERE page=? AND NOT EXISTS (SELECT 1 FROM memorials WHERE id=?)',id,id))
  ])
  requireThat(!await sql('SELECT id FROM memorials WHERE id=?',id).first(),'Uploads changed or are still in progress. Refresh and try again.',409)
  return json(true)
 }
 if(post && path==='/api/connect'){
  requireThat(owner && enabled(p))
  return authorize(p,id)
 }
 if(post && path==='/api/disconnect'){
  requireThat(owner)
  await e.DB.batch([sql('DELETE FROM approvals WHERE page=?',id),sql('UPDATE memorials SET credential=NULL,guest=NULL WHERE id=?',id)])
  return json(true)
 }
 if(['/api/invite','/api/video','/api/guestbook','/api/activity','/api/visit','/api/upload','/api/page','/api/move','/api/comments','/api/moderate'].includes(path)&&!initialized.has(e.DB)){
  await e.DB.batch([
   sql('CREATE TABLE IF NOT EXISTS family_links (page TEXT PRIMARY KEY REFERENCES memorials(id) ON DELETE CASCADE, hash TEXT NOT NULL, sealed TEXT NOT NULL)'),
   sql('CREATE TABLE IF NOT EXISTS featured_video (page TEXT PRIMARY KEY REFERENCES memorials(id) ON DELETE CASCADE, drive TEXT NOT NULL)'),
   sql('CREATE TABLE IF NOT EXISTS gallery_order (page TEXT PRIMARY KEY, sequence TEXT NOT NULL)'),
   sql('CREATE TABLE IF NOT EXISTS second_video (page TEXT PRIMARY KEY REFERENCES memorials(id) ON DELETE CASCADE, drive TEXT NOT NULL, title TEXT NOT NULL)'),
   sql('CREATE TABLE IF NOT EXISTS video_titles (page TEXT PRIMARY KEY REFERENCES memorials(id) ON DELETE CASCADE, title TEXT NOT NULL)'),
   sql('CREATE TABLE IF NOT EXISTS comments (id TEXT PRIMARY KEY, item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE, author TEXT NOT NULL, message TEXT NOT NULL, created INTEGER NOT NULL)'),
   sql('CREATE TABLE IF NOT EXISTS muted_pages (page TEXT PRIMARY KEY REFERENCES memorials(id) ON DELETE CASCADE)'),
   sql('CREATE TABLE IF NOT EXISTS tributes (id TEXT PRIMARY KEY, page TEXT NOT NULL REFERENCES memorials(id) ON DELETE CASCADE, author TEXT NOT NULL, message TEXT NOT NULL, created INTEGER NOT NULL)'),
   sql('CREATE TABLE IF NOT EXISTS closed_books (page TEXT PRIMARY KEY REFERENCES memorials(id) ON DELETE CASCADE)'),
   sql('CREATE TABLE IF NOT EXISTS visitors (page TEXT REFERENCES memorials(id) ON DELETE CASCADE, person TEXT, author TEXT, seen INTEGER, PRIMARY KEY(page,person))'),
   sql('CREATE TABLE IF NOT EXISTS contributors (item TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE, author TEXT NOT NULL)'),
   sql('CREATE TABLE IF NOT EXISTS muted_photos (item TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE)')
  ])
  await sql('CREATE INDEX IF NOT EXISTS tribute_page ON tributes(page,created)').run()
  await sql('CREATE INDEX IF NOT EXISTS comments_item ON comments(item,created)').run()
  initialized.add(e.DB)
 }
 async function retainInvite(token,hash){
  const sealed=await crypt(e,'family:'+id,token)
  await sql('INSERT OR REPLACE INTO family_links SELECT id,guest,? FROM memorials WHERE id=? AND guest=?',sealed,id,hash).run()
 }
 if(post && path==='/api/invite'){
  requireThat(owner && page.credential)
  const guest=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
   .replaceAll('+','-').replaceAll('/','_').slice(0,22)
  const changed=await sql('UPDATE memorials SET guest=? WHERE id=? AND guest IS ? AND credential IS NOT NULL RETURNING id',await digest(guest),id,page.guest).first()
  requireThat(changed,'The invitation changed. Refresh before replacing it.',409)
  await retainInvite(guest,await digest(guest))
  return json({guest})
 }
 if(post&&path==='/api/video'){
  requireThat(owner)
  const {drive,title='',slot=1}=await input()
  requireThat(slot===1||slot===2,'Invalid video slot.',400)
  requireThat(typeof title==='string'&&title.length<=120,'Use a title up to 120 characters.',400)
  requireThat(typeof drive==='string'&&(!drive||/^[a-zA-Z0-9_-]{10,120}$/.test(drive)),'Invalid Drive file ID.',400)
  if(slot===2){
   if(drive)await sql('INSERT OR REPLACE INTO second_video VALUES (?,?,?)',id,drive,title.trim()).run()
   else await sql('DELETE FROM second_video WHERE page=?',id).run()
   return json(true)
  }
  await e.DB.batch([
   drive?sql('INSERT OR REPLACE INTO featured_video VALUES (?,?)',id,drive):sql('DELETE FROM featured_video WHERE page=?',id),
   drive&&title.trim()?sql('INSERT OR REPLACE INTO video_titles VALUES (?,?)',id,title.trim()):sql('DELETE FROM video_titles WHERE page=?',id)
  ])
  return json(true)
 }
 function activityName(value){
  const name=typeof value==='string'?value.replace(/[\p{Cc}\p{Cf}\s]+/gu,' ').trim():''
  requireThat(/\p{L}/u.test(name)&&name.length<=80,'Enter a name of up to 80 characters.',400)
  return name
 }
 if(path==='/api/guestbook'){
  if(post){
   const data=await input()
   if(typeof data?.remove==='string'){
    requireThat(owner)
    await sql('DELETE FROM tributes WHERE page=? AND id=?',id,data.remove).run()
   }else if(typeof data?.enabled==='boolean'){
    requireThat(owner)
    await sql(data.enabled?'DELETE FROM closed_books WHERE page=?':'INSERT OR IGNORE INTO closed_books VALUES (?)',id).run()
   }else{
    const author=activityName(data?.author)
    const message=typeof data?.message==='string'?data.message.replace(/[\p{Cc}\p{Cf}]/gu,' ').trim():''
    requireThat(message&&message.length<=1000,'Enter a message of up to 1,000 characters.',400)
    const limit=await e.START_LIMIT.limit({key:await digest('tribute:'+id+':'+(r.headers.get('CF-Connecting-IP')||'unknown'))})
    requireThat(limit.success,'Please wait before posting again.',429)
    const added=await sql(`INSERT INTO tributes SELECT ?,?,?,?,?
     WHERE NOT EXISTS (SELECT 1 FROM closed_books WHERE page=?)
     AND (SELECT count(*) FROM tributes WHERE page=?)<500 RETURNING id`,rand(),id,author,message,now(),id,id).first()
    requireThat(added,'The guestbook is closed to new entries.',409)
   }
  }
  const entries=(await sql('SELECT id,author,message,created FROM tributes WHERE page=? ORDER BY created DESC,rowid DESC',id).all()).results
  return json({entries,locked:!!await sql('SELECT 1 FROM closed_books WHERE page=?',id).first()})
 }
 if(post&&path==='/api/visit'){
  requireThat(!owner)
  const author=activityName((await input())?.author)
  const limit=await e.START_LIMIT.limit({key:await digest('visit:'+id+':'+(r.headers.get('CF-Connecting-IP')||'unknown'))})
  requireThat(limit.success,'Please wait before signing again.',429)
  await sql('INSERT OR REPLACE INTO visitors VALUES (?,?,?,?)',id,author.toLowerCase(),author,now()).run()
  return json(true)
 }
 if(!post&&path==='/api/activity'){
  requireThat(owner)
  const stamp=now()
  const {results}=await sql(`SELECT author,kind,count(*) AS n,max(t) AS latest FROM (
   SELECT c.author, 'comment' AS kind,c.created AS t FROM comments c JOIN items i ON i.id=c.item WHERE i.page=?
   UNION ALL SELECT author,'tribute',created FROM tributes WHERE page=?
   UNION ALL SELECT a.author,'upload',i.created FROM items i LEFT JOIN contributors a ON i.id=a.item WHERE i.page=?
   UNION ALL SELECT author,'visit',seen FROM visitors WHERE page=?
  ) GROUP BY author,kind ORDER BY latest DESC`,id,id,id,id).all()
  return json({stamp,results})
 }
 if(path==='/api/comments'||path==='/api/moderate'){
  const admin=path==='/api/moderate'
  if(admin)requireThat(post&&owner)
  const data=post?await input():{}
  const item=u.searchParams.get('item')
  if(admin&&!u.searchParams.has('item')){
   requireThat(typeof data?.enabled==='boolean','Choose a setting.',400)
   await sql(data.enabled?'DELETE FROM muted_pages WHERE page=?':'INSERT OR IGNORE INTO muted_pages VALUES (?)',id).run()
   return json(true)
  }
  requireThat(item&&await sql("SELECT id FROM items WHERE id=? AND page=? AND mime LIKE 'image/%'",item,id).first(),'Photo unavailable.',404)
  if(admin){
   if(typeof data?.remove==='string'){
    await sql('DELETE FROM comments WHERE item=? AND id=?',item,data.remove).run()
   }else{
    requireThat(typeof data?.enabled==='boolean','Choose a setting.',400)
    await sql(data.enabled?'DELETE FROM muted_photos WHERE item=?':'INSERT OR IGNORE INTO muted_photos VALUES (?)',item).run()
   }
  }else if(post){
   const clean=v=>typeof v==='string'?v.replace(/[\p{Cc}\p{Cf}]/gu,' ').trim():''
   const author=clean(data?.author),message=clean(data?.message)
   requireThat(/\p{L}/u.test(author)&&author.length<=80,'Enter your name (up to 80 characters).',400)
   requireThat(message&&message.length<=500,'Enter a comment (up to 500 characters).',400)
   const limit=await e.START_LIMIT.limit({key:await digest('comment:'+id+':'+(r.headers.get('CF-Connecting-IP')||'unknown'))})
   requireThat(limit.success,'Please wait a minute before posting again.',429)
   const added=await sql(`INSERT INTO comments SELECT ?,id,?,?,? FROM items WHERE id=? AND page=?
    AND NOT EXISTS (SELECT 1 FROM muted_pages WHERE page=items.page)
    AND NOT EXISTS (SELECT 1 FROM muted_photos WHERE item=items.id)
    AND (SELECT count(*) FROM comments WHERE item=items.id)<500 RETURNING id`,rand(),author,message,now(),item,id).first()
   requireThat(added,'Comments are closed for this photo.',409)
  }
  const {results}=await sql('SELECT id,author,message,created FROM comments WHERE item=? ORDER BY created ASC,rowid ASC',item).all()
  return json({entries:results,paused:!!await sql('SELECT 1 FROM muted_pages WHERE page=?',id).first(),locked:!!await sql('SELECT 1 FROM muted_photos WHERE item=?',item).first()})
 }
 if((!post && path==='/api/page') || (post && path==='/api/move')){
  if(post)requireThat(owner)
  const saved=await sql('SELECT sequence FROM gallery_order WHERE page=?',id).first()
  const {results:items}=await sql('SELECT id,name,mime,bytes,(SELECT count(*) FROM comments WHERE item=items.id) AS commentCount FROM items WHERE page=? ORDER BY created ASC,rowid ASC',id).all()
  if(saved){
   const rank=new Map(JSON.parse(saved.sequence).map((f,i)=>[f,i]))
   items.sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity))
  }
  if(post){
   const {from,to}=await input()
   const list=items.map(x=>x.id),a=list.indexOf(from),b=list.indexOf(to)
   requireThat(a>=0 && b>=0,'Gallery changed. Refresh and try again.',409)
   list.splice(b,0,...list.splice(a,1))
   const sequence=JSON.stringify(list)
   const changed=await (saved?
    sql('UPDATE gallery_order SET sequence=? WHERE page=? AND sequence=? RETURNING page',sequence,id,saved.sequence):
    sql('INSERT OR IGNORE INTO gallery_order SELECT ?,? WHERE EXISTS (SELECT 1 FROM memorials WHERE id=?) RETURNING page',id,sequence,id)).first()
   requireThat(changed,'Order changed. Refresh and try again.',409)
   items.splice(b,0,...items.splice(a,1))
   return json({items})
  }
  const paused=!!await sql('SELECT 1 FROM muted_pages WHERE page=?',id).first()
  const video=await sql('SELECT drive,title FROM featured_video LEFT JOIN video_titles USING(page) WHERE page=?',id).first()
  let invitation
  if(page.guest&&!removing){
   const saved=await sql('SELECT sealed FROM family_links WHERE page=? AND hash=?',id,page.guest).first()
   if(owner&&saved){
    const candidate=await crypt(e,'family:'+id,saved.sealed,true)
    if(await digest(candidate)===page.guest)invitation=candidate
   }else if(!owner&&!saved){
    // Older invitations were stored only as hashes. Preserve the next valid visit.
    await retainInvite(bearer.slice(7),page.guest)
   }
  }
  const secondVideo=await sql('SELECT drive,title FROM second_video WHERE page=?',id).first()
  return json({invitation,secondVideo,videoTitle:video?.title||'',drive:video?.drive||'',removing,paused,owner,id:owner?id:undefined,name:page.name,dates:page.dates,provider:p,linked:!!page.credential,used:page.used,invited:!!page.guest,folder:owner?'Life Recalled - '+id:undefined,items})
 }
 requireThat(page.credential,'The organizer needs to connect storage.',409)

 if(post && path==='/api/delete-photos'){
  requireThat(owner)
  const {ids}=await input()
  requireThat(Array.isArray(ids)&&ids.length>0&&ids.length<=6&&ids.every(x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x)),'Invalid selection.',400)
  const rows=await sql("SELECT id,remote FROM items WHERE page=? AND mime LIKE 'image/%' AND id IN ("+ids.map(()=>'?').join(',')+")",id,...ids).all()
  requireThat(rows.results.length===ids.length,'Gallery changed. Refresh to continue.',409)
  const headers=await deletionHeaders()
  for(const file of rows.results)await removeFile(file,headers)
  return json(true)
 }
 if(post && path==='/api/delete'){
  requireThat(owner)
  const {item}=await input()
  const file=await sql('SELECT * FROM items WHERE page=? AND id=?',id,item).first()
  requireThat(file && file.mime.startsWith('image/'),'Photo unavailable',404)
  await removeFile(file,await deletionHeaders())
  return json(true)
 }
 if(post && path==='/api/upload'){
  const credit=r.headers.get('X-Contributor')
  const author=credit?activityName(decodeURIComponent(credit)):null
  let name=(u.searchParams.get('name')||'').replace(/[^\p{L}\p{N} ()._-]/gu,'_').trim()
  const ext=name.split('.').pop().toLowerCase(),mime=Object.hasOwn(types,ext)&&types[ext]
  const n=Number(r.headers.get('Content-Length'))
  requireThat(mime && name.includes('.') && name.length<=160,'Unsupported format or long filename.',415)
  requireThat(Number.isSafeInteger(n)&&n>0&&n<=maxFile&&r.body&&!r.headers.has('content-encoding'),'Choose a nonempty file up to 75 MB.',413)
  const f=rand().slice(0,32)
  const reserved=await sql('UPDATE memorials SET used=used+? WHERE id=? AND used+?<=? AND NOT EXISTS (SELECT 1 FROM removing WHERE page=?) RETURNING used',n,id,n,maxPage,id).first()
  requireThat(reserved,'This collection has reached its 2 GB pilot limit.',413)
  try {
   // Preserve the known content length through the Worker without buffering the file.
   const stream=new FixedLengthStream(n)
   const t=await access()
   const image=mime.startsWith('image/')
   if(image)name=await photoName(sql,page,ext)
   const pipe=r.body.pipeTo(stream.writable)
   ctx.waitUntil(pipe.catch(()=>{}))
   let remoteId
   try{remoteId=await store(page,t,image?name:f+'.'+ext,mime,stream.readable,n)}catch(err){await stream.readable.cancel().catch(()=>{});throw err}
   await pipe
   requireThat(remoteId,'No storage confirmation',502)
   const insert=sql('INSERT INTO items SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM memorials WHERE id=?)',f,id,name,mime,n,remoteId,now(),id)
   if(author)await e.DB.batch([insert,sql('INSERT INTO contributors VALUES (?,?)',f,author)])
   else requireThat(await sql('INSERT INTO items SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM memorials WHERE id=?) RETURNING id',f,id,name,mime,n,remoteId,now(),id).first(),'This memorial is no longer available.',410)
   return json({id:f})
  }catch(err){
   await sql('UPDATE memorials SET used=used-? WHERE id=?',n,id).run()
   throw err
  }
 }
 async function thumbnail(file,headers){
   try{
    let thumb
    if(p==='google'){
     const meta=await remote(drive+'/'+encodeURIComponent(file.remote)+'?fields=thumbnailLink',{headers})
     const link=new URL((await meta.json()).thumbnailLink)
     if(/^https:\/\/lh[0-9]\.googleusercontent\.com$/.test(link.origin))
      thumb=await fetch(link.href,{headers,redirect:'error'})
    }else{
     thumb=await fetch(dbx+'get_thumbnail_v2',{method:'POST',headers:{...headers,'Dropbox-API-Arg':JSON.stringify({resource:{'.tag':'path',path:file.remote},format:'jpeg',size:'w640h480'})}})
    }
    const type=thumb?.headers.get('content-type')?.split(';')[0]
    if(thumb?.ok&&['image/jpeg','image/png','image/webp'].includes(type))
     return thumb
    await thumb?.body?.cancel()
   }catch{/* A provider may still be generating a preview. */}
  }
 // Authenticate the invitation once per group. Only return previews for
 // photos belonging to this memorial, never provider URLs or access tokens.
 if(post && path==='/api/previews'){
  const {ids}=await input()
  requireThat(Array.isArray(ids)&&ids.length>0&&ids.length<=6&&ids.every(x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x)),'Invalid preview request.',400)
  const rows=await sql("SELECT id,remote FROM items WHERE page=? AND mime LIKE 'image/%' AND id IN ("+ids.map(()=>'?').join(',')+")",id,...ids).all()
  requireThat(rows.results.length===ids.length,'Gallery changed. Refresh to continue.',404)
  const headers=auth(await access()),parts=new FormData()
  await Promise.all(rows.results.map(async file=>{
   try{
    const thumb=await thumbnail(file,headers)
    if(!thumb)return
    const blob=await thumb.blob()
    if(blob.size&&blob.size<=1048576)parts.append(file.id,blob,'preview')
   }catch{/* A failed tile can retry independently. */}
  }))
  parts.append('complete','1')
  return new Response(parts)
 }
 if(!post && path==='/api/file'){
  const file=await sql('SELECT * FROM items WHERE page=? AND id=?',id,u.searchParams.get('id')||'').first()
  requireThat(file,'File unavailable',404)
  const headers=auth(await access())
  if(u.searchParams.has('preview')&&file.mime.startsWith('image/')){
   const thumb=await thumbnail(file,headers)
   if(thumb)return new Response(thumb.body,{headers:{'Content-Type':thumb.headers.get('content-type')}})
  }
  const res=p==='google'?await remote(drive+'/'+encodeURIComponent(file.remote)+'?alt=media',{headers}):await remote(dbx+'download',{method:'POST',headers:{...headers,'Dropbox-API-Arg':JSON.stringify({path:file.remote})}})
  return new Response(res.body,{headers:{'Content-Type':file.mime,'Content-Disposition':'attachment','Cache-Control':'no-store'}})
 }
 throw new Response('Unknown endpoint',{status:404})
}
export default {async fetch(r,e,ctx){
 let res
 try{res=await route(r,e,ctx)}catch(err){res=err instanceof Response?err:new Response('Request failed. Check storage setup and try again.',{status:500})}
 const out=new Response(res.body,res)
 out.headers.set('Referrer-Policy','no-referrer')
 out.headers.set('X-Content-Type-Options','nosniff')
 out.headers.set('Content-Security-Policy',"default-src 'self'; img-src 'self' blob:; media-src 'self' blob:; frame-src https://drive.google.com; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'")
 if(new URL(r.url).pathname.startsWith('/api/'))out.headers.set('Cache-Control','private, no-store')
 return out
}}
