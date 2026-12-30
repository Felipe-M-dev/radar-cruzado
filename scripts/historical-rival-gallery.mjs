/* Private gallery for exact provider IDs from rival 2024 lineups. */
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {apiMatchDetails as archive} from '../public/api-match-details-data.mjs';
import {apiFootballArchive as season} from '../public/api-football-data.mjs';
import {matchPortraitFor} from '../public/match-lineup-reference.mjs';
const ROOT=fileURLToPath(new URL('../',import.meta.url));
const providerUrl=id=>'https://media.api-sports.io/football/players/'+id+'.png';
const names={2315:'Colo-Colo',2321:'Unión Española',2325:'Everton',2326:'Unión La Calera',2329:'Audax Italiano',2337:'Ñublense',2343:'Deportes Copiapó'};
const clubName=id=>names[id]||season.teams[id]||String(id);
export function rivalInventory(find=matchPortraitFor,exists=existsSync){
 const players=new Map(), ucNames=new Map(archive.players.map(p=>[p.id,p.name]));
 for(const match of archive.matches)for(const lineup of match.lineups){
  if(lineup.team===archive.team)continue;
  for(const p of lineup.players){
   if(!Number.isSafeInteger(p.id)||p.id<=0)continue;
   if(!players.has(p.id))players.set(p.id,{id:p.id,name:ucNames.get(p.id)||p.name,teams:new Map()});
   const row=players.get(p.id);
   if(!ucNames.has(p.id)&&p.name.length>row.name.length)row.name=p.name;
   if(!row.teams.has(lineup.team))row.teams.set(lineup.team,{id:lineup.team,name:clubName(lineup.team),starts:0,called:0,played:0});
   const team=row.teams.get(lineup.team);
   team.called++;if(p.started)team.starts++;if(p.played)team.played++;
  }
 }
 return [...players.values()].map(p=>{
  const match=find(p.id),covered=!!match&&exists(resolve(ROOT,'public',match.photo.photo));
  return {...p,teams:[...p.teams.values()].sort((a,b)=>a.name.localeCompare(b.name,'es')),covered,photo:covered?match.photo.photo:null,image:providerUrl(p.id)};
 }).sort((a,b)=>a.name.localeCompare(b.name,'es')||a.id-b.id);
}
export function rivalTeams(rows){
 const clubs=new Map();
 for(const p of rows)for(const t of p.teams){
  if(!clubs.has(t.id))clubs.set(t.id,{id:t.id,name:t.name,total:0,covered:0});
  const club=clubs.get(t.id);club.total++;if(p.covered)club.covered++;
 }
 return [...clubs.values()].sort((a,b)=>a.name.localeCompare(b.name,'es'));
}
// Serialize to inert JSON (including literal '<' and JS line separators).
const embedded=v=>JSON.stringify(v).replace(/[<>&\u2028\u2029]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
export function rivalGallery(rows){
 const clubs=rivalTeams(rows);
 return '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Retratos rivales 2024 · Datos Cruzados</title><style>'+CSS+'</style><h1>Retratos rivales · 2024</h1><p>'+rows.filter(p=>p.covered).length+'/'+rows.length+' jugadores únicos con foto local · '+clubs.length+' equipos.</p><p>Selecciona un club y revisa sus retratos. Marca únicamente las imágenes correctas, no siluetas ni homónimos. Referencias API-Football; año y derechos de terceros no verificados.</p><div class="toolbar"><label>Equipo <select id="team" aria-label="Equipo rival"></select></label><label><input id="starters" type="checkbox"> Solo titulares históricos</label><button id="save" disabled>Exportar selección (0)</button><button id="clear" disabled>Limpiar selección</button></div><p id="status" aria-live="polite"></p><main id="gallery"></main><script id="inventory" type="application/json">'+embedded({rows,clubs})+'</script><script>'+CLIENT+'</script></html>';
}
const CSS=`*{box-sizing:border-box}body{font:15px system-ui;color:#142e50;background:#f2f5fa;max-width:1140px;margin:auto;padding:16px}h1{color:#003da5;margin:8px 0}p,small{color:#46576c;overflow-wrap:anywhere}.toolbar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;position:sticky;top:0;padding:12px;background:#fff;border:1px solid #cbd9ec;border-radius:10px;z-index:1}select,button{font:inherit;color:#003da5;padding:8px 12px;border:1px solid #afc2df;background:white;border-radius:8px}button:disabled{opacity:.5}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(164px,1fr));gap:12px}article{display:grid;gap:6px;align-content:start;background:#fff;padding:12px;border:1px solid #cbd9ec;border-radius:10px;min-width:0}img{width:100%;height:128px;object-fit:contain;background:#edf3fa;border-radius:6px}strong,small{overflow-wrap:anywhere}label{cursor:pointer}article:has(input:checked){border-color:#003da5;background:#edf4fe}@media(max-width:420px){main{grid-template-columns:repeat(2,minmax(0,1fr))}.toolbar{position:static}}`;
const CLIENT=`
const {rows,clubs}=JSON.parse(document.getElementById("inventory").textContent),picked=new Set();
const team=document.getElementById("team"),starters=document.getElementById("starters"),save=document.getElementById("save"),clear=document.getElementById("clear"),grid=document.getElementById("gallery"),status=document.getElementById("status");
const make=(tag,str)=>{const el=document.createElement(tag);if(str!==undefined)el.textContent=str;return el};
for(const c of clubs){const o=make("option",c.name+" · "+c.covered+"/"+c.total+" con foto");o.value=String(c.id);team.append(o)}
const preferred=clubs.find(c=>c.id===2323&&c.covered<c.total)||clubs.find(c=>c.covered<c.total)||clubs[0];if(preferred)team.value=String(preferred.id);
function refresh(){save.disabled=!picked.size;clear.disabled=!picked.size;save.textContent="Exportar selección ("+picked.size+")"}
function render(){
 const id=Number(team.value),club=clubs.find(c=>c.id===id);grid.replaceChildren();if(!club)return;
 const candidates=rows.filter(r=>!r.covered&&r.teams.some(t=>t.id===id&&(!starters.checked||t.starts>0)))
 .sort((a,b)=>{const x=a.teams.find(t=>t.id===id),y=b.teams.find(t=>t.id===id);return y.starts-x.starts||y.played-x.played||a.name.localeCompare(b.name,"es")});
 status.textContent=club.name+" · "+club.covered+"/"+club.total+" con foto local · "+candidates.length+" pendientes en esta vista";
 for(const p of candidates){
  const t=p.teams.find(x=>x.id===id),card=make("article"),image=make("img"),check=make("input"),label=make("label");
  check.type="checkbox";check.disabled=true;check.checked=picked.has(p.id);image.alt="";image.loading="lazy";
  image.addEventListener("load",()=>{check.checked=picked.has(p.id);check.disabled=false});
  image.addEventListener("error",()=>{check.disabled=true;check.checked=false;picked.delete(p.id);image.alt="Imagen no disponible";refresh()});
  check.addEventListener("change",()=>{if(check.checked)picked.add(p.id);else picked.delete(p.id);refresh()});
  label.append(check,document.createTextNode(" Identidad visual revisada"));
  card.append(image,make("strong",p.name),make("small","ID API "+p.id),make("small",t.starts+" titularidades · "+t.called+" convocatorias"),label);
  if(p.teams.length>1)card.append(make("small","También: "+p.teams.filter(x=>x.id!==id).map(x=>x.name).join(", ")));
  grid.append(card);image.src=p.image;
 }
 if(!candidates.length)grid.append(make("p","No hay retratos pendientes en esta selección."));
 refresh();
}
team.addEventListener("change",render);starters.addEventListener("change",render);
clear.onclick=()=>{picked.clear();render()};
save.onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify([...picked].sort((a,b)=>a-b))],{type:"application/json"}));const a=make("a");a.href=url;a.download="rivales-2024-portraits-approved.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
render();
`;
