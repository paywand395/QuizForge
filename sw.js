const C='pdiv-shell-v11';
const SHELL=['index.html','app-manifest.json','icons/icon-180.png','icons/icon-192.png','fonts/Inter-Regular.otf','fonts/Inter-SemiBold.otf','fonts/Inter-Bold.otf','fonts/InterDisplay-Bold.otf','fonts/NotoKufiArabic-500.woff2','fonts/NotoKufiArabic-700.woff2'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(SHELL)));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))));self.clients.claim()});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(u.hostname==='cdn.jsdelivr.net'&&u.pathname.includes('/posters/')){e.respondWith(caches.open(C).then(c=>c.match(e.request).then(r=>r||fetch(e.request).then(n=>{c.put(e.request,n.clone());return n}))));return}
  if(e.request.method!=='GET'||u.origin!==location.origin)return;
  if(u.pathname.endsWith('.mp4')||u.pathname.endsWith('manifest.json'))return; // always from network (videos need range requests)
  if(u.pathname.includes('/posters/')){e.respondWith(caches.open(C).then(c=>c.match(e.request).then(r=>r||fetch(e.request).then(n=>{c.put(e.request,n.clone());return n}))));return}
  e.respondWith(fetch(e.request).then(n=>{caches.open(C).then(c=>c.put(e.request,n.clone()));return n}).catch(()=>caches.match(e.request).then(r=>r||caches.match('index.html'))));
});
