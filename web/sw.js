// Do not cache invitations, provider callbacks or family media.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('fetch',event=>{
 if(event.request.mode==='navigate')event.respondWith(fetch(event.request).catch(()=>new Response('Reconnect to the internet to open Life Recalled.',{headers:{'Content-Type':'text/plain'}})))
})
