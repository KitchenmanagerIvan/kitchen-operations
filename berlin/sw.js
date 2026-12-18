// Service worker: makes the app installable. Always tries the network first,
// and skips the browser's 10-minute copy, so a reload shows the newest version; falls back to the saved copy when offline.
const CACHE='prep-ber-v1'; // change together with ?v= in index.html
self.addEventListener('install',e=>{self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
// Phone notifications (help requests) – arrive even when the app is closed
self.addEventListener('push',e=>{let d={};try{d=e.data?e.data.json():{}}catch(x){d={body:e.data&&e.data.text()}}
  e.waitUntil(self.registration.showNotification(d.title||'Kitchen Operations',{body:d.body||'',tag:d.tag,renotify:true,icon:'../app-icon-192.png',badge:'../app-icon-192.png',data:{url:new URL(d.url||'./',self.registration.scope).href},vibrate:[200,100,200]}))});
self.addEventListener('notificationclick',e=>{e.notification.close();const url=e.notification.data&&e.notification.data.url||self.registration.scope;
  e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(ws=>{for(const w of ws){if(w.url.startsWith(self.registration.scope)&&'focus' in w){w.navigate(url).catch(()=>{});return w.focus()}}return clients.openWindow(url)}))});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin||/\.(png|jpg|svg|ico|webmanifest)(\?|$)/.test(r.url))return;
  e.respondWith(fetch(r,{cache:'no-cache'}).then(res=>{const c=res.clone();caches.open(CACHE).then(x=>x.put(r,c));return res}).catch(()=>caches.match(r).then(m=>m||caches.match('./'))))});
