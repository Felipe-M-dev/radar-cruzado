import {UC} from './historical-archive.mjs';
import {matchPortraitFor} from './match-lineup-reference.mjs';
import {careerMetrics,buildPlayerCareer,filterCareer,careerTotals,careerBySeason,careerMetricText} from './historical-player-career.mjs';

const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
const option=(node,value,label)=>{const o=el('option','',label);o.value=String(value);node.append(o)};
const button=(label,action)=>{const b=el('button','api-detail-link',label);b.type='button';b.addEventListener('click',action);return b};
const summaryKeys=['played','minutes','goals','assists'];
const rowKeys=['played','starts','minutes','goals','assists','yellow','red'];
const positions={Goalkeeper:'Arquero',Defender:'Defensa',Midfielder:'Volante',Attacker:'Delantero'};
const show=v=>v==null||v===''?'—':String(v);
const field=(label,node)=>{const f=el('label','dc-history-field');f.append(el('span','',label),node);return f};

function totalsCards(totals){
 const block=el('div','dc-career-metrics');
 for(const key of summaryKeys){
   const m=totals[key],card=el('div','dc-history-metric');
   card.append(el('strong','',careerMetricText(m)),el('span','',careerMetrics[key].label));
   if(!m.complete&&m.total)card.append(el('small','muted',m.known+'/'+m.total+' registros con dato'));
   block.append(card);
 }
 return block;
}
function profileHeader(id,fallback,p){
 const header=el('div','dc-career-header'),photo=matchPortraitFor(id),img=el('img','dc-career-portrait');
 img.src=photo?.photo.photo||'players/default.svg';img.alt='';img.onerror=()=>{img.onerror=null;img.src='players/default.svg'};
 const info=el('div','dc-career-heading'),name=p?([p.firstname,p.lastname].filter(Boolean).join(' ')||p.name||fallback):fallback;
 info.append(el('h3','',name||'Jugador '+id));
 if(p)info.append(el('p','muted',[positions[p.position]||p.position,p.nationality].filter(Boolean).join(' · ')));
 header.append(img,info);
 if(photo?.photo.photoSource){const a=el('a','muted dc-career-photo-credit','Fotografía de referencia · Fuente');a.href=photo.photo.photoSource;a.target='_blank';a.rel='noopener noreferrer';info.append(a)}
 return header;
}
function biography(p){
 const section=el('details','api-reference-group dc-career-bio');section.append(el('summary','','Datos biográficos de referencia'));
 const grid=el('div','dc-career-bio-grid');
 for(const [label,value] of [['Nacionalidad',p.nationality],['Nacimiento',p.birth?.date],['Lugar',p.birth?.place],['Altura',p.height],['Peso',p.weight],['Posición',positions[p.position]||p.position]]){
   const cell=el('div');cell.append(el('small','muted',label),el('strong','',show(value)));grid.append(cell);
 }
 section.append(grid,el('p','muted','Datos del perfil capturado por API-Football, no reconstruidos para cada temporada.'));return section;
}
function chart(rows,key){
 const group=el('div','dc-career-chart');group.setAttribute('aria-label','Evolución por temporada: '+careerMetrics[key].label);
 const max=Math.max(1,...rows.map(r=>r.metrics[key].value??0));
 for(const row of rows){
   const metric=row.metrics[key],line=el('div','dc-career-chart-row'),track=el('div','dc-career-track'),fill=el('span','dc-career-fill'+(metric.complete?'':' partial'));
   line.append(el('strong','',row.season));
   if(metric.value!=null){fill.style.width=(metric.value/max*100)+'%';track.append(fill)}
   track.setAttribute('aria-hidden','true');line.append(track,el('span','dc-career-chart-value',careerMetricText(metric)));group.append(line);
 }
 return group;
}
function seasonCell(row){return el('strong','',row.season)}

