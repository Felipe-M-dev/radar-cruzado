// Installation is optional and explicitly initiated by the visitor.
export function setupPwa({win=window,doc=document,nav=navigator}={}){
  const help=doc.getElementById('install-help'),button=doc.getElementById('install-app');
  if(!help||!button)return;
  let promptEvent=null;
  const standalone=win.matchMedia?.('(display-mode: standalone)')?.matches||nav.standalone===true;
  if(standalone)help.hidden=true;
  win.addEventListener('beforeinstallprompt',event=>{
    if(help.hidden)return;
    event.preventDefault();promptEvent=event;button.hidden=false;
  });
  button.addEventListener('click',async()=>{
    if(!promptEvent)return;
    const event=promptEvent;promptEvent=null;button.hidden=true;
    try{await event.prompt();await event.userChoice}catch{/* browser menu instructions remain available */}
  });
  win.addEventListener('appinstalled',()=>{promptEvent=null;button.hidden=true;help.hidden=true});
  if(win.isSecureContext&&nav.serviceWorker){
    // No registration in insecure environments, no external requests, no auto-install prompt.
    const register=()=>nav.serviceWorker.register('./sw.js',{scope:'./'}).catch(()=>{});
    if(doc.readyState==='complete')register();
    else win.addEventListener('load',register,{once:true});
  }
}
if(typeof window!=='undefined'&&typeof document!=='undefined'&&typeof navigator!=='undefined')setupPwa();
