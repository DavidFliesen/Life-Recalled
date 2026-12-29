const $=id=>document.getElementById(id), el=(tag,text)=>{let x=document.createElement(tag);if(text)x.textContent=text;return x}
let data,page,rows=[],filter='',chosen=new Set(),busy=false
const size=n=>n<1e6?Math.ceil(n/1000)+' KB':+(n/1e6).toFixed(2)+' MB'
const note=s=>$('status').textContent=s
async function api(url,obj){
 const res=await fetch(url,obj===undefined?{}:{method:'POST',body:obj instanceof File?obj:JSON.stringify(obj)})
 if(!res.ok)throw Error((await res.json().catch(()=>({}))).detail||'Please try again.')
 return res.json()
}
window.onunhandledrejection=e=>alert(e.reason.message)
async function start(id){
 try{
 if(location.hash){let code=location.hash.slice(1);history.replaceState(null,'','/');await api('/login',{code})}
 data=await api('/pages')
 }catch(e){$('guide').textContent='Use your private link to open a memorial. Organizers can find their link in the server terminal.';return}
 $('nav').hidden=false
 for(let k of ['newPage','storage','share'])$(k).hidden=!data.admin
 $('people').replaceChildren(...data.pages.map(p=>new Option(p.name,p.id)))
 $('people').hidden=data.pages.length<2
 $('cancel').hidden=!data.pages.length
 if(!data.pages.length)return create()
 await openPage(id||localStorage.page)
 if(location.search){history.replaceState(null,'','/');note('Dropbox authorization did not finish. Your originals are still on the server.')}
}
function create(){
 $('welcome').hidden=$('create').hidden=false;$('page').hidden=true
 $('guide').textContent='Who would you like to remember?';$('create').reset();$('person').focus()
}
$('newPage').onclick=create
$('cancel').onclick=()=>openPage(page.id)
$('create').onsubmit=async e=>{e.preventDefault();await start(await api('/pages',{name:$('person').value,dates:$('dates').value}))}
$('people').onchange=e=>openPage(e.target.value)
$('exit').onclick=async()=>{await api('/logout',{});location.replace('/')}
async function openPage(id){
 page=data.pages.find(p=>p.id===id)||data.pages[0];localStorage.page=$('people').value=page.id
 $('welcome').hidden=true;$('page').hidden=false
 $('title').textContent=page.name;$('years').textContent=page.dates
 chosen.clear();filter='';rows=[];note('');render();await refresh()
}
async function refresh(){
 let p=page.id,list=await api('/list/'+p)
 if(p===page.id){rows=list;render()}
}
$('refresh').onclick=refresh
function selection(){
 $('clear').hidden=!chosen.size;$('download').disabled=!rows.length
 $('download').textContent=chosen.size?'↓ Download selected ('+chosen.size+')':'↓ Download all (.zip)'
}
$('clear').onclick=()=>{chosen.clear();render()}
function render(){
 selection()
 $('usage').textContent=size(rows.reduce((n,x)=>n+x.size,0))+' of '+size(data.quota)+' used · '+size(data.limit)+' per file'
 $('filters').replaceChildren()
 for(let [key,label] of [['','All'],['image','Photos'],['video','Videos'],['audio','Audio']]){
 let b=el('button',label+' '+rows.filter(x=>x.type.startsWith(key)).length)
 if(filter===key)b.className='active'
 b.onclick=()=>{filter=key;render()};$('filters').append(b)
 }
 const grid=$('grid');grid.replaceChildren()
 for(const x of rows.filter(x=>x.type.startsWith(filter))){
 const type=x.type.split('/')[0],url='/media/'+page.id+'/'+x.id
 let card=el('figure'),box=el('input'),b=el('button')
 box.type='checkbox';box.checked=chosen.has(x.id);box.ariaLabel='Select '+x.name
 box.onchange=()=>{if(box.checked)chosen.add(x.id);else chosen.delete(x.id);selection()}
 b.ariaLabel='Open '+x.name
 if(type!=='audio'){
 let pic=el(type==='image'?'img':'video');pic.loading='lazy';pic.muted=true;pic.playsInline=true;pic.preload='metadata';pic.onerror=()=>pic.replaceWith(el('small','Open file'));pic.src=url+(type==='image'?'?thumb=true':'#t=0.1');b.append(pic)
 }
 if(type!=='image')b.append(el('span',type==='audio'?'♫':'▶'))
 b.onclick=()=>{
 let v=el(type==='image'?'img':type),a=el('a','↓ Download original · '+size(x.size))
 v.controls=true;v.playsInline=true;v.onerror=()=>v.replaceWith(el('p','Preview unavailable on this device. Download the original to open it.'));v.src=url
 a.href=url+'?save=true';a.download=x.name;show(x.name,v,a)
 }
 card.append(box,b,el('figcaption',x.name));grid.append(card)
 }
 $('empty').hidden=!!grid.children.length
}
function show(title,...nodes){$('heading').textContent=title;$('body').replaceChildren(...nodes);$('modal').showModal()}
$('close').onclick=()=>$('modal').close()
$('modal').onclose=()=>$('body').replaceChildren()
function btn(text,fn){let b=el('button',text);b.onclick=fn;return b}
$('share').onclick=()=>{
 let i=el('input');i.readOnly=true;i.value=location.origin+'/#'+page.invite
 show('Invite family',el('p','Anyone who receives this link can add and download memories for '+page.name+'. Share it privately.'),i,btn('Copy link',async e=>{i.select();await navigator.clipboard.writeText(i.value);e.target.textContent='Copied'}),btn('Replace link',async()=>{if(confirm('Disable all previous family invitations for this page?')){await api('/rotate/'+page.id,{});$('modal').close();await start(page.id);$('share').click()}}))
}
$('storage').onclick=async()=>{
 await refresh()
 let remaining=rows.filter(x=>!x.synced).length
 let nodes=[el('p','Originals are saved on this server. Dropbox can also hold a copy of every memorial in this installation, including future uploads. Only connect an account trusted by all families.'),el('p','Dropbox app folder → Life Recalled → '+page.id)]
 if(!data.ready)nodes.push(el('p','Organizer setup required. Follow the Dropbox steps in README.md, then restart the server.'))
 else if(!data.linked)nodes.push(btn('Connect Dropbox',async()=>location.assign(await api('/connect',{}))))
 else nodes.push(el('p',remaining+' files pending for this memorial. Reopen Storage to check progress.'),btn('Retry pending copies',async()=>{await api('/retry',{});$('modal').close();note('Copy requested. Check Storage again shortly.')}),btn('Disconnect',async()=>{if(confirm('Stop future copies? Existing Dropbox files will remain.')){await api('/disconnect',{});location.reload()}}))
 show('Storage',...nodes)
}
$('upload').onclick=()=>$('files').click()
$('files').onchange=async e=>{
 const files=Array.from(e.target.files),errors=[];e.target.value=''
 if(!files.length)return
 const p=page.id;filter=''
 for(let k of ['upload','people','newPage','exit'])$(k).disabled=true
 try{
 for(let [i,f] of files.entries()){
 note('Saving '+(i+1)+' of '+files.length+' · '+f.name)
 try{if(f.size>data.limit)throw Error('Over '+size(data.limit));await api('/add/'+p+'?name='+encodeURIComponent(f.name),f)}
 catch(err){errors.push(f.name+' — '+err.message)}
 }
 note([files.length-errors.length+' saved to this memorial.',...errors].join('\n'));await refresh()
 }finally{for(let k of ['upload','people','newPage','exit'])$(k).disabled=false}
}
$('download').onclick=()=>{
 if(chosen.size===1){location.assign('/media/'+page.id+'/'+[...chosen][0]+'?save=true');return}
 let form=el("form");form.method="post";form.action="/zip/"+page.id
 for(let id of chosen){let i=el("input");i.name="id";i.value=id;form.append(i)}form.hidden=true;document.body.append(form);form.submit();form.remove()
 note('Preparing the ZIP. Large collections may take a few minutes.')
}
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js')
start()
