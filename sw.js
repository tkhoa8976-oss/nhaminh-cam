const CACHE='nhaminh-static-v12'
self.addEventListener('install',()=>self.skipWaiting())
self.addEventListener('activate',e=>{
 e.waitUntil(
  caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k))))
   .then(()=>self.clients.claim())
 )
})
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return
 const url=new URL(e.request.url)
 const isStatic=(url.origin===self.location.origin&&/\.(css|js|svg|png|webmanifest)$/.test(url.pathname))
  || url.hostname==='cdn.jsdelivr.net'
 if(isStatic){
  e.respondWith(
   caches.open(CACHE).then(cache=>cache.match(e.request).then(hit=>{
    const net=fetch(e.request).then(res=>{if(res.ok)cache.put(e.request,res.clone());return res}).catch(()=>hit)
    return hit||net
   }))
  )
  return
 }
 if(url.origin!==self.location.origin)return
 e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)))
})
