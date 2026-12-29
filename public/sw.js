self.addEventListener('install',e=>e.waitUntil(caches.open('shell1').then(c=>c.addAll(['/','/style.css','/app.js','/logo.png','/192.png']))))
self.addEventListener('fetch',e=>{if(e.request.method==='GET'&&['/','/style.css','/app.js','/logo.png','/192.png'].includes(new URL(e.request.url).pathname))e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)))})
