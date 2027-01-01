import {VERSION} from './version.js'
import {archive} from './zip.js'
const $=id=>document.getElementById(id)
const node=(tag,s='')=>{const x=document.createElement(tag);x.textContent=s;return x}
const button=(s,fn)=>{const b=node('button',s);b.onclick=fn;return b}
const provider=p=>p==='google'?'Google Drive':'Dropbox'
const note=s=>$('status').textContent=s
const chosen=new Set()
let key=location.hash.slice(1)||sessionStorage.lr||'',page,filter='',uploading=false,view,config
if(location.hash)sessionStorage.lr=key
let currentGuest=''
const result=new URLSearchParams(location.search).get('storage')
history.replaceState(null,'','/')
// A second invitation can be a same-document navigation.
window.addEventListener('hashchange',()=>{
 if(!location.hash)return
 document.body.inert=true
 location.reload()
})
const intro=$('intro')
function showIntro(marker){
 if(!intro||sessionStorage.getItem(marker))return
 sessionStorage.setItem(marker,'seen')
 intro.querySelector('.introFoot').textContent='ARTEZIQ • Life Recalled • v'+VERSION
 intro.hidden=false
 const dismiss=()=>{
  intro.hidden=true
  document.removeEventListener('keydown',skip)
 }
 function skip(event){if(['Escape','Tab','Enter',' '].includes(event.key))dismiss()}
 document.addEventListener('keydown',skip)
 intro.onclick=dismiss
 setTimeout(dismiss,2850)
}
if(!key&&!result)showIntro('lrIntro')
async function api(path,body,access=key,signal,by){
 const headers=access?{Authorization:'Bearer '+access}:{}
 if(by)headers['X-Contributor']=encodeURIComponent(by)
 const res=await fetch('/api/'+path,{signal,method:body?'POST':'GET',headers,body:body instanceof File?body:JSON.stringify(body)})
 if(!res.ok)throw Error((await res.text()).slice(0,200))
 if(path==='previews')return res.formData()
 if(path.startsWith('file?'))return res.blob()
 return res.json()
}
function show(title,...els){
 $('heading').textContent=title;$('body').replaceChildren(...els);if(!$('modal').open)$('modal').showModal()
 $('modal').scrollTop=0
}
$('close').onclick=()=>$('modal').close()
window.onunhandledrejection=e=>{alert(e.reason.message||'Please try again.')}
function link(token){
 const input=node('input');input.readOnly=true;input.value=location.origin+'/#'+token
 return [input,button('Copy link',async e=>{input.select();try{await navigator.clipboard.writeText(input.value);e.target.textContent='Copied'}catch{e.target.textContent='Select and copy the link above'}})]
}
function saved(storage){
 try{return JSON.parse(window[storage].getItem('lr.organizers')||'{}')}catch{return {}}
}
function remember(storage,id,entry){
 const list=saved(storage)
 if(entry)list[id]=entry
 else delete list[id]
 try{window[storage].setItem('lr.organizers',JSON.stringify(list))}
 catch{note('Could not save on this device. Keep your private management link.')}
}
function identifier(id,total){
 return (total===undefined?'':total+(total===1?' memory':' memories')+' · ')+'Folder ending '+id.slice(-6).toUpperCase()
}
function listMine(){
 const list=$('mine')
 list.replaceChildren()
 const pinned=saved('localStorage')
 for(const entry of Object.values({...pinned,...saved('sessionStorage')})){
  const {id,name,dates,key:access}=entry
  const row=node('div')
  row.className='actions'
  const open=button('Open '+name+(dates?' · '+dates:''),()=>{
   sessionStorage.lr=access;location.replace('/')
  })
  open.className='primary'
  open.style.overflowWrap='anywhere'
  row.append(open,button(pinned[id]?'Forget on device':'Remember on device',()=>{
   if(!pinned[id]&&!confirm('Only on a private device. Anyone using this browser could manage this memorial. Save access here?'))return
   remember('localStorage',id,pinned[id]?null:entry)
   if(pinned[id])remember('sessionStorage',id,null)
   listMine()
  }))
  if(!pinned[id])row.append(button('Forget',()=>{remember('sessionStorage',id,null);listMine()}))
  const remove=button('Delete memorial…',async()=>{
   const buttons=list.querySelectorAll('button')
   buttons.forEach(b=>b.disabled=true)
   try{
    const target=await api('page',undefined,access)
    if(!target.owner||target.id!==id)throw Error('Open the organizer link to manage this memorial.')
    confirmRemoval(target,access,true)
   }catch(err){alert(err.message)}
   finally{buttons.forEach(b=>b.disabled=false)}
  })
  remove.style.color='#952733'
  remove.style.background='#fff'
  remove.title='Folder ending '+id.slice(-6).toUpperCase()
  row.append(remove)
  const group=node('div')
  group.style.cssText='margin:14px auto;padding:10px 8px 14px;border-radius:16px;background:#ffffffb8;max-width:850px'
  group.append(row,node('div',identifier(id,entry.total)))
  list.append(group)
 }
 if(list.children.length)list.append(node('p','Forget only removes a shortcut from this browser. Delete memorial permanently removes the page for everyone.'))
 $('library').hidden=!list.children.length&&!config.google
 $('find').hidden=!config.google
}
$('find').onclick=async()=>{
 const {url}=await api('find',{})
 sessionStorage.removeItem('lr')
 location.assign(url)
}
function manage(){
 const connect=button((page.linked?'Reconnect ':'Connect ')+provider(page.provider),async()=>{
  const {url}=await api('connect',{});location.assign(url)
 })
 connect.className='primary'
 const controls=[node('p','Save this private management link before continuing. It lets you reopen and edit this memorial. Never send it to contributors.'),...link(key),
 node('p','Storage folder in '+provider(page.provider)+' · '+page.folder),
 node('p','This app can read and write memorial files while you are away. Originals stay in your cloud account. Keep the folder and files in place. Only files contributed here appear in this gallery.'),connect]
 if(page.linked)controls.push(button('Disconnect',async()=>{
  if(confirm('Disable family access and forget this connection? Originals remain in your account.')){
   await api('disconnect',{});currentGuest='';$('modal').close();await refresh()
  }
 }))
 const remove=button('Delete memorial…',()=>confirmRemoval(page,key))
 remove.style.color='#952733'
 controls.push(node('hr'),remove)
 if(page.linked&&!page.removing){
  const family=[node('h3','Family invitation')]
  if(currentGuest){
   const [url,copy]=link(currentGuest)
   copy.textContent='Copy current family invitation link'
   family.push(url,copy)
  }else if(page.invited){
   family.push(node('p','To recover an older invitation, open the existing family link in another tab, then refresh this page. Replacing it will disable the old link.'))
  }
  family.push(button(page.invited?'Replace family link…':'Create family invitation',newInvite))
  controls.unshift(...family,node('hr'),node('h3','Private organizer access'))
 }
 show('Manage memorial',...controls)
}
function confirmRemoval(target,access,home=false){
 const {id,name,items,provider:storage}=target
 const phrase='DELETE '+id.slice(-6).toUpperCase()
 const title='Your '+provider(storage)
 const choice=node('div')
 choice.className='storageChoice'
 const slider=node('input')
 slider.type='range';slider.min='0';slider.max='1';slider.step='1';slider.value='0'
 slider.setAttribute('aria-label','Uploaded files in '+title)
 slider.disabled=!target.linked||!items.length
 const detail=node('p')
 detail.setAttribute('aria-live','polite')
 const cancel=button('Cancel',home?()=>$('modal').close():manage)
 const submit=button('Permanently delete memorial',async()=>{
  const deleting=slider.value==='1'
  if(deleting&&!confirm('Delete all '+items.length+' uploaded files for '+name+' from '+title+' and permanently delete the memorial?'))return
  const request={id,phrase,mode:deleting?'delete':'keep'}
  const lock=value=>{for(const el of [submit,slider,cancel,$('close'),keep,remove])el.disabled=value}
  lock(true)
  const prevent=e=>e.preventDefault()
  $('modal').addEventListener('cancel',prevent)
  try{
   if(deleting){
    for(let i=0;i<items.length;i+=10){
     detail.textContent='Deleting uploads · '+i+' of '+items.length+' complete. Keep this window open.'
     await api('remove-files',{...request,remaining:items.length-i,files:items.slice(i,i+10).map(item=>item.id)},access)
    }
   }
   await api('remove-memorial',request,access)
   for(const area of ['localStorage','sessionStorage'])remember(area,id,null)
   sessionStorage.removeItem('lr')
   location.replace('/?storage='+(deleting?'filesremoved':'removed'))
  }catch(err){
   lock(false)
   alert(err.message+(deleting?' Some uploads may already have been removed. Reopen Delete memorial to retry.':''))
   $('modal').close()
   if(!home)await refresh()
  }finally{$('modal').removeEventListener('cancel',prevent)}
 })
 const keep=button('Keep',()=>{slider.value='0';update()})
 const remove=button('Delete',()=>{slider.value='1';update()})
 choice.append(keep,slider,remove)
 function update(){
  const deleting=slider.value==='1'
  slider.setAttribute('aria-valuetext',deleting?'Delete':'Keep')
  choice.classList.toggle('deleting',deleting)
  keep.setAttribute('aria-pressed',String(!deleting))
  remove.setAttribute('aria-pressed',String(deleting))
  remove.disabled=slider.disabled
  detail.textContent=deleting?
   (storage==='google'?'All memorial uploads will move to Google Drive Trash.':'All memorial uploads will be deleted from Dropbox.')+' The folder and any other files will stay in place.':
   'The folder and original files will stay in '+title+'.'+(!target.linked?' Reconnect storage first to delete uploads.':'')

 }
 slider.oninput=update
 update()
 submit.style.background='#952733'
 submit.style.color='white'
 const options=items.length?[node('strong',title+' · Uploaded files'),choice,detail]:[node('p','No uploaded files. Your cloud folder will stay in place.')]
 show('Delete memorial?',node('h3',name),node('p',identifier(id,items.length)),
  node('p','This permanently deletes the page and disables all links. You cannot undo this.'),
  ...(target.removing?[node('p','Deletion was interrupted. Choose Delete to finish removing uploads or Keep to retain the remaining files. Previously removed files are unaffected.')]:[]),...options,cancel,submit)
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
let inviting=false
async function newInvite(){
 if(inviting)return
 if(page.invited&&!confirm('Replace the family link? Previous invitations will stop working.'))return
 inviting=true
 try{
  const {guest}=await api('invite',{})
  currentGuest=guest;page.invited=true
  $('share').textContent='Invite family'
  shareDialog()
 }catch(err){alert(err.message)}finally{inviting=false}
}
$('share').onclick=()=>currentGuest?shareDialog():page.invited?manage():newInvite()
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
const modal=$('modal'),grid=$('grid')
let current=null,moving=null,busy=false
function updateSwitch(){
 commentSwitch.hidden=!page.owner
 commentSwitch.textContent=page.paused?'Turn comments on':'Turn comments off'
}
const commentSwitch=button('',async()=>{
 commentSwitch.disabled=true
 try{
  const enabled=!!page.paused
  await api('moderate',{enabled})
  page.paused=!enabled;updateSwitch()
  note(enabled?'Comments enabled.':'New comments are off. Existing comments remain visible.')
 }catch(e){alert(e.message)}
 finally{commentSwitch.disabled=false}
})
function countText(n){return n===1?'1 comment':(n||0)+' comments'}
function discussion(x){
 const panel=node('div'),head=node('div'),list=node('div'),status=node('p','Loading comments…')
 panel.className='discussion';head.className='threadHead'
 status.setAttribute('role','status')
 let pending=false
 const form=node('form'),author=node('input'),message=node('textarea'),submit=node('button',x.book?'Sign guestbook':'Post comment')
 author.value=credit.value
 author.required=message.required=true
 author.maxLength=80;message.maxLength=x.book?1000:500;message.rows=3
 author.autocomplete='name';author.name='author';message.name='message';submit.type='submit'
 const nameLabel=node('label','Your name (required)'),textLabel=node('label','Share a memory (required)')
 nameLabel.append(author);textLabel.append(message)
 form.append(nameLabel,textLabel,node('div','Everyone with the family link can see your name and comment.'),submit)
 form.hidden=true
 panel.append(head,status,form,list)
 async function load(action,body){
  if(pending)return
  pending=submit.disabled=true
  try{
   const data=await api(x.book?'guestbook':action+'?item='+x.id,body)
   if(page.owner&&body)updateActivity()
   x.commentCount=data.entries.length
   if(x.counter)x.counter.textContent=countText(x.commentCount)
   if(!panel.isConnected)return
   if(!x.book){page.paused=data.paused;updateSwitch()}
   head.replaceChildren(node('h3',(x.book?'Guestbook entries (':'Comments (')+x.commentCount+')'))
   if(page.owner)head.append(button(x.book?(data.locked?'Reopen guestbook':'Close to new entries'):data.locked?'Allow comments on photo':'Turn off for photo',()=>load('moderate',{enabled:data.locked})))
   form.hidden=data.paused||data.locked||x.commentCount>=500
   status.textContent=data.paused?'Comments are off for this memorial.':form.hidden?(x.book?'The guestbook is closed to new entries.':'Comments are closed for this photo.'):''
   if(action==='comments'&&body)message.value=''
   list.replaceChildren()
   for(const entry of data.entries){
    const row=node('article')
    row.append(node('strong',entry.author),node('time',new Date(entry.created*1000).toLocaleDateString()),node('p',entry.message))
    if(page.owner)row.append(button('Remove',()=>{
     if(confirm('Remove this comment for everyone?'))load('moderate',{remove:entry.id})
    }))
    list.append(row)
   }
  }catch(e){status.textContent=e.message}
  finally{pending=submit.disabled=false}
 }
 form.onsubmit=e=>{
  e.preventDefault()
  if(!author.value.trim()||!message.value.trim()){status.textContent='Enter your name and a comment.';return}
  load('comments',{author:author.value,message:message.value})
 }
 load('comments')
 return panel
}

function alignViewer(){
 modal.scrollTop=0
 $('body').scrollTop=0
}
document.addEventListener('fullscreenchange',()=>{
 if(!document.fullscreenElement&&modal.classList.contains('wide')){
  leaveFull()
  const toggle=modal.querySelector('.expand')
  if(toggle)toggle.textContent='Full screen'
 }
})
function leaveFull(){
 alignViewer()
 modal.classList.remove('wide')
 if(document.fullscreenElement===document.documentElement)document.exitFullscreen?.().catch(()=>{})
}
modal.onclose=()=>{
 leaveFull();current=null
 if(view)URL.revokeObjectURL(view)
 view=null;$('body').replaceChildren()
}
const photos=()=>page.items.filter(x=>x.mime.startsWith('image/'))
function stepPhoto(delta){
 if(!current)return
 const list=photos(),i=list.indexOf(current)
 if(list[i+delta])preview(list[i+delta])
}
modal.addEventListener('keydown',e=>{
 if(e.target.matches('input,textarea'))return
 if(e.key==='ArrowLeft')stepPhoto(-1)
 if(e.key==='ArrowRight')stepPhoto(1)
})
async function removePhoto(x,b){
 if(busy||!page.owner)return
 const detail=page.provider==='google'?'The uploaded copy will move to Google Drive Trash.':'The uploaded copy will be deleted from Dropbox.'
 if(!confirm('Delete “'+x.name+'” from this memorial for everyone? '+detail+' This cannot be undone in Life Recalled.'))return
 busy=true;b.disabled=true
 try{
  await api('delete',{item:x.id})
  chosen.delete(x.id);modal.close()
  page.items=page.items.filter(f=>f.id!==x.id);render()
  note('Photo deleted.');await refresh()
 }catch(e){alert(e.message)}
 finally{busy=false;b.disabled=false;selection()}
}
async function preview(x){
 const photo=x.mime.startsWith('image/'),list=photos(),i=list.indexOf(x)
 current=photo?x:null
 if(view)URL.revokeObjectURL(view)
 view=null
 const msg=node('p','Opening original…'),tools=node('div')
 tools.className='photoTools'
 show(photo?'Photo '+(i+1)+' of '+list.length:x.name,msg,tools)
 if(photo){
  $('body').append(discussion(x))
  const back=button('‹ Previous',()=>stepPhoto(-1)),next=button('Next ›',()=>stepPhoto(1))
  back.disabled=i===0;next.disabled=i===list.length-1
  const toggle=button('',()=>{
   if(modal.classList.contains('wide'))leaveFull()
   else{
    modal.classList.add('wide')
    alignViewer()
    requestAnimationFrame(alignViewer)
    // WebKit can put the document above its modal and block navigation.
    if(/Chrome\/|Firefox\//.test(navigator.userAgent)&&!(/iPad|iPhone|iPod/.test(navigator.userAgent)))
     document.documentElement.requestFullscreen?.().catch(()=>{})
   }
   label()
  })
  toggle.className='expand'
  function label(){toggle.textContent=modal.classList.contains('wide')?'Exit full screen':'Full screen'}
  label()
  if(list.length>1)tools.append(back,next)
  tools.append(toggle)
  if(page.owner && page.linked){
   const del=button('Delete photo',()=>removePhoto(x,del))
   del.className='danger';tools.append(del)
  }
 }
 try{
  const file=await original(x)
  if(!msg.isConnected||!modal.open)return
  const media=node(photo?'img':x.mime.split('/')[0])
  if(photo){
   media.alt=x.name
   let start
   media.ontouchstart=e=>{start=e.touches.length===1?e.touches[0]:null}
   media.ontouchmove=e=>{if(e.touches.length>1)start=null}
   media.ontouchend=e=>{
    if(!start)return
    const end=e.changedTouches[0],dx=end.clientX-start.clientX
    if(Math.abs(dx)>60 && Math.abs(dx)>2*Math.abs(end.clientY-start.clientY))stepPhoto(dx<0?1:-1)
    start=null
   }
  }else{media.controls=true;media.playsInline=true}
  media.onerror=async()=>{
   const unavailable=()=>media.replaceWith(node('p','Preview unavailable. Download the original to view it.'))
   if(!photo||!media.isConnected)return unavailable()
   media.onerror=unavailable
   try{
    const thumbnail=await api('file?id='+x.id+'&preview=1')
    if(!media.isConnected)return
    URL.revokeObjectURL(view)
    view=media.src=URL.createObjectURL(thumbnail)
   }catch{unavailable()}
  }
  view=media.src=URL.createObjectURL(file)
  msg.replaceWith(media)
  tools.prepend(button('Download original',()=>save(file,x.name)))
 }catch(e){msg.textContent=e.message}
}
const options=node('div'),size=node('select'),caption=node('label','Previews '),hint=node('p')
options.className='galleryOptions'
size.setAttribute('aria-label','Preview size')
for(const name of ['Small','Medium','Large'])size.append(new Option(name,name))
const largeScreen=matchMedia('(min-width: 701px)')
function applySize(){
 size.value=largeScreen.matches?'Large':'Medium'
 try{
  const saved=localStorage.lrPreviewSize
  if(['Small','Medium','Large'].includes(saved))size.value=saved
 }catch{}
 grid.dataset.size=size.value
}
size.onchange=()=>{grid.dataset.size=size.value;try{localStorage.lrPreviewSize=size.value}catch{}}
largeScreen.addEventListener('change',applySize)
applySize()
const arrange=button('Reorder photos',()=>{
 moving=moving===null?'':null
 if(moving!==null)filter='image'
 render()
})
caption.append(size);options.append(caption,arrange,commentSwitch)
hint.setAttribute('role','status')
const moveBar=node('div'),destination=node('select'),moveControls=node('div')
moveBar.className='moveBar'
destination.setAttribute('aria-label','New photo position')
const go=button('Move here',()=>{
 const target=photos()[Number(destination.value)]
 if(target&&target.id!==moving)pick(target)
})
const cancelMove=button('Cancel',()=>{moving='';render()})
moveControls.append(destination,go,cancelMove)
moveBar.append(hint,moveControls)
grid.before(options,moveBar)
function moveState(){
 moveBar.hidden=moving===null
 moveControls.hidden=!moving
 if(!moving){hint.textContent='Tap the photo you want to move.';return}
 const list=photos(),index=list.findIndex(f=>f.id===moving)
 destination.replaceChildren(...list.map((f,i)=>new Option('Position '+(i+1),String(i))))
 destination.value=String(index)
 destination.onchange=()=>{go.disabled=Number(destination.value)===index}
 go.disabled=true
 hint.textContent='Photo '+(index+1)+' selected. Choose a position or tap a different photo.'
}
async function pick(x){
 if(busy)return
 if(!moving||moving===x.id){
  moving=moving?'':x.id
  for(const tile of grid.querySelectorAll('button'))tile.setAttribute('aria-pressed',String(tile.item.id===moving))
  moveState()
  return
 }
 const source=moving,position=photos().findIndex(f=>f.id===x.id)+1
 busy=true
 for(const el of [arrange,destination,go,cancelMove])el.disabled=true
 hint.textContent='Saving photo order…'
 try{
  const updated=await api('move',{from:source,to:x.id})
  page.items=updated.items
  moving=''
  render()
  hint.textContent='Saved at position '+position+'. Tap another photo or choose Done.'
  const target=Array.from(grid.querySelectorAll('button')).find(b=>b.item?.id===source)
  if(target){target.classList.add('justMoved');target.scrollIntoView({block:'center'})}
 }catch(e){moveState();alert(e.message)}
 finally{
  busy=false
  for(const el of [arrange,destination,cancelMove])el.disabled=false
  go.disabled=!moving||photos()[Number(destination.value)]?.id===moving
  selection()
 }
}
// Cache compressed bytes only in this document. Release offscreen image URLs
// so the browser can discard decoded pixels independently of this cache.
const previews=new Map(),visible=new Set(),pending=new Set(),fallback=new Set()
let retained=0,batches=0,singles=0
function rememberPreview(id,blob){
 if(!blob?.size||blob.size>1048576||previews.has(id))return
 previews.set(id,blob);retained+=blob.size
 while(retained>12*1024*1024||previews.size>160){
  const oldest=previews.keys().next().value
  retained-=previews.get(oldest).size;previews.delete(oldest)
 }
}
function release(tile){
 visible.delete(tile)
 const img=tile.querySelector('img')
 if(img){URL.revokeObjectURL(img.src);img.remove()}
}
function paint(tile,blob){
 const label=tile.querySelector('small')
 if(!blob){label.textContent='Tap to open photo';tile.failed=true;return}
 const img=node('img');img.alt='';img.decoding='async'
 img.onerror=()=>{
  if(!img.isConnected)return
  URL.revokeObjectURL(img.src);img.remove()
  label.textContent='Open '+tile.item.mime.slice(6).toUpperCase()+' photo'
  tile.failed=true
 }
 img.onload=()=>{if(img.isConnected)label.textContent=''}
 img.src=URL.createObjectURL(blob);tile.append(img)
}
function finishPreview(id,blob){
 pending.delete(id);fallback.delete(id)
 rememberPreview(id,blob)
 for(const tile of visible)if(tile.item.id===id)paint(tile,blob)
}
async function group(ids){
 let parts
 try{parts=await api('previews',{ids})}catch{/* Retry through the individual endpoint. */}
 for(const id of ids){
  const blob=parts?.get(id)
  if(blob?.size)finishPreview(id,blob)
  else{pending.delete(id);fallback.add(id)}
 }
}
function pump(){
 const waiting=[]
 for(const tile of visible){
  const id=tile.item.id
  if(tile.failed||pending.has(id)||tile.querySelector('img'))continue
  const cached=previews.get(id)
  if(cached){paint(tile,cached);continue}
  const {top,bottom}=tile.getBoundingClientRect()
  waiting.push({id,distance:Math.max(0,top-innerHeight,-bottom)})
 }
 waiting.sort((a,b)=>a.distance-b.distance)
 const fresh=[]
 for(const {id} of waiting){
  if(!fallback.has(id)){fresh.push(id);continue}
  if(singles>=2)continue
  pending.add(id);singles++
  api('file?id='+id+'&preview=1').then(blob=>finishPreview(id,blob),()=>finishPreview(id,null))
   .finally(()=>{singles--;pump()})
 }
 while(batches<2&&fresh.length){
  const ids=fresh.splice(0,6)
  for(const id of ids)pending.add(id)
  batches++
  group(ids).finally(()=>{batches--;pump()})
 }
}
const observer=new IntersectionObserver(entries=>{
 for(const {target,isIntersecting} of entries){
  if(!isIntersecting)release(target)
  else if(!visible.has(target)&&target.isConnected){
   target.failed=false;target.querySelector('small').textContent='Loading…'
   visible.add(target)
  }
 }
 pump()
},{rootMargin:'650px 0px'})
const selectPhotos=button('Select all photos',()=>{
 for(const x of photos())chosen.add(x.id)
 for(const card of grid.children)if(card.querySelector('button').item)card.querySelector('input').checked=true
 selection()
})
const deletePhotos=button('',async()=>{
 if(!page.owner||busy||uploading||page.removing||moving!==null)return
 const ids=photos().filter(x=>chosen.has(x.id)).map(x=>x.id)
 if(!ids.length)return
 const detail=page.provider==='google'?'The selected files will move to Trash in Your Google Drive.':'The selected files will be deleted from Dropbox.'
 if(!confirm('Delete '+ids.length+(ids.length===1?' selected photo and its comments':' selected photos and their comments')+' from '+page.name+' for everyone? '+detail+' The memorial will stay open.'))return
 const progress=node('p')
 progress.setAttribute('role','status')
 const prevent=e=>e.preventDefault()
 busy=true
 $('close').disabled=true
 modal.addEventListener('cancel',prevent)
 show('Deleting photos',progress)
 let done=0,error=''
 try{
  while(done<ids.length){
   const batch=ids.slice(done,done+6)
   progress.textContent='Deleted '+done+' of '+ids.length+' photos. Please keep this page open.'
   await api('delete-photos',{ids:batch})
   done+=batch.length
   for(const id of batch)chosen.delete(id)
   page.items=page.items.filter(x=>!batch.includes(x.id))
  }
 }catch(e){error='Deletion stopped. '+e.message+' Some photos may already be deleted.'}
 try{await refresh()}catch(e){render();error+=' Refresh the gallery to check the remaining photos. '+e.message}
 finally{
  busy=false
  modal.removeEventListener('cancel',prevent)
  $('close').disabled=false
  modal.close()
  selection()
 }
 if(error)alert(error)
 else note(done+' photos deleted. The memorial is still open.')
})
deletePhotos.style.color='#952733'
$('clear').before(selectPhotos)
$('clear').after(deletePhotos)
function selection(){
 const count=photos().filter(x=>chosen.has(x.id)).length
 selectPhotos.hidden=moving!==null||!photos().length||!!filter&&filter!=='image'
 selectPhotos.disabled=count===photos().length
 deletePhotos.hidden=!page.owner||!count||moving!==null||page.removing||!page.linked
 deletePhotos.disabled=busy||uploading
 deletePhotos.textContent=(count===photos().length?'Delete all photos':'Delete selected photos')+' ('+count+')'

 $('clear').hidden=!chosen.size;$('download').disabled=!page.items.length
 $('download').textContent=chosen.size?'↓ Download selected ('+chosen.size+')':'↓ Download all (.zip)'
}
function render(){
 observer.disconnect();visible.forEach(release)
 const rows=page.items
 cover.item=photos()[0]
 cover.hidden=!cover.item
 if(cover.item)observer.observe(cover)
 if(!page.owner||photos().length<2)moving=null
 if(moving && !rows.some(x=>x.id===moving))moving=''
 const sorting=moving!==null
 updateSwitch()
 arrange.hidden=!page.owner||photos().length<2
 arrange.textContent=sorting?'Done':'Reorder photos'
 arrange.className=sorting?'primary':''
 moveState()
 $('filters').hidden=sorting
 $('upload').hidden=sorting
 grid.classList.toggle('sorting',sorting)
 for(const id of chosen)if(!rows.some(x=>x.id===id))chosen.delete(id)
 selection()
 $('filters').replaceChildren()
 for(const [k,s] of [['','All'],['image','Photos'],['video','Videos'],['audio','Audio']]){
  const total=rows.filter(x=>x.mime.startsWith(k)).length
  if(k&&!total&&filter!==k)continue
  const b=button(s+' '+total,()=>{if(filter!==k)chosen.clear();filter=k;render()})
  if(filter===k)b.className='active'
  $('filters').append(b)
 }
 grid.replaceChildren()
 for(const x of rows.filter(x=>x.mime.startsWith(filter))){
  const card=node('figure'),box=node('input'),b=button('',()=>sorting?pick(x):preview(x))
  box.type='checkbox';box.checked=chosen.has(x.id);box.ariaLabel='Select '+x.name
  box.onchange=()=>{if(box.checked)chosen.add(x.id);else chosen.delete(x.id);selection()}
  box.hidden=sorting; b.ariaLabel=(sorting?'Move ':'Open ')+x.name
  if(sorting)b.setAttribute('aria-pressed',String(x.id===moving))
  if(x.mime.startsWith('image')){
   b.append(node('small','Photo'));b.item=x
   observer.observe(b)
  }else b.append(node('span',x.mime.startsWith('audio')?'♫':'▶'))
  const footer=node('figcaption'),filename=node('div',x.name)
  filename.title=x.name;footer.append(filename)
  if(b.item){
   x.counter=node('div',countText(x.commentCount))
   footer.append(x.counter)
  }
  if(sorting)footer.prepend(node('strong','#'+(grid.children.length+1)+' '))
  card.append(box,b,footer);grid.append(card)
 }
 $('empty').hidden=!!grid.children.length
}
const tabs=node('nav'),gallery=node('div'),videoTab=node('section'),tributes=node('section')
tabs.className='memorialTabs'
tabs.setAttribute('aria-label','Memorial sections')
videoTab.className='films'
function showVideo(){
 videoTab.replaceChildren()
 const videos=page.items.filter(x=>x.mime.startsWith('video/'))
 const featured=[{drive:page.drive,title:page.videoTitle},page.secondVideo||{}]
 for(const [index,{drive:file,title:heading}] of featured.entries()){
  const slot=index+1
  if(slot===2&&!file&&(!page.owner||!page.drive))continue
  if(file){
   if(slot===2&&page.drive)videoTab.append(node('hr'))
   const base='https://drive.google.com/file/d/'+file
   const frame=node('iframe'),link=node('a','Open video in Google Drive ↗')
   frame.title=heading||'Memorial video for '+page.name
   frame.allowFullscreen=true
   frame.referrerPolicy='no-referrer'
   frame.src=base+'/preview'
   link.href=base+'/view';link.target='_blank';link.rel='noopener noreferrer'
   videoTab.append(node('h2',frame.title),frame,link)
  }else if(slot===1&&!page.secondVideo&&!videos.length)videoTab.append(node('h2','Memorial video'),node('p','No videos have been shared yet.'))
  if(page.owner){
   const edit=node('details'),field=node('input'),status=node('p')
   const title=node('input'),label=node('label','Video title')
   title.maxLength=120;title.value=heading||'';label.append(title)
   field.type='url';field.placeholder='Paste a Google Drive video link'
   field.setAttribute('aria-label','Google Drive video link')
   if(file)field.value='https://drive.google.com/file/d/'+file+'/view'
   status.setAttribute('role','status')
   const save=button('Save video',async()=>{
    const drive=field.value.trim().match(/^https:\/\/drive\.google\.com\/file\/d\/([\w-]{10,120})(?:[/?#]|$)/)?.[1]
    if(!drive){status.textContent='Paste a Google Drive file link.';return}
    save.disabled=true
    try{await api('video',{slot,drive,title:title.value});await refresh()}catch(e){status.textContent=e.message;save.disabled=false}
   })
   edit.append(node('summary',slot===2?(file?'Manage second video':'Add a second video'):(file?'Manage featured video':'Add a featured video')),node('p','Choose a video your family can view. Google Drive sharing settings still apply.'),field,label,save,status)
   if(file)edit.append(button('Remove from page',async()=>{
    if(!confirm('Remove the featured video from this page? The file stays in Drive.'))return
    try{await api('video',{slot,drive:''});await refresh()}catch(e){status.textContent=e.message}
   }))
   videoTab.append(edit)
  }
 }
 if(videos.length)videoTab.append(node('h2','Family videos'),...videos.map(x=>button('▷ '+x.name,()=>preview(x))))
}
tributes.id='tributes'
tributes.append(node('h2','Guestbook'),node('p','Share a memory, a story or a message of comfort for the family.'))
const galleryStart=$("refresh").parentElement
galleryStart.before(tabs,videoTab,gallery,tributes)
while(tributes.nextElementSibling&&!tributes.nextElementSibling.matches('.privacy'))gallery.append(tributes.nextElementSibling)
const sections=[videoTab,gallery,tributes]
const cover=button('',()=>openSection(1))
cover.id='coverPhoto'
cover.ariaLabel='Open photos'
cover.append(node('small','Loading…'))
cover.hidden=true
$('years').after(cover)
const promptChoice=node('h2','Choose a section')
promptChoice.id='chooseSection'
tabs.before(promptChoice)
const actions=$('upload').parentElement
function openSection(i){
 const landing=i===-1
 $('page').classList.toggle('landing',landing)
 promptChoice.hidden=!landing
 actions.hidden=landing
 if(!landing&&page)window.scrollTo(0,0)
 sections.forEach((section,n)=>{
  section.hidden=n!==i
  tabs.children[n].setAttribute('aria-pressed',String(n===i))
 })
 if(i!==0)videoTab.replaceChildren()
 else if(page&&!videoTab.childElementCount)showVideo()
 if(i===2&&!tributes.querySelector('.discussion'))tributes.append(discussion({book:true}))
}
const icons=['M3 4h18v16H3z M10 8l6 4-6 4z','M3 3h18v18H3z M3 17l6-6 5 5 3-3 4 4 M16 7a1 1 0 1 0 .01 0','M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5Q17 3 12 6v14']
for(const [i,title] of ['Videos','Photos','Guestbook'].entries()){
 const b=button(title,()=>openSection(i)),svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 const path=document.createElementNS(svg.namespaceURI,'path')
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true')
 path.setAttribute('d',icons[i]);svg.append(path);b.prepend(svg);tabs.append(b)
}
openSection(-1)
const credit=node('input'),signature=node('label','Your name (optional for uploads)')
credit.maxLength=80;credit.autocomplete='name';credit.id='credit'
signature.append(credit)
const sign=button('Let the organizer know I visited',async()=>{
 if(!/\p{L}/u.test(credit.value)){credit.focus();receipt.textContent='Enter your name to report your visit.';return}
 sign.disabled=true
 try{
  await api('visit',{author:credit.value})
  receipt.textContent='Thank you. The organizer can see your visit.'
 }catch(e){receipt.textContent=e.message;sign.disabled=false}
})
const receipt=node('div'),book=node('div'),activity=node('section')
receipt.setAttribute('role','status')
book.className='guestbook'
book.append(signature,node('div','Only the organizer sees the name you give for uploads or when you report a visit. Guestbook messages are visible to the family. You can browse without signing.'),sign,receipt)
gallery.prepend($('usage'),book)
activity.id='activity';activity.hidden=true
gallery.append(activity)
let revision=0
async function updateActivity(){
 const ticket=++revision
 sign.hidden=!!page.owner
 activity.hidden=!page.owner||page.removing
 if(activity.hidden)return
 const head=node('div'),list=node('div'),summary=node('p'),mark=button('Mark as seen',()=>{})
 head.className='bar'
 head.append(node('h2','Memorial activity'),button('Refresh activity',updateActivity))
 summary.setAttribute('role','status')
 summary.textContent='Checking activity…'
 activity.replaceChildren(head,summary,list,node('small','Only you see this summary. Names are self-reported. Matching names are grouped together. Visits appear only when someone reports a visit.'))
 try{
  const {stamp,results}=await api('activity')
  if(ticket!==revision)return
  const people=new Map(),storageKey='lrSeen.'+page.id
  for(const {author,kind,n,latest} of results){
   const name=author?.trim().replace(/\s+/g,' '),id=name?.toLowerCase()??null
   if(!people.has(id))people.set(id,{name:name||'Unnamed uploads',comment:0,tribute:0,upload:0,visit:0,latest})
   const row=people.get(id)
   if(kind==='visit')row.visit=Math.max(row.visit,latest)
   else row[kind]+=n
  }
  const date=t=>new Date(t*1000).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})
  function draw(seen){
   list.replaceChildren()
   let fresh=0,total=0
   for(const person of people.values()){
    const {name,comment,tribute,upload,visit,latest}=person
    const row=node('article'),posts=comment+tribute+upload
    total+=posts
    row.append(node('strong',name),node('span',posts+' post'+(posts===1?'':'s')+' · '+countText(comment)+' · '+tribute+' guestbook '+(tribute===1?'entry':'entries')+' · '+upload+' upload'+(upload===1?'':'s')))
    if(latest>seen&&seen){fresh++;row.prepend(node('b','New'))}
    row.append(node('div','Last activity · '+date(latest)+(visit&&visit!==latest?' · Reported visit '+date(visit):visit?' · Reported visit':'')))
    list.append(row)
   }
   summary.textContent=total+(total===1?' post':' posts')+(seen?' · '+fresh+(fresh===1?' entry':' entries')+' with new activity since '+date(seen):' · Most recent first')
   mark.hidden=!people.size||seen>=stamp
  }
  mark.onclick=()=>{
   try{localStorage.setItem(storageKey,String(stamp))}catch{alert('This browser cannot save your place.')}
   draw(stamp)
  }
  head.append(mark)
  let seen=0
  try{seen=Number(localStorage.getItem(storageKey))}catch{}
  draw(seen)
 }catch(e){if(ticket===revision)summary.textContent='Activity unavailable. '+e.message}
}
async function refresh(firstVisit=false){
 page=await api('page')
 currentGuest=page.invitation||''
 if(!videoTab.hidden)showVideo()
 updateActivity()
 if(firstVisit===true&&!page.owner){
  // Remember each invitation in this tab without retaining another copy of the link.
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))
  showIntro('lrIntro.family.'+btoa(String.fromCharCode(...new Uint8Array(hash))))
 }
 if(page.owner&&page.id)remember('sessionStorage',page.id,{id:page.id,name:page.name,dates:page.dates,total:page.items.length,key})
 sessionStorage.lr=key
 $('welcome').hidden=true;$('page').hidden=$('nav').hidden=false
 $('title').textContent=page.name;$('years').textContent=page.dates
 $('manage').hidden=!page.owner;$('share').hidden=!page.owner||!page.linked
 $('share').textContent=page.invited&&!currentGuest?'Family invitation':'Invite family'
 $('upload').disabled=uploading||!page.linked||page.removing
 if(page.removing){
  $('share').hidden=true
  note('Deletion paused. Family access and uploads are suspended. Open Manage memorial → Delete memorial to finish.')
 }
 $('usage').textContent=page.linked?(page.used/1e6).toFixed(1)+' MB of 2 GB used · 75 MB per file':'Connect storage in Manage memorial to begin.'
 render()
}
$('clear').onclick=()=>{chosen.clear();render()}
$('refresh').onclick=refresh
$('upload').onclick=()=>$('files').click()
$('files').onchange=async e=>{
 const files=Array.from(e.target.files),errors=[];e.target.value=''
 if(!files.length||uploading||page.removing)return
 const by=credit.value.trim()
 if(by&&!/\p{L}/u.test(by)){alert('Enter a name or leave it blank.');return}
 uploading=true
 $('upload').disabled=true;filter=''
 try{
  for(const [i,f] of files.entries()){
   if(document.body.inert)break
   note('Saving '+(i+1)+' of '+files.length+' · '+f.name)
   try{if(f.size>config.maxFile)throw Error('Over 75 MB');await api('upload?name='+encodeURIComponent(f.name),f,key,undefined,by)}
   catch(err){errors.push(f.name+' — '+err.message)}
  }
  note([files.length-errors.length+' saved to this memorial.',...errors].join('\n'));await refresh()
 }finally{uploading=false;selection();$('upload').disabled=!page.linked||page.removing}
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
 if(result==='found'){
  key='';sessionStorage.removeItem('lr')
  try{
   const entries=await api('mine',{})
   for(const entry of entries)remember('sessionStorage',entry.id,entry)
   note(entries.length?'Choose your memorial below.':'No connected memorials found. Try the Google account that created the memorial.')
  }catch(err){note(err.message)}
 }
 if(key){
  try{
   await refresh(true)
   if(result==='created'&&page.owner){
    sessionStorage.removeItem('draft')
    show('Your memorial is ready',node('p',page.name+' is connected to '+provider(page.provider)+'. Save this private organizer link somewhere safe. Use it to manage this memorial on any device.'),...link(key),node('p','Keep this link private. Use Invite family for relatives.'),button('Open collection',()=>$('modal').close()))
   }else if(result)note(result==='connected'?'Storage connected. You can now add memories.':'Connection incomplete. Check your provider settings and reconnect the original account.')
   return
  }catch(e){note(e.message);key='';sessionStorage.removeItem('lr')}
 }
 $('welcome').hidden=false
 listMine()
 for(const o of Array.from($('provider').options))if(!config[o.value])o.remove()
 if(result && sessionStorage.draft){
  const draft=JSON.parse(sessionStorage.draft)
  $('person').value=draft.name;$('dates').value=draft.dates
  if(config[draft.provider])$('provider').value=draft.provider
 }
 if(result==='filesremoved')note('Memorial permanently deleted. Its uploaded files were removed from cloud storage. The folder was kept.')
 if(result==='removed')note('Memorial permanently deleted. Your original cloud files were kept.')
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
