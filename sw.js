/* Hält die App auf dem Handy bereit, damit sie auch ohne Netz startet. Bei jeder neuen Version die Nummer erhöhen. */
const V='atemschutz-2',FREMD='atemschutz-fremd-1';
const EIGEN=['./','index.html','app.js','config.js','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png','icon-rund.png'];
const EXTRA=['https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js','https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js','https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js'];
const HOSTS=['cdn.jsdelivr.net','cdnjs.cloudflare.com','fonts.googleapis.com','fonts.gstatic.com'];
addEventListener('install',e=>e.waitUntil((async()=>{
  await (await caches.open(V)).addAll(EIGEN.map(u=>new Request(u,{cache:'reload'})));
  const f=await caches.open(FREMD);await Promise.all(EXTRA.map(async u=>{if(!await f.match(u))await f.add(new Request(u,{mode:'cors',credentials:'omit'})).catch(()=>{})}));
  await skipWaiting()})()));
addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('atemschutz-')&&k!==V&&k!==FREMD)await caches.delete(k);await clients.claim()})()));
addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);if(r.method!=='GET')return;
  if(u.origin===location.origin){e.respondWith((async()=>await(await caches.open(V)).match(r.mode==='navigate'?'index.html':r,{ignoreSearch:true})||fetch(r))());return}
  if(HOSTS.includes(u.hostname))e.respondWith((async()=>{const c=await caches.open(FREMD),h=await c.match(r.url);if(h)return h;const a=await fetch(r);if(a.ok)c.put(r.url,a.clone());return a})())});
