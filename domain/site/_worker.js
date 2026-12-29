// Keep the incoming URL, authorization header and streaming body intact.
// The existing service mints its callback and links from the incoming origin.
export default {
 async fetch(request,env){
  const url=new URL(request.url)
  if(url.hostname!=='liferecalled.arteziq.com'){
   return new Response('Life Recalled domain gateway. Open https://liferecalled.arteziq.com after DNS activation.',{headers:{'Content-Type':'text/plain','Cache-Control':'no-store'}})
  }
  return env.GALLERY.fetch(request)
 }
}
