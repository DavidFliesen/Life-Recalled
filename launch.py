import os,threading,webbrowser,time,socket
from pathlib import Path
os.chdir(Path(__file__).parent)
if Path('dropbox.env').exists():
 for line in Path('dropbox.env').read_text().splitlines():
  k,_,v=line.partition('=')
  if k in ['DBX_KEY','DBX_SECRET']:os.environ[k]=v.strip()
import server,uvicorn
def browser():
 for _ in range(60):
  try:
   with socket.create_connection(('127.0.0.1',8000),timeout=.25):pass
   webbrowser.open(server.origin+'/#'+server.owner);return
  except OSError:time.sleep(.2)
if __name__=='__main__':
 with socket.socket() as test:test.bind(('127.0.0.1',8000))
 threading.Thread(target=browser,daemon=True).start()
 uvicorn.run(server.app,host='127.0.0.1',port=8000,access_log=False)
