import os, secrets, sqlite3, json, zipfile, shutil, tempfile, time, threading, re, asyncio
from pathlib import Path
from urllib.parse import urlencode,quote
from contextlib import contextmanager
import httpx
from fastapi import FastAPI, Request, HTTPException, BackgroundTasks
from fastapi.responses import FileResponse, RedirectResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image,ImageOps
from starlette.background import BackgroundTask
os.umask(0o077)
root=Path(os.getenv('DATA','data')).resolve()
root.mkdir(parents=True,exist_ok=True)
origin=os.getenv('ORIGIN','http://localhost:8000').rstrip('/')
key=os.getenv('DBX_KEY')
secret=os.getenv('DBX_SECRET')
limit=int(os.getenv('ITEM_MB','100'))*1000000
quota=int(os.getenv('TOTAL_MB','2000'))*1000000
if not 0<limit<=140000000: raise ValueError('ITEM_MB must be 1–140')
token=lambda:secrets.token_urlsafe(24)
admin=root/'owner'
if not admin.exists(): admin.write_text(token())
owner=admin.read_text().strip()
print('Private organizer URL:',origin+'/#'+owner,flush=True)
app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None)
@contextmanager
def db():
 c=sqlite3.connect(root/'gallery.sqlite',timeout=15)
 c.row_factory=sqlite3.Row
 try:
  with c: yield c
 finally:c.close()
with db() as c:
 c.executescript('''create table if not exists pages(id text primary key,name text,dates text,invite text unique);
 create table if not exists files(id text primary key,page text,name text,type text,size integer,synced integer default 0);
 create table if not exists config(k text primary key,v text);''')
def get(k):
 with db() as c:
  v=c.execute('select v from config where k=?',(k,)).fetchone()
  return v[0] if v else ''
def put(k,v):
 with db() as c:c.execute('insert or replace into config values(?,?)',(k,v))
def check(ok,status=403,msg='Open your private invitation link again.'):
 if not ok: raise HTTPException(status,msg)
def auth(r,p=None):
 a=r.cookies.get('lr','')
 if a==owner:return True
 if p:
  with db() as c:check(c.execute('select 1 from pages where id=? and invite=?',(p,a)).fetchone())
  return False
 raise HTTPException(403,'Organizer access required')
