import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {setupPwa} from '../public/pwa.mjs';
import {buildMatchPreview,buildMatchPreviewSummary} from '../public/match-preview.mjs';
import {availableCalendars} from '../public/head-to-head.mjs';
import {fixtureFor} from '../public/sports.mjs';
const read=file=>readFileSync(new URL('../public/'+file,import.meta.url));
test('PWA has local icons, safe scope, manifest and correctly sized share artwork',()=>{
 const manifest=JSON.parse(read('manifest.webmanifest'));
 assert.equal(manifest.scope,'./');assert.equal(manifest.start_url,'./');assert.equal(manifest.display,'standalone');
 assert.ok(manifest.icons.some(i=>i.purpose==='maskable'));
 for(const icon of manifest.icons){
  assert.match(icon.src,/^(?:icons\/)?[a-z0-9-]+\.png$/);
  const b=read(icon.src),[w,h]=icon.sizes.split('x').map(Number);
  assert.equal(b.readUInt32BE(16),w);assert.equal(b.readUInt32BE(20),h);
 }
 const card=read('social-card.png');assert.equal(card.readUInt32BE(16),1200);assert.equal(card.readUInt32BE(20),630);
 const html=read('index.html').toString();
 assert.match(html,/<link rel="manifest" href="manifest.webmanifest">/);
 assert.match(html,/<script type="module" src="pwa.mjs"><\/script>/);
 assert.match(html,/id="install-app"[^>]*hidden/);
 assert.match(html,/<!-- site-metadata:start -->\s*<!-- site-metadata:end -->/);
 assert.match(read('offline.html').toString(),/name="robots" content="noindex"/);
 assert.match(read('_headers').toString(),/worker-src 'self'; manifest-src 'self'/);
});
test('PWA install button prompts only after a user action, with manual instructions as fallback',async()=>{
 const events={},clicks={},registered=[];
 const help={hidden:false},button={hidden:true,addEventListener:(name,fn)=>{clicks[name]=fn}};
 const win={isSecureContext:true,matchMedia:()=>({matches:false}),addEventListener:(name,fn)=>{events[name]=fn}};
 const doc={readyState:'complete',getElementById:id=>id==='install-help'?help:button};
 const nav={serviceWorker:{register:(url,opts)=>{registered.push([url,opts]);return Promise.resolve()}}};
 setupPwa({win,doc,nav});
 assert.deepEqual(registered,[['./sw.js',{scope:'./'}]]);
 let prompted=0,prevented=0;
 events.beforeinstallprompt({preventDefault:()=>prevented++,prompt:async()=>{prompted++},userChoice:Promise.resolve({outcome:'dismissed'})});
 assert.equal(prevented,1);assert.equal(prompted,0);assert.equal(button.hidden,false);
 await clicks.click();assert.equal(prompted,1);assert.equal(button.hidden,true);assert.equal(help.hidden,false);
 await clicks.click();assert.equal(prompted,1);
 events.appinstalled();assert.equal(help.hidden,true);
});
test('service worker keeps only offline fallback, does not intercept API or live datasets',async()=>{
 const handlers={},removed=[],precache=[];
 let network=true,response=new Response('live',{status:200}),fallback=new Response('Sin conexión');
 const cache={addAll:async urls=>precache.push(...urls),match:async url=>url.endsWith('offline.html')?fallback:new Response('icon')};
 const context={URL,Response,self:{registration:{scope:'https://example.test/'},addEventListener:(name,fn)=>(handlers[name]??=[]).push(fn)},
  caches:{open:async()=>cache,keys:async()=>['datos-cruzados-offline-v0','datos-cruzados-offline-v1','another-app'],delete:async key=>removed.push(key)},
  fetch:async()=>{if(!network)throw Error('offline');return response}};
 runInNewContext(read('sw.js').toString(),context);
 let promise;
 handlers.install[0]({waitUntil:p=>promise=p});await promise;
 handlers.activate[0]({waitUntil:p=>promise=p});await promise;
 assert.deepEqual(precache,['https://example.test/offline.html','https://example.test/favicon.png']);
 assert.deepEqual(removed,['datos-cruzados-offline-v0']);
 const request=(path,mode='navigate',method='GET')=>{
  const req={url:new URL(path,'https://example.test/').href,mode,method};
  let result;
  for(const fn of handlers.fetch)fn({request:req,respondWith:p=>{assert.equal(result,undefined);result=p}});
  return result;
 };
 for(const path of ['/api/state','/api/health','/snapshot.js','/calendar-data.mjs','/history-data.mjs','/styles.css','/other'])assert.equal(request(path),undefined,path);
 assert.equal(request('/','navigate','POST'),undefined);
 assert.equal(request('https://other.test/'),undefined);
 assert.equal(await request('/'),response);
 response=new Response('server failure',{status:503});assert.equal((await request('/')).status,503);
 network=false;
 assert.equal(await request('/?source=app'),fallback);
 assert.equal(await request('/index.html'),fallback);
 assert.equal(await (await request('/favicon.png','no-cors')).text(),'icon');
 assert.equal(request('/api/state','cors'),undefined);
});
test('home preview shares the reference probabilities without calculating full evaluation or individual metrics',()=>{
 const now=Date.parse('2026-12-27T12:00:00Z'),calendars=availableCalendars(),match=fixtureFor(undefined,now);
 if(match)assert.ok(match.homeTeam&&match.awayTeam);
 const summary=buildMatchPreviewSummary(calendars,match,{now});
 const full=buildMatchPreview(calendars,match,{now});
 assert.deepEqual(summary.forecast,full.forecast);
 assert.deepEqual(summary.reference,full.reference);
 assert.equal(Object.hasOwn(summary,'evaluation'),false);
 assert.equal(Object.hasOwn(summary,'highlights'),false);
 const absent=buildMatchPreviewSummary(calendars,null,{now});assert.equal(absent.match,null);assert.equal(absent.forecast,null);
});
