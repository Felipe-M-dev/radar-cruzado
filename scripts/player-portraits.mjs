/* Local portrait discovery and approval. No automatic publication or installs. */
import {readFileSync,writeFileSync,mkdirSync,existsSync,realpathSync,renameSync,rmSync,mkdtempSync} from 'node:fs';
import {resolve,dirname,relative,isAbsolute,join,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {parseArgs} from 'node:util';
import {homedir,tmpdir} from 'node:os';
import {playerPhotos,photoLicenseUrl} from '../public/players-data.mjs';
import {managedPlayerPhotos} from '../public/player-portraits-managed.mjs';
import {profileFor} from '../public/sports.mjs';
import {apiProfileFor} from '../public/api-profiles.mjs';
const ROOT=fileURLToPath(new URL('../',import.meta.url));
const readJSON=p=>JSON.parse(readFileSync(p,'utf8'));
const json=(p,value)=>writeFileSync(p,JSON.stringify(value,null,2)+'\n','utf8');
const safeId=id=>typeof id==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)&&!['constructor','prototype'].includes(id);
const safeText=v=>typeof v==='string'&&v.trim().length>0&&v.length<=1000&&!/[\u0000-\u001f]/.test(v);
const https=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}};
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const normalize=v=>String(v??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
const cleanMarkup=s=>String(s??'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
const paused=ms=>new Promise(r=>setTimeout(r,ms));
const providerImage=id=>Number.isSafeInteger(id)&&id>0?'https://media.api-sports.io/football/players/'+id+'.png':null;
const providers=['commons','api'];
export function inventory(players,photos=playerPhotos,root=ROOT){
 return players.filter(p=>!['salida_oficial','descartado'].includes(p.status)).map(p=>{
  const photo=Object.hasOwn(photos,p.id)?photos[p.id]:null;const covered=Boolean(photo&&existsSync(resolve(root,'public',photo.photo)));
  const bio=profileFor(p),ref=apiProfileFor(p,bio);
  const candidates=(ref?.records||[]).filter(r=>providerImage(r.id)).map(r=>({
   provider:'api',id:r.id, name:r.name||r.fullName||p.name,birthDate:r.birthDate??null,
   image:providerImage(r.id),source:'https://www.api-football.com/documentation-v3',
   identity:ref.status==='linked'?'Identidad asociada; revisar imagen':'Identidad por revisar',license:'Permiso no acreditado'
  }));
  return {id:p.id,name:p.name,status:p.status,birthDate:bio.birthDate??ref?.fallback('birthDate')??null,covered,photo:covered?photo.photo:null,candidates};
 });
}
export function apiCandidates(payload,row){
 if(!Array.isArray(payload?.response)|| (payload.errors&&Object.keys(payload.errors).length))throw Error('API-Football: respuesta con errores o incompleta');
 const wanted=normalize(row.name).split(' '),last=wanted.at(-1),first=wanted[0];
 return payload.response.flatMap(({player:p}={})=>{
  if(!p||!providerImage(p.id))return [];
  const actual=normalize([p.firstname,p.lastname,p.name].filter(Boolean).join(' ')).split(' ');
  if(!actual.includes(last)||!actual.includes(first))return [];
  const date=p.birth?.date??null;
  if(row.birthDate&&date&&date!==row.birthDate)return [];
  return [{provider:'api',id:p.id,name:[p.firstname,p.lastname].filter(Boolean).join(' ')||p.name||'',birthDate:date,
    image:providerImage(p.id),source:'https://www.api-football.com/documentation-v3',identity:'Coincidencia de búsqueda; revisar identidad',license:'Permiso no acreditado'}];
 }).slice(0,8);
}
export function commonsCandidates(payload){
 if(payload?.error)throw Error('Commons: '+(payload.error.code||'error')+' · '+(payload.error.info||'Sin detalle'));
 if(!payload?.query&&!Object.hasOwn(payload??{},'batchcomplete'))throw Error('Commons: respuesta incompleta');
 return Object.values(payload?.query?.pages??{}).flatMap(p=>{
  const i=p.imageinfo?.[0],meta=i?.extmetadata||{};
  const image=https(i?.thumburl||i?.url),source=https(i?.descriptionurl);
  if(!image||!source||!['image/jpeg','image/png','image/webp'].includes(i.mime))return [];
  if(new URL(image).hostname!=='upload.wikimedia.org'||new URL(source).hostname!=='commons.wikimedia.org')return [];
  const get=k=>cleanMarkup(meta[k]?.value);
  return [{provider:'commons',id:p.pageid,name:p.title,source,image,identity:'Resultado de búsqueda; revisar quién aparece',
    license:get('LicenseShortName')||'Por verificar',author:get('Artist'),date:get('DateTimeOriginal'),description:get('ImageDescription').slice(0,300)}];
 }).slice(0,8);
}
const mergeCandidates=(...groups)=>[...new Map(groups.flat().map(c=>[c.provider+':'+c.id,c])).values()];
async function query(provider,row,key){
 const parts=normalize(row.name).split(' ');
 const surname=parts.at(-1).length>=4?parts.at(-1):parts.slice(1).join(' ');
 const params=provider==='api'?{search:surname}:{
  action:'query',format:'json',generator:'search',gsrsearch:'"'+row.name+'"',gsrnamespace:'6',gsrlimit:'8',
  prop:'imageinfo',iiprop:'url|mime|extmetadata',iiurlwidth:'240'
 };
 if(provider==='api'&&params.search.length<4)return [];
 const url=new URL(provider==='api'?'https://v3.football.api-sports.io/players/profiles':'https://commons.wikimedia.org/w/api.php');
 url.search=new URLSearchParams(params).toString();
 const r=await fetch(url,{headers:provider==='api'?{'x-apisports-key':key}:{'User-Agent':'DatosCruzadosPortraitReview/1.0 (manual local football media review)'},redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error(provider+': HTTP '+r.status);
 const d=await r.json();
 return provider==='api'?apiCandidates(d,row):commonsCandidates(d);
}
function externalFolder(path){
 const folder=resolve(path);
 // Resolve existing parents too: a symlink must not turn a local review folder into a public asset directory.
 let parent=folder;while(!existsSync(parent))parent=dirname(parent);
 const resolved=resolve(realpathSync(parent),relative(parent,folder)),rel=relative(realpathSync(ROOT),resolved);
 if(!rel||(!rel.startsWith('..'+sep)&&rel!=='..'&&!isAbsolute(rel)))throw Error('Usa una carpeta fuera del repositorio para la revisión.');
 return folder;
}
export function gallery(rows,root=ROOT){
 const section=row=>{
  const draft=c=>escape(JSON.stringify({id:row.id,name:row.name,image:https(c.image)||'',source:https(c.source)||'',author:c.author||'',
   license:photoLicenseUrl(c.license)?c.license:'',rightsEvidence:'',identityConfirmed:false,reuseConfirmed:false,year:null}));
  const suggestions=row.candidates.map(c=>'<article><a href="'+escape(https(c.image)||'#')+'" target="_blank" rel="noopener noreferrer"><img loading="lazy" referrerpolicy="no-referrer" src="'+escape(https(c.image)||'')+'" alt="Candidato sin confirmar"></a><strong>'+escape(c.name)+'</strong><small>'+escape((c.provider==='api'?'ID '+c.id+' · ':'')+(c.birthDate||c.date||'Fecha no registrada'))+'</small><small>'+escape(c.identity)+'</small><small>'+escape(c.license)+'</small><small>'+escape(c.author||'')+'</small><a href="'+escape(https(c.source)||'#')+'" target="_blank" rel="noopener noreferrer">Fuente / licencia</a><button type="button" class="pick" data-draft="'+draft(c)+'">Seleccionar candidato</button></article>').join('');
  const search='https://commons.wikimedia.org/w/index.php?search='+encodeURIComponent(row.name)+'&title=Special:MediaSearch&type=image';
  return '<section data-covered="'+row.covered+'"><h2>'+escape(row.name)+'</h2><p>'+escape(row.id)+' · '+escape(row.status)+' · '+escape(row.birthDate||'Nacimiento por verificar')+'</p>'+(row.covered?'<img class="local" src="'+escape(pathToFileURL(resolve(root,'public',row.photo)).href)+'" alt="Foto existente">':'<a href="'+escape(search)+'" target="_blank" rel="noopener noreferrer">Buscar en Commons</a><div class="candidates">'+(suggestions||'<p>Sin candidatos; buscar también en clubes o federaciones.</p>')+'</div>')+'</section>';
 };
 const total=rows.length,covered=rows.filter(r=>r.covered).length;
 return '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Revisión de retratos · Datos Cruzados</title><style>body{font:15px system-ui;color:#172b4d;background:#f2f5fa;max-width:1100px;margin:auto;padding:16px}h1,h2{color:#003da5}h2{font-size:18px;margin:0}section{background:#fff;border:1px solid #dce4ef;border-radius:12px;margin:12px 0;padding:16px}a{color:#03469e}p,small{color:#46576c;overflow-wrap:anywhere}small,strong{display:block}.candidates{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-top:12px}article{display:grid;align-content:start;gap:5px;padding:10px;border:1px solid #ddd;border-radius:8px;min-width:0}img{width:100%;height:135px;object-fit:contain;background:#edf3fa;border-radius:8px}.local{width:85px;height:100px}summary{cursor:pointer}button{font:inherit;padding:8px;border:1px solid #b8cbe7;border-radius:7px;color:#003da5;background:#fff;cursor:pointer}button[aria-pressed=true]{background:#e1ecff;border-color:#003da5;font-weight:700}button:disabled{opacity:.45;cursor:default}</style><h1>Revisión de retratos</h1><p>'+covered+' / '+total+' con fotografía local. Los resultados son candidatos, no fotos aprobadas. Las miniaturas externas se solicitan al abrir esta galería local; no se publican en el sitio.</p><p>Compara nombre, fecha de nacimiento, identidad visual y derechos antes de aprobar. Una imagen genérica del proveedor no cuenta como retrato.</p><button id="export" type="button" disabled>Descargar borrador de selección (0)</button><p>El borrador no confirma identidad ni permisos: completa la revisión antes de importar.</p>'+rows.filter(r=>!r.covered).map(section).join('')+'<details><summary>Fotografías ya incorporadas ('+covered+')</summary>'+rows.filter(r=>r.covered).map(section).join('')+'</details><script>const picks=new Map();const buttons=[...document.querySelectorAll(".pick")];const download=document.getElementById("export");function refresh(){for(const b of buttons){const d=JSON.parse(b.dataset.draft);const active=picks.get(d.id)?.image===d.image;b.setAttribute("aria-pressed",String(active));b.textContent=active?"Seleccionado":"Seleccionar candidato"}download.disabled=!picks.size;download.textContent="Descargar borrador de selección ("+picks.size+")"}for(const b of buttons){b.onclick=()=>{const d=JSON.parse(b.dataset.draft);if(picks.get(d.id)?.image===d.image)picks.delete(d.id);else picks.set(d.id,d);refresh()}}download.onclick=()=>{const a=document.createElement("a");const url=URL.createObjectURL(new Blob([JSON.stringify([...picks.values()],null,2)],{type:"application/json"}));a.href=url;a.download="approved-draft.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};refresh();</script></html>';
}
export function approvedImageUrl(value){
 const url=https(value);if(!url)return null;
 const u=new URL(url);
 if(u.hostname==='upload.wikimedia.org'&&u.pathname.startsWith('/wikipedia/commons/'))return url;
 if(u.hostname==='media.api-sports.io'&&/^\/football\/players\/\d+\.png$/.test(u.pathname))return url;
 return null;
}
export function approvalPlan(items,rows,photos=playerPhotos,{allowProviderReference=false}={}){
 if(!Array.isArray(items)||!items.length)throw Error('El manifiesto debe contener una lista no vacía.');
 const seen=new Set();
 return items.map(item=>{
  const {id,name,image,source,author,license,rightsEvidence,identityConfirmed,reuseConfirmed,year}=item||{};
  const row=rows.find(r=>r.id===id);
  if(!safeId(id)||!row||row.name!==name||seen.has(id)||Object.hasOwn(photos,id))throw Error('Identidad desconocida, duplicada o fotografía existente: '+id);
  seen.add(id);
  // Reference is not a license grant. Require explicit opt-in, a reviewed
  // matching birth date, and the exact provider image associated with its ID.
  if(item.providerReference===true){
   const expected=providerImage(item.providerId);
   const linked=(row.candidates||[]).filter(c=>c.provider==='api'&&c.identity==='Identidad asociada; revisar imagen');
   if(!allowProviderReference||identityConfirmed!==true||reuseConfirmed!==false||item.referenceAccepted!==true||
     !expected||image!==expected||source!==expected||!row.birthDate||item.birthDate!==row.birthDate||
     (linked.length&&!linked.some(c=>c.id===item.providerId))||
     license||author||rightsEvidence||year!=null)throw Error('Referencia API no aceptada o identidad/condiciones inconsistentes: '+id);
   return {id,image,record:{photo:'players/'+id+'.webp',photoSource:expected,photoProvider:'API-Football',
     photoAuthor:'Autor no identificado',photoLicense:'Derechos de terceros no verificados',
     photoTerms:'https://www.api-football.com/terms',
     photoChanges:'Retrato de referencia de API-Football. Fecha de fotografía no verificada. Imagen redimensionada y comprimida a WebP.'}};
  }
  if(identityConfirmed!==true||reuseConfirmed!==true||!safeText(image)||!https(source)||!safeText(author)||!safeText(rightsEvidence)||
    !(photoLicenseUrl(license)||license==='Permiso de reutilización'))throw Error('Faltan confirmaciones, fuente, autor, licencia o prueba de derechos: '+id);
  if(/^https?:/i.test(image)&&!approvedImageUrl(image))throw Error('URL de imagen no admitida; usa un archivo local: '+id);
  if(year!=null&&(!Number.isInteger(year)||year<1900||year>2100))throw Error('Año de fotografía inválido: '+id);
  return {id,image,record:{photo:'players/'+id+'.webp',photoSource:https(source),photoAuthor:author.trim(),photoLicense:license,
    photoChanges:(year?'Fotografía de '+year+'. ':'')+'Imagen redimensionada y comprimida a WebP.'}};
 });
}
async function downloadApproved(url,target){
 const r=await fetch(url,{redirect:'error',headers:{'User-Agent':'DatosCruzadosPortraitReview/1.0 (approved image import)'},signal:AbortSignal.timeout(20000)});
 if(!r.ok||!r.body)throw Error('Descarga de imagen aprobada: HTTP '+r.status);
 const limit=10*1024*1024, chunks=[];let count=0;
 for await(const chunk of r.body){count+=chunk.length;if(count>limit)throw Error('Imagen superior a 10 MB.');chunks.push(chunk)}
 writeFileSync(target,Buffer.concat(chunks),{flag:'wx'});
}
const converter=String.raw`import sys
from PIL import Image, ImageOps
with Image.open(sys.argv[1]) as im:
    if im.format not in ("JPEG","PNG","WEBP") or im.width*im.height > 25000000 or min(im.size)<32: raise ValueError("Imagen no admitida")
    im=ImageOps.exif_transpose(im)
    im.thumbnail((480,600))
    im.convert("RGBA" if "A" in im.getbands() or "transparency" in im.info else "RGB").save(sys.argv[2], "WEBP", quality=85)
`;
async function publish(plan,manifest){
 const stage=mkdtempSync(join(tmpdir(),'dc-portraits-'));
 const generated=resolve(ROOT,'public/player-portraits-managed.mjs');
 const moved=[];
 try{
  for(const p of plan){
   const url=approvedImageUrl(p.image);
   const image=url?join(stage,p.id+'.source'):resolve(dirname(manifest),p.image);
   if(url){await downloadApproved(url,image);await paused(500);}
   const target=resolve(ROOT,'public',p.record.photo);
   if(existsSync(target))throw Error('No se sobrescribe '+p.record.photo);
   const r=spawnSync(process.env.PYTHON||'python',['-c',converter,image,join(stage,p.id+'.webp')],{encoding:'utf8',windowsHide:true});
   if(r.status!==0)throw Error('Conversión fallida para '+p.id+'. Se requiere Python con Pillow instalado y una imagen válida. No se publicaron fotos.');
  }
  const records={...managedPlayerPhotos,...Object.fromEntries(plan.map(p=>[p.id,p.record]))};
  const next='// Generated by scripts/player-portraits.mjs only after identity and reuse approval.\nexport const managedPlayerPhotos = '+JSON.stringify(records,null,2)+';\n';
  // Stage every image before touching the repo; write exclusively to avoid overwrite.
  for(const p of plan){
   const target=resolve(ROOT,'public',p.record.photo);
   writeFileSync(target,readFileSync(join(stage,p.id+'.webp')),{flag:'wx'});moved.push(target);
  }
  const temporary=generated+'.tmp';
  let owned=false;try{writeFileSync(temporary,next,{flag:'wx'});owned=true;renameSync(temporary,generated)}finally{if(owned&&existsSync(temporary))rmSync(temporary)}
 }catch(e){for(const path of moved)rmSync(path,{force:true});throw e}finally{rmSync(stage,{recursive:true,force:true})}
}
async function main(){
 const {positionals,values}=parseArgs({allowPositionals:true,options:{out:{type:'string'},lookup:{type:'string'},limit:{type:'string'},manifest:{type:'string'},apply:{type:'boolean'},refresh:{type:'boolean'},'allow-provider-reference':{type:'boolean'}}});
 const [cmd='scan',...rest]=positionals;if(rest.length||!['scan','approve'].includes(cmd))throw Error('Uso: scan [--lookup commons|api|all] | approve --manifest ARCHIVO [--apply]');
 const rows=inventory(readJSON(resolve(ROOT,'data/editorial.json')).players);
 if(cmd==='approve'){
  if(!values.manifest)throw Error('Indica --manifest.');
  const manifest=resolve(values.manifest);externalFolder(dirname(manifest));
  const plan=approvalPlan(readJSON(manifest),rows,playerPhotos,{allowProviderReference:values['allow-provider-reference']===true});
  if(plan.some(p=>p.record.photoProvider))console.log('Retratos de referencia API-Football: derechos de terceros no verificados.');
  if(values.apply)await publish(plan,manifest);
  console.log((values.apply?'Incorporadas localmente: ':'Vista previa, sin cambios: ')+plan.map(p=>p.id).join(', '));return;
 }
 if(values.apply||values.manifest||values['allow-provider-reference'])throw Error('Las aprobaciones corresponden al comando approve.');
 const output=externalFolder(values.out||join(homedir(),'Downloads','datos-cruzados-retratos'));
 mkdirSync(output,{recursive:true});
 const selected=values.lookup==='all'?providers:values.lookup?[values.lookup]:[];
 if(selected.some(p=>!providers.includes(p)))throw Error('Proveedor inválido.');
 const limit=Number(values.limit??8);if(!Number.isInteger(limit)||limit<1||limit>30)throw Error('El límite debe ser de 1 a 30.');
 const key=process.env.API_FOOTBALL_KEY;if(selected.includes('api')&&!key)throw Error('Falta API_FOOTBALL_KEY; no se ejecutaron solicitudes.');
 const cachePath=join(output,'candidates-cache.json');
 const cache=existsSync(cachePath)?readJSON(cachePath):{};
 const missing=rows.filter(r=>!r.covered);
 for(const provider of selected){
  let calls=0;
  for(const row of missing){
   const cacheKey=provider+':'+row.id+':'+row.name+':'+(row.birthDate||'');
   // Existing manually associated IDs are already candidates.
   if(provider==='api'&&row.candidates.some(c=>c.identity==='Identidad asociada; revisar imagen'))continue;
   if(!values.refresh&&Object.hasOwn(cache,cacheKey))continue;
   if(calls>=limit)break;
   if(calls)await paused(provider==='api'?7000:1000);
   calls++;
   try{cache[cacheKey]=await query(provider,row,key);json(cachePath,cache);console.log(provider+' · '+row.name+': '+cache[cacheKey].length+' candidatos')}
   catch(e){console.log('Búsqueda pausada · '+e.message+'; los resultados anteriores se conservan.');break}
  }
 }
 for(const row of missing){
  const keys=providers.map(p=>p+':'+row.id+':'+row.name+':'+(row.birthDate||''));
  row.candidates=mergeCandidates(...keys.map(k=>Array.isArray(cache[k])?cache[k]:[]),row.candidates);
 }
 json(join(output,'inventory.json'),rows);
 writeFileSync(join(output,'index.html'),gallery(rows),'utf8');
 const template=join(output,'approval-template.json');
 if(!existsSync(template))json(template,missing.map(p=>({id:p.id,name:p.name,image:'',source:'',author:'',license:'',rightsEvidence:'',identityConfirmed:false,reuseConfirmed:false,year:null})));
 console.log(rows.filter(r=>r.covered).length+'/'+rows.length+' con foto local; '+missing.filter(r=>r.candidates.length).length+' pendientes con candidatos.');
 console.log('Galería: '+join(output,'index.html'));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error(e.message);process.exitCode=1});
