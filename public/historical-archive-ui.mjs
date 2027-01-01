import {tacticalPresentation} from './tactical-lineups.mjs';
import {UC,LEAGUE,display,stat,createArchiveLoader,selectFixtures,standingsMessages,adaptHistoricalDetail} from './historical-archive.mjs';
import {createMatchDetailRenderer} from './api-match-details-ui.mjs';
import {referenceClub,referencePhase} from './api-football-ui.mjs';
import {teamIdentity,matchIdentity} from './team-identity.mjs';
import {matchPortraitFor} from './match-lineup-reference.mjs';

const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
const button=(label,fn)=>{const b=el('button','api-detail-link',label);b.type='button';b.addEventListener('click',fn);return b};
const option=(s,v,t)=>{const o=el('option','',t);o.value=String(v);s.append(o)};
const select=label=>{const s=el('select');s.setAttribute('aria-label',label);return s};
const date=iso=>iso?new Intl.DateTimeFormat('es-CL',{dateStyle:'medium',timeZone:'America/Santiago'}).format(new Date(iso)):'Sin fecha';
const statuses={FT:'Finalizado',AET:'Tras prórroga',PEN:'Por penales',NS:'Programado',CANC:'Cancelado',PST:'Aplazado',AWD:'Adjudicado',WO:'No disputado',INT:'Interrumpido',ABD:'Abandonado'};
const rankLabels={topscorers:'Goleadores',topassists:'Asistencias',topyellowcards:'Amarillas',topredcards:'Rojas'};
const rankMetric={topscorers:['goals','total'],topassists:['goals','assists'],topyellowcards:['cards','yellow'],topredcards:['cards','red']};
const mounts=new WeakSet();
function table(headers,rows,label){
 const wrap=el('div','api-reference-scroll'),t=el('table','api-reference-table'),head=el('thead'),body=el('tbody'),r=el('tr');
 wrap.tabIndex=0;wrap.setAttribute('aria-label',label);t.setAttribute('aria-label',label);
 for(const h of headers){const cell=el('th','',h);cell.setAttribute('scope','col');r.append(cell)}head.append(r);
 for(const row of rows){const tr=el('tr',row.highlight?'api-reference-uc':'');for(const v of row.values){const td=el('td');if(v&&typeof v==='object')td.append(v);else td.textContent=display(v);tr.append(td)}body.append(tr)}
 t.append(head,body);wrap.append(t);return wrap;
}
function dialogFor(root,title){
 const d=el('dialog','api-match-dialog'),head=el('div','api-match-dialog-top'),body=el('div','api-match-detail-content');
 const heading=el('h2','',title),close=el('button','api-match-close','×');close.type='button';close.setAttribute('aria-label','Cerrar '+title);d.setAttribute('aria-label',title);
 head.append(heading,close);d.append(head,body);root.append(d);
 let opener=null,revision=0;
 close.addEventListener('click',()=>d.close());
 d.addEventListener('click',e=>{if(e.target===d)d.close()});
 d.addEventListener('close',()=>{revision++;body.replaceChildren();opener?.focus?.({preventScroll:true});opener=null});
 return {body,async open(trigger,render){const r=++revision;opener=trigger;body.replaceChildren(el('p','muted','Cargando…'));if(!d.open)d.showModal();d.scrollTop=0;close.focus?.();
   try{await render(body,()=>r===revision&&d.open)}catch{if(r===revision&&d.open)body.replaceChildren(el('p','muted','No se pudo cargar la ficha. Cierra y vuelve a intentarlo.'))}
 }};
}
export function mountHistoricalArchive(root,load=createArchiveLoader()){
 if(!root||mounts.has(root))return;mounts.add(root);
 const host=el('div','dc-history-body'),loadButton=button('Explorar temporadas 2018–2026',begin);
 root.append(el('h3','','Archivo histórico 2018–2026'),el('p','muted','Primera División completa y otras competiciones de la UC incluidas en el archivo. Fuente: API-Football; datos de referencia, no oficiales.'),loadButton,host);
 async function begin(){
   loadButton.disabled=true;host.replaceChildren(el('p','muted','Cargando archivo histórico…'));
   try{const [index,catalog]=await Promise.all([load('index'),load('catalog')]);loadButton.hidden=true;start(index,catalog)}
   catch{host.replaceChildren(el('p','muted','Archivo ampliado no disponible. Las consultas históricas anteriores permanecen operativas.'));loadButton.disabled=false}
 }
 function start(index,catalog){
   const map=kind=>new Map(catalog[kind].map(x=>[x.id,x.names[0]]));
   const teams=map('teams'),competitions=map('leagues'),players=map('players');
   const club=id=>referenceClub(id,teams.get(id)||'Equipo '+id);
   const teamName=id=>club(id).team.name;
   const compName=id=>({527:'Supercopa de Chile',1220:'Copa de la Liga'})[id]||competitions.get(id)||'Competición '+id;
   const badge=id=>{const c=club(id);return teamIdentity(c.team,{id:c.id})};
   const score=m=>{const h=club(m.home),a=club(m.away);return matchIdentity({home:h.id,away:a.id,homeTeam:h.team,awayTeam:a.team},m.hg!=null&&m.ag!=null?m.hg+' – '+m.ag:'VS','club-match api-reference-score')};
   const matchDialog=dialogFor(root,'Ficha del partido'),profileDialog=dialogFor(root,'Perfil de referencia');
   const renderDetail=createMatchDetailRenderer({table,teamName,teamBadge:badge,scoreCard:score,phase:r=>referencePhase(r||'Sin fase'),competitionName:compName});
   const filters=el('div','api-reference-filters'),year=select('Temporada histórica'),team=select('Equipo histórico'),comp=select('Competición histórica'),output=el('div'),section=select('Vista histórica');
   for(const s of index.seasons)option(year,s.season,s.season);
   for(const [k,v] of [['matches','Resultados'],['standings','Tabla de posiciones'],['rankings','Rankings de liga'],['players','Estadísticas de jugadores']])option(section,k,v);
   year.value=String(index.seasons[0].season);section.value='matches';
   filters.append(year,section,team,comp);host.replaceChildren(filters,output);
   let season=null,revision=0,page=1;
   const playerLabel=(id,name)=>{
     const label=el('span','dc-history-player'),img=el('img','api-lineup-portrait'),p=matchPortraitFor(id);
     img.src=p?.photo.photo||'players/default.svg';img.alt='';img.loading='lazy';img.onerror=()=>{img.onerror=null;img.src='players/default.svg'};
     const b=button(name||players.get(id)||'Jugador '+id,()=>profileDialog.open(b,async(body,current)=>{
       const d=await load('profile',null,id);if(!current())return;
       const p=d.players.find(p=>p.id===id)?.profile;
       if(!p){body.replaceChildren(el('p','muted','Sin perfil informado.'));return}
       const name=[p.firstname,p.lastname].filter(Boolean).join(' ')||p.name;
       const photo=matchPortraitFor(id),heading=el('div','dc-history-player'),avatar=el('img','api-lineup-portrait');
       avatar.src=photo?.photo.photo||'players/default.svg';avatar.alt='';avatar.onerror=()=>{avatar.onerror=null;avatar.src='players/default.svg'};heading.append(avatar,el('h3','',name));
       body.replaceChildren(heading,el('p','muted','Perfil capturado por el proveedor. No representa necesariamente los datos de la temporada elegida.'),
         table(['Campo','Dato'],[['Nacionalidad',p.nationality],['Nacimiento',p.birth?.date],['Lugar',p.birth?.place],['Altura',p.height],['Peso',p.weight],['Posición',p.position]].map(values=>({values})),'Perfil de referencia'));
       if(photo){const credit=el('a','muted','Fotografía de referencia · Fuente');credit.href=photo.photo.photoSource;credit.target='_blank';credit.rel='noopener noreferrer';body.append(credit)}
     }));
     if(!Number.isSafeInteger(id)||id<=0)b.disabled=true;
     label.append(img,b);return label;
   };
   function setOptions(s,ids,allLabel,name,preferred){
     s.replaceChildren();option(s,'all',allLabel);for(const id of ids)option(s,id,name(id));
     s.value=ids.some(id=>String(id)===String(preferred))?String(preferred):'all';
   }
   async function changeYear(){
     const r=++revision,y=Number(year.value);season=null;output.replaceChildren(el('p','muted','Cargando temporada…'));
     try{const s=await load('season',y);if(r!==revision)return;season=s;
       setOptions(team,[...new Set(s.fixtures.flatMap(m=>[m.home,m.away]))].sort((a,b)=>teamName(a).localeCompare(teamName(b),'es')),'Todos los equipos',teamName,UC);
       setOptions(comp,[...new Set(s.fixtures.map(m=>m.competition))],'Todas las competiciones',compName,'all');
       page=1;await render();
     }catch{if(r===revision)output.replaceChildren(el('p','muted','No se pudo cargar la temporada.'),button('Reintentar',changeYear))}
   }
   async function render(){
     if(!season)return;
     const s=season,r=++revision,view=section.value;
     team.hidden=comp.hidden=!['matches','players'].includes(view);
     if(view==='matches'){
       const rows=selectFixtures(s.fixtures,team.value,comp.value),list=el('div','api-reference-matches');
       const total=Math.max(1,Math.ceil(rows.length/24));page=Math.min(page,total);
       output.replaceChildren(el('p','muted',rows.length+' encuentros · '+rows.filter(m=>m.played).length+' disputados según estado del proveedor'),list);
       for(const m of rows.slice((page-1)*24,page*24)){
         const card=el('article','api-reference-match');
         card.append(el('small','muted',date(m.date)+' · '+(statuses[m.status?.short]||display(m.status?.short))),score({...m,hg:m.goals?.home,ag:m.goals?.away}),el('p','muted',compName(m.competition)+' · '+referencePhase(m.round||'Sin fase')));
         if(m.venue?.name)card.append(el('p','muted',m.venue.name));
         if(m.detail){const b=button('Ver ficha del partido',()=>matchDialog.open(b,async(body,current)=>{const d=await load('detail',s.season,m.id);if(!current())return;const adapted=adaptHistoricalDetail(d);const needsReference=adapted.lineups.some(l=>!['reviewed','provider'].includes(tacticalPresentation(l,m.id,{season:s.season,individualStats:adapted.individualStats}).kind));adapted.positionContext={season:s.season,individualStats:adapted.individualStats};if(needsReference){let reference=null;try{reference=await load('positionReference',s.season)}catch{/* Match positions still available offline. */}adapted.positionContext={season:s.season,reference,individualStats:adapted.individualStats}}if(current())renderDetail(adapted,body)}));card.append(b)}
         list.append(card);
       }
       if(!rows.length)list.append(el('p','muted','Sin partidos para estos filtros.'));
       const nav=el('div','dc-history-pagination'),prev=button('Anterior',()=>{page--;render()}),next=button('Siguiente',()=>{page++;render()});prev.disabled=page<=1;next.disabled=page>=total;
       nav.append(prev,el('span','',page+' / '+total),next);output.append(nav);
     }else if(view==='standings'){
       output.replaceChildren(el('p','muted',standingsMessages[s.standingsState]||'Tabla de referencia del proveedor.'));
       for(const group of s.standings){
         if(group[0]?.group)output.append(el('h4','',group[0].group));
         output.append(table(['Pos.','Equipo','PJ','PG','PE','PP','GF','GC','DG','Pts'],group.map(t=>({highlight:t.team.id===UC,values:[t.rank,badge(t.team.id),t.all.played,t.all.win,t.all.draw,t.all.lose,t.all.goals.for,t.all.goals.against,t.goalsDiff,t.points]})),'Tabla del proveedor'));
       }
       if(s.standingsReview.length){const detail=el('details','api-reference-group');detail.append(el('summary','',s.standingsReview.length+' filas con diferencias'),table(['Equipo','Métrica','Tabla','Resultados listados'],s.standingsReview.flatMap(r=>Object.entries(r.differences).map(([k,v])=>({values:[teamName(r.team),({played:'PJ',win:'PG',draw:'PE',lose:'PP',gf:'GF',ga:'GC'})[k],v.table,v.finalFixtures]}))),'Revisión de tabla'));output.append(detail)}
     }else if(view==='rankings'){
       output.replaceChildren(el('p','muted','Orden original del proveedor para Primera División. No se recalculan posiciones.'));
       for(const [k,label] of Object.entries(rankLabels)){
         const group=el('details','api-reference-group'),rows=s.rankings[k]?.rows??[];
         group.append(el('summary','',label),table(['Pos.','Jugador','Equipo',label],rows.flatMap(row=>row.statistics.length?row.statistics.map(v=>({values:[row.rank,playerLabel(row.player.id,row.player.name),badge(v.team.id),stat(v.metrics,...rankMetric[k])]})):[{values:[row.rank,playerLabel(row.player.id,row.player.name),'—','—']}]),label));output.append(group);
       }
     }else{
       output.replaceChildren(el('p','muted','Cargando estadísticas de jugadores…'));
       try{const d=await load('players',s.season);if(r!==revision)return;
         const rows=d.rows.filter(v=>(team.value==='all'||v.team===Number(team.value))&&(comp.value==='all'||v.competition===Number(comp.value)));
         const sort=select('Orden de estadísticas'),target=el('div');
         for(const [k,v] of [['minutes','Minutos'],['appearences','Partidos'],['goals','Goles'],['assists','Asistencias']])option(sort,k,v);
         function update(){const get=(v,k)=>v.variants.length===1?stat(v.variants[0].metrics,...(['goals','assists'].includes(k)?['goals',k==='goals'?'total':'assists']:['games',k])):null;
           const ordered=rows.slice().sort((a,b)=>(get(a,sort.value)==null)-(get(b,sort.value)==null)||(get(b,sort.value)??0)-(get(a,sort.value)??0)||a.player-b.player);
           const total=Math.max(1,Math.ceil(ordered.length/50));page=Math.min(page,total);
           target.replaceChildren(table(['Jugador','Equipo','Competición','PJ','Tit.','Min.','G','A'],ordered.slice((page-1)*50,page*50).map(v=>({highlight:v.team===UC,values:[playerLabel(v.player),badge(v.team),compName(v.competition),...v.variants.length===1?[get(v,'appearences'),get(v,'lineups'),get(v,'minutes'),get(v,'goals'),get(v,'assists')]:['En revisión','—','—','—','—']]})),'Estadísticas de temporada'));
           const nav=el('div','dc-history-pagination'),prev=button('Anterior',()=>{page--;update()}),next=button('Siguiente',()=>{page++;update()});prev.disabled=page<=1;next.disabled=page>=total;nav.append(prev,el('span','',page+' / '+total),next);target.append(nav);
         }
         sort.value='minutes';sort.addEventListener('change',()=>{page=1;update()});output.replaceChildren(el('p','muted',rows.length+' registros por jugador, equipo y competición. Sin acumulación entre competiciones. — = sin dato; variantes en conflicto no se suman.'),sort,target);update();
       }catch{if(r===revision)output.replaceChildren(el('p','muted','No se pudieron cargar las estadísticas.'),button('Reintentar',render))}
     }
   }
   year.addEventListener('change',changeYear);for(const x of [section,team,comp])x.addEventListener('change',()=>{page=1;if(season)render()});
   changeYear();
 }
}
