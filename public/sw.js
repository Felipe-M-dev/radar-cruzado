// Datos Cruzados: only a small, non-data offline fallback is stored.
// Never cache the HTML application, modules, editorial snapshot or API responses.
const CACHE_PREFIX='datos-cruzados-offline-';
const CACHE=CACHE_PREFIX+'v1';
const FALLBACK=new URL('offline.html',self.registration.scope).href;
const ICON=new URL('favicon.png',self.registration.scope).href;
const ROOT=new URL('./',self.registration.scope);
const INDEX=new URL('index.html',ROOT);
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll([FALLBACK,ICON])));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys
    .filter(key=>key.startsWith(CACHE_PREFIX)&&key!==CACHE).map(key=>caches.delete(key)))));
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||req.mode!=='navigate')return;
  const url=new URL(req.url);
  if(url.origin!==ROOT.origin||![ROOT.pathname,INDEX.pathname].includes(url.pathname))return;
  // Live navigation always goes to the network. Only a network exception shows fallback.
  event.respondWith(fetch(req,{cache:'no-store'}).catch(async()=>{
    const cached=await caches.open(CACHE).then(cache=>cache.match(FALLBACK)).catch(()=>null);
    return cached||new Response('Datos Cruzados: no hay conexión. Vuelve a intentarlo con internet.',{
      status:503,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}
    });
  }));
});
// The fallback artwork is the only non-navigation asset that may be served offline.
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method==='GET'&&req.url===ICON&&req.mode!=='navigate'){
    event.respondWith(fetch(req).catch(async()=>{
      const cached=await caches.open(CACHE).then(cache=>cache.match(ICON)).catch(()=>null);
      return cached||new Response('',{status:503});
    }));
  }
});