@app.middleware('http')
async def guard(r,call):
 if r.method=='POST' and r.headers.get('origin')!=origin:return JSONResponse({'detail':'Wrong origin'},403)
 res=await call(r)
 res.headers.update({'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",'Cache-Control':'private, no-store'})
 return res
@app.post('/login')
async def login(r:Request):
 a=(await r.json())['code']
 with db() as c:check(a==owner or c.execute('select 1 from pages where invite=?',(a,)).fetchone())
 res=JSONResponse(True)
 res.set_cookie('lr',a,secure=origin.startswith('https'),httponly=True,samesite='lax',max_age=604800)
 return res
@app.post('/logout')
def logout():
 res=JSONResponse(True);res.delete_cookie('lr');return res
@app.get('/pages')
def pages(r:Request):
 a=r.cookies.get('lr','')
 with db() as c:
  rows=[dict(x) for x in c.execute('select * from pages where ?=? or invite=? order by rowid desc',(a,owner,a))]
 check(a==owner or rows)
 return dict(pages=rows,admin=a==owner,ready=bool(key and secret),linked=bool(get('refresh')),limit=limit,quota=quota)
@app.post('/pages')
async def create(r:Request):
 auth(r);d=await r.json();p=secrets.token_hex(6)
 check(0<len(d['name'].strip())<=80 and len(d['dates'])<=80,400,'Check name and dates')
 with db() as c:c.execute('insert into pages values(?,?,?,?)',(p,d['name'].strip(),d['dates'],token()))
 return p
@app.post('/rotate/{p}')
def rotate(p:str,r:Request):
 auth(r)
 with db() as c:c.execute('update pages set invite=? where id=?',(token(),p))
 return True
@app.get('/list/{p}')
def listing(p:str,r:Request):
 auth(r,p)
 with db() as c:return [dict(x) for x in c.execute('select * from files where page=? order by rowid desc',(p,))]
def item(p,f,r):
 auth(r,p)
 with db() as c:x=c.execute('select * from files where page=? and id=?',(p,f)).fetchone()
 check(x,404,'File unavailable');return x
@app.get('/media/{p}/{f}')
def media(p:str,f:str,r:Request,save:bool=False,thumb:bool=False):
 x=item(p,f,r);small=root/(f+'.jpg')
 if thumb and small.exists():return FileResponse(small,media_type='image/jpeg')
 return FileResponse(root/f,media_type=x['type'],filename=x['name'] if save else None)
formats={'jpg':'image/jpeg','jpeg':'image/jpeg','png':'image/png','gif':'image/gif','webp':'image/webp','heic':'image/heic','heif':'image/heif','mp4':'video/mp4','mov':'video/quicktime','webm':'video/webm','m4v':'video/mp4','mp3':'audio/mpeg','m4a':'audio/mp4','wav':'audio/wav','aac':'audio/aac','ogg':'audio/ogg','flac':'audio/flac'}
def thumbnail(f):
 try:
  with Image.open(root/f) as im:
   if im.width*im.height>55000000:return
   im.thumbnail((680,680));ImageOps.exif_transpose(im).convert('RGB').save(root/(f+'.jpg'),quality=85)
 except Exception: (root/(f+'.jpg')).unlink(missing_ok=True)
slots=asyncio.Semaphore(3)
@app.post('/add/{p}')
async def add(p:str,r:Request,b:BackgroundTasks,name:str):
 auth(r,p)
 name=re.sub(r'[^\w .()-]','_',name)[-110:].strip()
 kind=formats.get(name.rsplit('.',1)[-1].lower()) if '.' in name else None
 check(kind,415,'Unsupported file extension')
 n=int(r.headers.get('content-length','0'))
 check(0<n<=limit,413,'Empty file or file too large')
 f=secrets.token_hex(12)
 async with slots:
  try:
   with db() as c:
    check(c.execute('select 1 from pages where id=?',(p,)).fetchone(),404,'Missing page')
    check(c.execute('select coalesce(sum(size),0) from files where page=?',(p,)).fetchone()[0]+n<=quota,413,'Collection full')
   check(shutil.disk_usage(root).free>n+100000000,507,'Server disk full')
   with open(root/f,'xb') as out:
    async for chunk in r.stream():
     check(out.tell()+len(chunk)<=n,413,'Upload too large');out.write(chunk)
    check(out.tell()==n,400,'Incomplete file')
   if kind.startswith('image'):await asyncio.to_thread(thumbnail,f)
   with db() as c:
    c.execute('begin immediate')
    check(c.execute('select coalesce(sum(size),0) from files where page=?',(p,)).fetchone()[0]+n<=quota,413,'Collection full')
    c.execute('insert into files values(?,?,?,?,?,0)',(f,p,name,kind,n))
  except BaseException:
   for file in [root/f,root/(f+'.jpg')]:file.unlink(missing_ok=True)
   raise
 if get('refresh'):b.add_task(sync)
 return f
@app.post('/zip/{p}')
async def archive(p:str,r:Request):
 auth(r,p);ids=set((await r.form()).getlist('id'))
 rows=[x for x in listing(p,r) if not ids or x['id'] in ids]
 check(rows,400,'Nothing selected')
 def build():
  check(shutil.disk_usage(root).free>sum(x['size'] for x in rows)+100000000,507,'Insufficient temporary disk space')
  fd,path=tempfile.mkstemp(dir=root);os.close(fd)
  try:
   with zipfile.ZipFile(path,'w') as z:
    for i,x in enumerate(rows):z.write(root/x['id'],str(i+1).zfill(4)+'-'+x['name'])
   return FileResponse(path,filename='Life-Recalled.zip',background=BackgroundTask(os.remove,path))
  except BaseException:os.remove(path);raise
 return await asyncio.to_thread(build)
redirect=origin+'/callback'
@app.post('/connect')
def connect(r:Request):
 auth(r);check(key and secret and not get('refresh'),400,'Check Dropbox setup')
 state=token();put('state',state);put('expires',str(time.time()+600))
 return 'https://www.dropbox.com/oauth2/authorize?'+urlencode(dict(client_id=key,redirect_uri=redirect,response_type='code',token_access_type='offline',state=state))
def exchange(**kw):
 return httpx.post('https://api.dropboxapi.com/oauth2/token',data=kw,auth=(key,secret),timeout=30).raise_for_status().json()
@app.get('/callback')
def callback(r:Request,b:BackgroundTasks,state:str='',code:str=''):
 auth(r);check(state and state==get('state') and time.time()<float(get('expires')))
 put('state','')
 if not code:return RedirectResponse('/?failed')
 try:put('refresh',exchange(grant_type='authorization_code',code=code,redirect_uri=redirect)['refresh_token'])
 except Exception:return RedirectResponse('/?failed')
 b.add_task(sync)
 return RedirectResponse('/',background=b)
lock=threading.Lock()
def sync():
 with lock:
  try:
   if not get('refresh'):return
   with db() as c:rows=c.execute('select * from files where synced=0').fetchall()
   if not rows:return
   access=exchange(grant_type='refresh_token',refresh_token=get('refresh'))['access_token']
   for x in rows:
    if not get('refresh'):return
    path='/Life Recalled/'+x['page']+'/'+x['id']+'-'+x['name']
    headers={'Authorization':'Bearer '+access,'Content-Type':'application/octet-stream','Content-Length':str(x['size']),'Dropbox-API-Arg':json.dumps(dict(path=path,mode='overwrite',mute=True))}
    with open(root/x['id'],'rb') as src:
     httpx.post('https://content.dropboxapi.com/2/files/upload',headers=headers,content=iter(lambda:src.read(262144),b''),timeout=120).raise_for_status()
    with db() as c:c.execute('update files set synced=1 where id=?',(x['id'],))
  except Exception:print('Dropbox transfer pending. Check connection and available space.',flush=True)
@app.post('/retry')
def retry(r:Request,b:BackgroundTasks):
 auth(r);b.add_task(sync);return True
@app.post('/disconnect')
def disconnect(r:Request):
 auth(r);put('state','');put('refresh','')
 with lock:
  with db() as c:c.execute('update files set synced=0')
 return True
app.mount('/',StaticFiles(directory='public',html=True))
