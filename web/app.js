import {archive} from './zip.js'
const $=id=>document.getElementById(id)
const node=(tag,s='')=>{const x=document.createElement(tag);x.textContent=s;return x}
const button=(s,fn)=>{const b=node('button',s);b.onclick=fn;return b}
const provider=p=>p==='google'?'Google Drive':'Dropbox'
const note=s=>$('status').textContent=s
const chosen=new Set()
let key=location.hash.slice(1)||sessionStorage.lr||'',page,filter='',urls=[],view,config
if(location.hash)sessionStorage.lr=key
let currentGuest=''
const result=new URLSearchParams(location.search).get('storage')
history.replaceState(null,'','/')
async function api(path,body){
 const headers=key?{Authorization:'Bearer '+key}:{}
 const res=await fetch('/api/'+path,{method:body?'POST':'GET',headers,body:body instanceof File?body:JSON.stringify(body)})
 if(!res.ok)throw Error((await res.text()).slice(0,200))
 if(path.startsWith('file?'))return res.blob()
 return res.json()
}
function show(title,...els){
 $('heading').textContent=title;$('body').replaceChildren(...els);$('modal').showModal()
}
$('close').onclick=()=>$('modal').close()
$('modal').onclose=()=>{if(view)URL.revokeObjectURL(view);$('body').replaceChildren()}
window.onunhandledrejection=e=>{alert(e.reason.message||'Please try again.')}
function link(token){
 const input=node('input');input.readOnly=true;input.value=location.origin+'/#'+token
 return [input,button('Copy link',async e=>{input.select();await navigator.clipboard.writeText(input.value);e.target.textContent='Copied'})]
}
function manage(){
 const connect=button((page.linked?'Reconnect ':'Connect ')+provider(page.provider),async()=>{
  const {url}=await api('connect',{});location.assign(url)
 })
 connect.className='primary'
 const controls=[node('p','Save this private management link before continuing. It is the only way back. Never send it to contributors.'),...link(key),
 node('p','Storage folder in '+provider(page.provider)+' · '+page.folder),
 node('p','This app can read and write memorial files while you are away. Originals stay in your cloud account. Keep the folder and files in place. Only files contributed here appear in this gallery.'),connect]
 if(page.linked)controls.push(button('Disconnect',async()=>{
  if(confirm('Disable family access and forget this connection? Originals remain in your account.')){
   await api('disconnect',{});currentGuest='';$('modal').close();await refresh()
  }
 }))
 show('Manage memorial',...controls)
}
$('manage').onclick=manage
function shareDialog(){
 const controls=[node('p','Anyone with this link can view, download and add memories. Share it only with family and friends.'),...link(currentGuest)]
 if(navigator.share)controls.push(button('Share invitation',async()=>{
  try{await navigator.share({title:'Life Recalled',text:'Share a memory of '+page.name,url:location.origin+'/#'+currentGuest})}
  catch(err){if(err.name!=='AbortError')alert('Copy the family link instead.')}
 }))
 controls.push(button('Replace link',newInvite))
 show('Family invitation',...controls)
}
async function newInvite(){
 if(page.invited&&!confirm('Replace the family link? Previous invitations will stop working.'))return
 const {guest}=await api('invite',{})
 currentGuest=guest;page.invited=true
 $('share').textContent='Invite family'
 shareDialog()
}
$('share').onclick=()=>currentGuest?shareDialog():newInvite()
$('exit').onclick=()=>{sessionStorage.removeItem('lr');sessionStorage.removeItem('draft');location.replace('/')}
function updateProvider(){
 $('submit').textContent='Continue with '+provider($('provider').value)
}
$('provider').onchange=updateProvider
$('create').onsubmit=async e=>{
 e.preventDefault();$('submit').disabled=true
 try{
  const draft={name:$('person').value.trim(),dates:$('dates').value,provider:$('provider').value}
  const {url}=await api('new',draft)
  sessionStorage.draft=JSON.stringify(draft)
  location.assign(url)
 }catch(err){note(err.message);$('submit').disabled=false}
}
window.addEventListener('pageshow',()=>{$('submit').disabled=false})
const original=x=>api('file?id='+x.id)
function save(blob,name){
 const a=node('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
async function preview(x){
 const msg=node('p','Opening original…');show(x.name,msg)
 try{
  const file=await original(x)
  if(!msg.isConnected)return
  const tag=x.mime.split('/')[0],media=node(tag==='image'?'img':tag)
  media.controls=true;media.playsInline=true
  media.onerror=()=>media.replaceWith(node('p','This format cannot be previewed on this device. Download the original to view it.'))
  view=media.src=URL.createObjectURL(file)
  msg.replaceWith(media,button('Download original',()=>save(file,x.name)))
 }catch(e){msg.textContent=e.message}
}
const queue=[]
let running=0
function pump(){
 while(queue.length&&running<2){
  const [tile,x]=queue.shift()
  if(!tile.isConnected)continue
  running++
  original(x).then(blob=>{
   if(!tile.isConnected)return
   const img=node('img');img.alt='';img.onerror=()=>img.remove()
   img.src=URL.createObjectURL(blob);urls.push(img.src);tile.append(img)
  }).catch(()=>{}).finally(()=>{running--;pump()})
 }
}
const observer=new IntersectionObserver(entries=>{
 for(const e of entries)if(e.isIntersecting){
  observer.unobserve(e.target);queue.push([e.target,e.target.item]);pump()
 }
})
function selection(){
 $('clear').hidden=!chosen.size;$('download').disabled=!page.items.length
 $('download').textContent=chosen.size?'↓ Download selected ('+chosen.size+')':'↓ Download all (.zip)'
}
function render(){
 observer.disconnect();queue.length=0;urls.forEach(s=>URL.revokeObjectURL(s));urls=[]
 const rows=page.items
 selection()
 $('filters').replaceChildren()
 for(const [k,s] of [['','All'],['image','Photos'],['video','Videos'],['audio','Audio']]){
  const b=button(s+' '+rows.filter(x=>x.mime.startsWith(k)).length,()=>{filter=k;render()})
  if(filter===k)b.className='active'
  $('filters').append(b)
 }
 const grid=$('grid');grid.replaceChildren()
 for(const x of rows.filter(x=>x.mime.startsWith(filter))){
  const card=node('figure'),box=node('input'),b=button('',()=>preview(x))
  box.type='checkbox';box.checked=chosen.has(x.id);box.ariaLabel='Select '+x.name
  box.onchange=()=>{if(box.checked)chosen.add(x.id);else chosen.delete(x.id);selection()}
  b.ariaLabel='Open '+x.name
  if(x.mime.startsWith('image')){
   b.append(node('small','Photo'));b.item=x
   if(x.bytes<=6000000)observer.observe(b)
  }else b.append(node('span',x.mime.startsWith('audio')?'♫':'▶'))
  card.append(box,b,node('figcaption',x.name));grid.append(card)
 }
 $('empty').hidden=!!grid.children.length
}
async function refresh(){
 page=await api('page')
 sessionStorage.lr=key
 $('welcome').hidden=true;$('page').hidden=$('nav').hidden=false
 $('title').textContent=page.name;$('years').textContent=page.dates
 $('manage').hidden=!page.owner;$('share').hidden=!page.owner||!page.linked
 $('share').textContent=page.invited&&!currentGuest?'Replace family link':'Invite family'
 $('upload').disabled=!page.linked
 $('usage').textContent=page.linked?(page.used/1e6).toFixed(1)+' MB of 2 GB used · 75 MB per file':'Connect storage in Manage memorial to begin.'
 render()
}
$('clear').onclick=()=>{chosen.clear();render()}
$('refresh').onclick=refresh
$('upload').onclick=()=>$('files').click()
$('files').onchange=async e=>{
 const files=Array.from(e.target.files),errors=[];e.target.value=''
 if(!files.length)return
 $('upload').disabled=true;filter=''
 try{
  for(const [i,f] of files.entries()){
   note('Saving '+(i+1)+' of '+files.length+' · '+f.name)
   try{if(f.size>config.maxFile)throw Error('Over 75 MB');await api('upload?name='+encodeURIComponent(f.name),f)}
   catch(err){errors.push(f.name+' — '+err.message)}
  }
  note([files.length-errors.length+' saved to this memorial.',...errors].join('\n'));await refresh()
 }finally{$('upload').disabled=false}
}
$('download').onclick=async()=>{
 const items=page.items.filter(x=>!chosen.size||chosen.has(x.id))
 if(items.length===1)return save(await original(items[0]),items[0].name)
 const name='Life-Recalled.zip'
 let sink
 $('download').disabled=true
 try{
  if(window.showSaveFilePicker)sink=await (await showSaveFilePicker({suggestedName:name})).createWritable()
  else if(items.reduce((n,x)=>n+x.bytes,0)>300000000)throw Error('For ZIPs over 300 MB use desktop Chrome or Edge, or select smaller groups on this device.')
  const blob=await archive(items,(x,i)=>{note('Preparing '+(i+1)+' of '+items.length);return original(x)},sink)
  if(blob)save(blob,name)
  note('Archive ready.')
 }catch(err){await sink?.abort().catch(()=>{});note(err.name==='AbortError'?'Download cancelled.':err.message)}
 finally{selection()}
}
async function start(){
 config=await api('status');note('')
 if(key){
  try{
   await refresh()
   if(result==='created'&&page.owner){
    sessionStorage.removeItem('draft')
    show('Your memorial is ready',node('p',page.name+' is connected to '+provider(page.provider)+'. Save this private organizer link somewhere safe. You will need it to manage the memorial on another device.'),...link(key),node('p','Keep this link private. Use Invite family for relatives.'),button('Open collection',()=>$('modal').close()))
   }else if(result)note(result==='connected'?'Storage connected. You can now add memories.':'Connection incomplete. Check your provider settings and reconnect the original account.')
   return
  }catch(e){note(e.message);key='';sessionStorage.removeItem('lr')}
 }
 $('welcome').hidden=false
 for(const o of Array.from($('provider').options))if(!config[o.value])o.remove()
 if(result && sessionStorage.draft){
  const draft=JSON.parse(sessionStorage.draft)
  $('person').value=draft.name;$('dates').value=draft.dates
  if(config[draft.provider])$('provider').value=draft.provider
 }
 if(result==='cancelled')note('Sign-in canceled. No memorial was created. You can try again below.')
 if(result==='expired')note('The sign-in window expired. Please start again in this browser.')
 if(result==='failed')note('Storage could not be connected. Check your account permissions and try again.')
 updateProvider()
 $('create').hidden=false
 if(!config.ready||!(config.google||config.dropbox)){
  $('create').hidden=true;note('Setup in progress. The organizer needs to finish connecting Cloudflare and a storage provider.')
 }
}
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js')
start().catch(e=>note(e.message))
