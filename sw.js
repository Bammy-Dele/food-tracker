// Keeps the app opening without internet. Uses the newest version whenever there is a connection.
const N='food-tracker-3',F=['./','index.html','config.js','supabase.js','sync.js','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(N).then(c=>c.addAll(F)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('food-tracker-')&&x!=N).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!='GET'||new URL(r.url).origin!=location.origin)return;
  e.respondWith(fetch(r).then(x=>{if(x.ok){const y=x.clone();e.waitUntil(caches.open(N).then(c=>c.put(r,y)))}return x}).catch(async()=>await caches.match(r,{ignoreSearch:true})||(r.mode=='navigate'?caches.match('./'):Response.error())))});