// Each profile is independent of the current history filters. Requests are made only
// after a player is selected, and failed files do not hide the available information.
export async function renderHistoricalPlayerProfile(root,{id,name,years,load,current,onRetry,teamName,teamBadge,competitionName,table}){
 const [[profileResult],seasonResults,calendarResults]=await Promise.all([
   Promise.allSettled([load('profile',null,id)]),
   Promise.allSettled(years.map(y=>load('players',y))),
   Promise.allSettled(years.map(y=>load('season',y)))
 ]);
 if(!current())return;
 const p=profileResult.status==='fulfilled'?profileResult.value?.players?.find(x=>x.id===id)?.profile:null;
 const career=buildPlayerCareer(id,seasonResults.flatMap(x=>x.status==='fulfilled'?[x.value]:[]),years,calendarResults.flatMap(x=>x.status==='fulfilled'?[x.value]:[]));
 const content=el('div','dc-career-profile');content.append(profileHeader(id,name,p));
 if(p)content.append(biography(p));
 else content.append(el('p','muted','Perfil biográfico no disponible. Puedes consultar los registros estadísticos recuperados.'));
 content.append(el('p','muted dc-career-coverage','Archivo 2018–2026 · Temporadas consultadas: '+(career.loadedYears.join(', ')||'ninguna')+'. Cobertura: Primera División de Chile y otras competiciones seleccionadas de la UC; no representa toda la carrera profesional.'));
 if(career.missingYears.length||career.missingCalendars.length||profileResult.status==='rejected'){
   const warning=el('div','dc-history-warning');
   if(career.missingYears.length)warning.append(el('p','','Cobertura incompleta. Temporadas no cargadas: '+career.missingYears.join(', ')+'.'));
   if(career.missingCalendars.length)warning.append(el('p','','Calendarios no disponibles para contraste: '+career.missingCalendars.join(', ')+'.'));
   if(profileResult.status==='rejected')warning.append(el('p','','No se pudo cargar el perfil biográfico.'));
   warning.append(button('Reintentar carga del perfil',onRetry));content.append(warning);
 }
 if(!career.rows.length){
   content.append(el('p','muted','No hay estadísticas de temporada recuperadas para este ID. La presencia en una alineación no garantiza un registro de totales.'));
   root.replaceChildren(content);return;
 }
 const reviewed=career.rows.filter(r=>r.review);
 if(reviewed.length){
   const warning=el('details','dc-history-warning');
   warning.append(el('summary','',reviewed.length+' registro(s) del proveedor excluidos del acumulado'));
   for(const r of reviewed)warning.append(el('p','',r.season+' · '+teamName(r.team)+' · '+competitionName(r.competition)+' · '+r.review));
   content.append(warning);
 }
 if(career.gaps.length){
   const warning=el('details','dc-history-warning');warning.append(el('summary','',career.gaps.length+' competición(es) sin bloque estadístico del equipo'));
   for(const g of career.gaps)warning.append(el('p','',g.season+' · '+teamName(g.team)+' · '+competitionName(g.competition)+' ('+g.played+' partidos del equipo en el archivo)'));
   content.append(warning);
 }
 const complete=gaps=>!career.missingYears.length&&!career.missingCalendars.length&&!gaps.length;
 const uc=filterCareer(career.rows,UC),ucSection=el('section','dc-career-uc');
 if(uc.length){
   ucSection.append(el('h4','','Acumulado en Universidad Católica'),el('p','muted',[...new Set(uc.map(r=>r.season))].join(' · ')+' · Competiciones registradas'),totalsCards(careerTotals(uc,{coverageComplete:complete(filterCareer(career.gaps,UC))})));content.append(ucSection);
 }
 const controls=el('div','dc-career-filters'),team=el('select'),comp=el('select'),metric=el('select');
 team.setAttribute('aria-label','Equipo de trayectoria');comp.setAttribute('aria-label','Competición de trayectoria');metric.setAttribute('aria-label','Métrica de evolución histórica');
 option(team,'all','Todos los equipos');
 for(const t of [...new Set(career.rows.map(r=>r.team))].sort((a,b)=>teamName(a).localeCompare(teamName(b),'es')))option(team,t,teamName(t));
 team.value='all';comp.value='all';
 for(const k of summaryKeys)option(metric,k,careerMetrics[k].label);
 metric.value='minutes';
 controls.append(field('Equipo',team),field('Competición',comp),field('Evolución de',metric));
 const totalsHost=el('div'),chartHost=el('div'),tableHost=el('div');
 content.append(el('h4','','Trayectoria por temporada'),controls,totalsHost,chartHost,tableHost,
   el('p','muted dc-career-source','Fuente: API-Football, totales de temporada por ID exacto de jugador/equipo/competición. Año según la temporada del proveedor, no necesariamente el año calendario del partido. ≥ = suma parcial de cifras conocidas; — = sin dato. Se excluyen registros contradictorios o incompatibles con los partidos y goles del equipo disponibles en el archivo. La compatibilidad no certifica las cifras. Los totales no se combinan con estadísticas por partido, perfiles actuales ni datos oficiales.'));
 function competitions(){
   const before=comp.value;
   comp.replaceChildren();option(comp,'all','Todas las competiciones');
   const ids=[...new Set(filterCareer([...career.rows,...career.gaps],team.value).map(r=>r.competition))].sort((a,b)=>competitionName(a).localeCompare(competitionName(b),'es'));
   for(const id of ids)option(comp,id,competitionName(id));
   comp.value=ids.some(id=>String(id)===before)?before:'all';
 }
 function update(){
   const rows=filterCareer(career.rows,team.value,comp.value),gaps=filterCareer(career.gaps,team.value,comp.value),seasons=careerBySeason(rows,career.requestedYears,[...career.missingYears,...career.missingCalendars],gaps);
   totalsHost.replaceChildren(el('h5','','Totales del filtro'),totalsCards(careerTotals(rows,{coverageComplete:complete(gaps)})));
   chartHost.replaceChildren(el('h5','','Evolución de '+careerMetrics[metric.value].label.toLocaleLowerCase('es')),chart(seasons,metric.value));
   const seasonRows=seasons.map(s=>({values:[seasonCell(s),s.teams.length?s.teams.map(teamName).join(' · '):s.missing?'Sin cargar':'Sin registro',...summaryKeys.map(k=>careerMetricText(s.metrics[k]))]}));
   const detail=rows.map(r=>({highlight:r.team===UC,values:[r.season,teamBadge(r.team),competitionName(r.competition),...rowKeys.map(k=>show(r.values[k])),r.review||'—']}));
   tableHost.replaceChildren(el('h5','','Resumen por temporada'),table(['Año','Equipo(s)',...summaryKeys.map(k=>careerMetrics[k].label)],seasonRows,'Resumen histórico del jugador'),
     el('h5','','Detalle por equipo y competición'),detail.length?table(['Año','Equipo','Competición','PJ','Tit.','Min.','G','A','TA','TR','Observación'],detail,'Trayectoria por equipo y competición'):el('p','muted','Sin registros para estos filtros.'));
 }
 team.addEventListener('change',()=>{competitions();update()});comp.addEventListener('change',update);metric.addEventListener('change',update);competitions();update();root.replaceChildren(content);
}
