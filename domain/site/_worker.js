// Only the branded origin serves the app. Keep the URL, cookies and body intact.
export default {
 async fetch(request, env) {
  const url = new URL(request.url)
  const unavailable = () => new Response('Check the GALLERY service binding to life-recalled.', {
   status: 503, headers: {'Cache-Control':'no-store'}
  })
  if (url.hostname === 'liferecalled.arteziq.com') {
   if (!env.GALLERY) return unavailable()
   return env.GALLERY.fetch(request)
  }
  // Check the live Worker before changing DNS. Never forward visitor data here.
  if (url.hostname === 'arteziq-liferecalled.pages.dev' &&
      url.pathname === '/api/status' && request.method === 'GET') {
   if (!env.GALLERY) return new Response('GALLERY is missing from this Pages deployment.', {
    status: 503, headers: {'Cache-Control':'no-store'}
   })
   try {
    const res = await env.GALLERY.fetch(new Request('https://liferecalled.arteziq.com/api/status'))
    if (!res.ok) return unavailable()
    const {version, ready, google, dropbox} = await res.json()
    return Response.json({version, ready, google, dropbox}, {headers:{'Cache-Control':'no-store'}})
   } catch { return unavailable() }
  }
  return new Response('Life Recalled domain gateway. Use /api/status on the production Pages address to check the connection.', {
   headers:{'Content-Type':'text/plain','Cache-Control':'no-store'}
  })
 }
}
