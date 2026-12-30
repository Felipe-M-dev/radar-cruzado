/* Review and import exact-ID 2024 portraits, independent of the active squad. */
import {existsSync,readFileSync,writeFileSync,mkdirSync,mkdtempSync,renameSync,rmSync} from 'node:fs';
import {resolve,join,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {homedir,tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {parseArgs} from 'node:util';
import {apiMatchDetails as archive} from '../public/api-match-details-data.mjs';
import {matchPortraitFor} from '../public/match-lineup-reference.mjs';
import {historicalPortraits2024} from '../public/historical-portraits-2024.mjs';
import {rivalInventory,rivalGallery,rivalTeams} from './historical-rival-gallery.mjs';
const ROOT=fileURLToPath(new URL('../',import.meta.url));
const providerUrl=id=>'https://media.api-sports.io/football/players/'+id+'.png';
const escape=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function inventory(find=matchPortraitFor,exists=existsSync){
 return archive.players.map(p=>{
  const match=find(p.id);
  const covered=!!match&&exists(resolve(ROOT,'public',match.photo.photo));
  return {...p,covered,image:providerUrl(p.id),photo:covered?match.photo.photo:null};
 });
}
export function approvalPlan(ids,rows=inventory(),registered=historicalPortraits2024){
 if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)throw Error('Selección vacía o duplicada.');
 return ids.map(id=>{
  const p=rows.find(r=>r.id===id);
  if(!Number.isSafeInteger(id)||!p||p.covered||Object.hasOwn(registered,id))throw Error('ID no disponible: '+id);
  return {id,name:p.name,record:{photo:'players/historical-2024/'+id+'.webp',photoSource:providerUrl(id),photoProvider:'API-Football',photoAuthor:'Autor no identificado',photoLicense:'Derechos de terceros no verificados',photoTerms:'https://www.api-football.com/terms',photoChanges:'Retrato de referencia; año de fotografía no verificado. Redimensionado y comprimido a WebP.'}};
 });
}
// Validate every ID before touching disk. Resume only skips images already
// covered locally; missing files with an existing registry record still fail.
export function resumablePlan(ids,rows,registered=historicalPortraits2024){
 if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)throw Error('Selección vacía o duplicada.');
 const byId=new Map(rows.map(r=>[r.id,r]));
 for(const id of ids)if(!Number.isSafeInteger(id)||!byId.has(id))throw Error('ID no disponible: '+id);
 const skipped=ids.filter(id=>byId.get(id).covered),pending=ids.filter(id=>!byId.get(id).covered);
 return {skipped,plan:pending.length?approvalPlan(pending,rows,registered):[]};
}
export async function publishBatches(plan,size,registered,publisher=publish,onProgress=()=>{}){
 let committed=0,current=registered;
 for(let i=0;i<plan.length;i+=size){
  const batch=plan.slice(i,i+size);
  current=await publisher(batch,current);
  committed+=batch.length;onProgress(committed,plan.length);
 }
 return current;
}
export function gallery(rows){
 const missing=rows.filter(p=>!p.covered);
 return '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="referrer" content="no-referrer"><title>Retratos UC 2024</title><style>body{font:16px system-ui;color:#152e50;background:#f2f5fa;max-width:1100px;margin:auto;padding:15px}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px}label{display:grid;gap:8px;background:white;padding:14px;border:1px solid #cbd9ec;border-radius:10px}img{width:100%;height:142px;object-fit:contain;background:#edf3fa}button{padding:12px;color:#003da5;font:inherit;margin:10px 0}small{color:#526274}</style><h1>Retratos UC 2024</h1><p>'+rows.filter(p=>p.covered).length+'/'+rows.length+' con fotografía local. '+missing.length+' pendientes.</p><p>Selecciona solo retratos reales que correspondan al jugador. No selecciones siluetas, fotos equivocadas o imágenes que no carguen. Son referencias del proveedor: año y derechos de terceros no verificados.</p><button id="save" disabled>Exportar selección (0)</button><main>'+missing.map(p=>'<label><img src="'+escape(p.image)+'" alt="" loading="lazy"><strong>'+escape(p.name)+'</strong><small>ID API '+p.id+'</small><span><input type="checkbox" value="'+p.id+'"> Identidad visual revisada</span></label>').join('')+'</main><script>const save=document.getElementById("save");const picks=()=>[...document.querySelectorAll("input:checked:not(:disabled)")].map(x=>Number(x.value));function update(){save.disabled=!picks().length;save.textContent="Exportar selección ("+picks().length+")"}document.addEventListener("change",update);for(const img of document.querySelectorAll("img")){const fail=()=>{const cb=img.closest("label").querySelector("input");cb.checked=false;cb.disabled=true;img.alt="Imagen no disponible";update()};img.addEventListener("error",fail);if(img.complete&&!img.naturalWidth)fail()}save.onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(picks())],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="uc-2024-portraits-approved.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};</script></html>';
}
async function download(id,target){
 const response=await fetch(providerUrl(id),{redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!response.ok||!response.body)throw Error('HTTP '+response.status+' · '+id);
 const chunks=[];let size=0;
 for await(const chunk of response.body){size+=chunk.length;if(size>10*1024*1024)throw Error('Imagen excede 10 MB');chunks.push(chunk)}
 writeFileSync(target,Buffer.concat(chunks),{flag:'wx'});
}
const converter=`import sys
from PIL import Image, ImageOps
with Image.open(sys.argv[1]) as im:
    if im.format not in ("JPEG","PNG","WEBP") or im.width*im.height>25000000 or min(im.size)<32: raise ValueError("Imagen inválida")
    im=ImageOps.exif_transpose(im)
    im.thumbnail((480,600))
    im.convert("RGBA" if "A" in im.getbands() or "transparency" in im.info else "RGB").save(sys.argv[2],"WEBP",quality=85)
`;
async function publish(plan,registered=historicalPortraits2024){
 const stage=mkdtempSync(join(tmpdir(),'dc-uc2024-')),moved=[];
 const generated=resolve(ROOT,'public/historical-portraits-2024.mjs'),temporary=generated+'.tmp';let owned=false;
 try{
  for(const p of plan){
   const target=resolve(ROOT,'public',p.record.photo);
   if(existsSync(target))throw Error('No se sobrescribe '+p.record.photo);
   const src=join(stage,p.id+'.png'),dest=join(stage,p.id+'.webp');
   await download(p.id,src);
   const r=spawnSync(process.env.PYTHON||'python',['-c',converter,src,dest],{encoding:'utf8',windowsHide:true});
   if(r.status!==0)throw Error('Conversión fallida para '+p.name+'; usa Python con Pillow.');
   console.log('Preparado: '+p.name);
  }
  const records={...registered,...Object.fromEntries(plan.map(p=>[p.id,p.record]))};
  const next='// Generated by scripts/historical-portraits.mjs after manual portrait review.\nexport const historicalPortraits2024 = '+JSON.stringify(records,null,2)+';\n';
  writeFileSync(temporary,next,{flag:'wx'});owned=true;
  mkdirSync(resolve(ROOT,'public/players/historical-2024'),{recursive:true});
  for(const p of plan){
   const target=resolve(ROOT,'public',p.record.photo);
   writeFileSync(target,readFileSync(join(stage,p.id+'.webp')),{flag:'wx'});moved.push(target);
  }
  renameSync(temporary,generated);
  return records;
 }catch(e){for(const target of moved)rmSync(target,{force:true});throw e}
 finally{if(owned)rmSync(temporary,{force:true});rmSync(stage,{recursive:true,force:true})}
}
async function main(){
 const {positionals,values}=parseArgs({allowPositionals:true,options:{scope:{type:'string'},resume:{type:'boolean'},'batch-size':{type:'string'},out:{type:'string'},manifest:{type:'string'},apply:{type:'boolean'},'allow-provider-reference':{type:'boolean'}}});
 const cmd=positionals[0]||'scan';if(positionals.length>1||!['scan','approve'].includes(cmd))throw Error('Uso: scan [--scope uc|rivals] | approve --scope uc|rivals --manifest ARCHIVO [--apply --allow-provider-reference]');
 const scope=values.scope||'uc';
 if(!['uc','rivals'].includes(scope))throw Error('Alcance inválido: usa uc o rivals.');
 const rows=scope==='rivals'?rivalInventory():inventory();
 if(cmd==='scan'){
  if(values.apply||values.manifest||values['allow-provider-reference']||values.resume||values['batch-size'])throw Error('Opciones de aprobación no válidas al escanear.');
  const dir=resolve(values.out||join(homedir(),scope==='rivals'?'Downloads/datos-cruzados-retratos-rivales-2024':'Downloads/datos-cruzados-retratos-2024'));
  const rel=relative(ROOT,dir);if(!isAbsolute(rel)&&!rel.startsWith('..'))throw Error('Usa una carpeta fuera del repositorio.');
  mkdirSync(dir,{recursive:true});
  writeFileSync(join(dir,'index.html'),scope==='rivals'?rivalGallery(rows):gallery(rows),'utf8');
  if(scope==='rivals'){
   for(const t of rivalTeams(rows))console.log(t.name+': '+t.covered+'/'+t.total+' con foto local.');
   console.log('Los jugadores de varios clubes se cuentan una sola vez en el total.');
  }
  console.log(rows.filter(p=>p.covered).length+'/'+rows.length+' con foto local. Galería: '+join(dir,'index.html'));return;
 }
 if(!values.manifest)throw Error('Indica --manifest.');
 const ids=JSON.parse(readFileSync(resolve(values.manifest),'utf8'));
 const {plan,skipped}=values.resume?resumablePlan(ids,rows):{plan:approvalPlan(ids,rows),skipped:[]};
 const size=values['batch-size']===undefined?Math.max(plan.length,1):Number(values['batch-size']);
 if(!Number.isSafeInteger(size)||size<1||size>10000)throw Error('Tamaño de lote inválido.');
 if(skipped.length)console.log('Ya tienen foto local, omitidos: '+skipped.length);
 if(values.apply){
  if(!values['allow-provider-reference'])throw Error('Se requiere --allow-provider-reference (derechos no verificados).');
  try{await publishBatches(plan,size,historicalPortraits2024,publish,(n,total)=>console.log('Lotes guardados: '+n+'/'+total))}
  catch(e){throw Error(e.message+' · Los lotes anteriores se conservan. Reintenta con --resume.')}
 }
 console.log((values.apply?'Incorporados localmente: ':'Vista previa: ')+plan.length+' retratos.');
 for(const p of plan)console.log(p.id+' · '+p.name);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error(e.message);process.exitCode=1});
