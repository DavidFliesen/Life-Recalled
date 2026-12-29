import os,tempfile,zipfile,io,unittest
from unittest.mock import patch,Mock
from urllib.parse import parse_qs,urlsplit
tmp=tempfile.TemporaryDirectory()
os.environ.update(DATA=tmp.name,DBX_KEY='test',DBX_SECRET='test',ITEM_MB='1',TOTAL_MB='2',ORIGIN='http://testserver')
from fastapi.testclient import TestClient
import server as s
def client(code):
 c=TestClient(s.app,headers={'origin':s.origin})
 assert c.post('/login',json={'code':code}).is_success
 return c
class Test(unittest.TestCase):
 def test_flow(self):
  c=client(s.owner)
  p,q=[c.post('/pages',json={'name':k,'dates':''}).json() for k in ['one','two']]
  g=client(c.get('/pages').json()['pages'][1]['invite'])
  assert g.get('/list/'+q).status_code==403
  assert g.post('/connect').status_code==403
  assert g.post('/add/'+p+'?name=test.png',content=b'a'*1000001).status_code==413
  inputs=[s.Path('public/192.png').read_bytes()]+[s.Path('/tmp/t.'+k).read_bytes() if os.path.exists('/tmp/t.'+k) else b'fixture' for k in ['wav','mp4']]
  ids=[g.post('/add/'+p+'?name=test.'+k,content=v).json() for k,v in zip(['png','wav','mp4'],inputs)]
  for f,v in zip(ids,inputs):
   url='/media/'+p+'/'+f
   assert c.get(url+'?save=true').content==v
   assert g.get(url,headers={'range':'bytes=0-4'}).content==v[:5]
  for count in (2,3):
   res=g.post('/zip/'+p,data={'id':ids[:count]} if count==2 else {})
   z=zipfile.ZipFile(io.BytesIO(res.content))
   assert [z.read(n) for n in z.namelist()]==inputs[:count][::-1]
  state=parse_qs(urlsplit(c.post('/connect').json()).query)['state'][0]
  assert c.get('/callback?code=x&state=no').status_code==403
  with patch.object(s,'exchange',side_effect=[{'refresh_token':'r'},{'access_token':'a'}]),patch.object(s.httpx,'post',return_value=Mock()) as transfer:
   c.get('/callback?code=x&state='+state)
   assert transfer.call_count==3
   assert all(x['synced'] for x in c.get('/list/'+p).json())
  c.post('/disconnect')
  c.post('/rotate/'+p)
  assert g.get('/list/'+p).status_code==403
if __name__=='__main__':unittest.main()
