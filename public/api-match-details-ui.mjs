import {apiMatchDetails as data} from './api-match-details-data.mjs';
import {apiFootballArchive as archive} from './api-football-data.mjs';
import {detailedFixtures,detailedPlayers,sortDetailedPlayers,metricText,collectiveSummary,detailMetrics,teamMetrics,referenceDiscrepancies} from './api-match-details.mjs';

const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
const option=(select,value,label)=>{const o=el('option','',label);o.value=String(value);select.append(o)};
const fmt=(v,digits=1)=>v==null?'—':v.toLocaleString('es-CL',{maximumFractionDigits:digits});
const date=iso=>new Intl.DateTimeFormat('es-CL',{dateStyle:'medium',timeZone:'America/Santiago'}).format(new Date(iso));
const positions={G:'ARQ',D:'DEF',M:'VOL',F:'DEL'};
const names=new Map(data.players.map(p=>[p.id,p.name]));
const eventLabels={Goal:'Gol',Card:'Tarjeta',subst:'Cambio',Var:'VAR'};
const detailsLabels={'Normal Goal':'Gol','Penalty':'Penal','Yellow Card':'Amarilla','Red Card':'Roja','Goal cancelled':'Gol anulado','Penalty confirmed':'Penal confirmado','Penalty cancelled':'Penal anulado','Card upgrade':'Revisión de tarjeta'};
const valueCell=(v,m)=>{const x=el('span','api-detail-value',v);const label=m.known+'/'+m.total+' con dato';x.setAttribute('title',label);if(!m.complete&&m.total>0)x.append(el('small','muted',label));return x};

export function renderMatchDetailSection(root,{table,teamName,scoreCard,playerLabel,phase}){
 const wrapper=el('details','api-reference-group api-match-detail-section');
 const filters=el('div','api-reference-filters'),scope=el('select'),sort=el('select'),summary=el('div'),rank=el('div');
 wrapper.append(el('summary','','Estadísticas por partido · temporada 2024'));
 wrapper.append(el('p','muted','Referencia API-Football: alineaciones, goles, cambios y estadísticas por encuentro. No sustituye datos oficiales.'));
 scope.setAttribute('aria-label','Competición de estadísticas por partido');sort.setAttribute('aria-label','Ordenar estadísticas por partido');
 option(scope,'all','Todas las competiciones UC');
 for(const [id,label] of Object.entries(archive.competitions))option(scope,id,label);
 for(const [id,label] of Object.entries(detailMetrics))option(sort,id,label);
 scope.value='all';sort.value='goals';filters.append(scope,sort);
 wrapper.append(filters,summary,el('h3','','Rendimiento individual'),rank);
 const foot=el('p','muted','≥ = acumulado parcial. — = sin dato suficiente. La cobertura parcial se indica debajo de cada valor. Minutos reportados por la API (pueden incluir descuentos); G/90 requiere minutos completos y al menos 450. Asistencias: valores explícitos y eventos documentados, sin sumar dos veces; los nulos no son cero. Tarjetas de la tabla: estadísticas de participantes, no todos los eventos disciplinarios.');
 wrapper.append(foot);
 const discrepancies=referenceDiscrepancies(),audit=el('details','api-reference-group');
 audit.append(el('summary','','Contraste de endpoints · '+discrepancies.length+' jugadores con diferencias'),
   el('p','muted','Liga 2024: solo coincidencias de ID exacto y métricas completas por encuentro. Las diferencias requieren revisión; los totales no se combinan.'),
   table(['Jugador','Métrica','Total del proveedor','Por partido'],discrepancies.flatMap(p=>p.differences.map(d=>({values:[p.name,detailMetrics[d.key]||d.key,d.season,d.matches]}))),'Diferencias entre endpoints API-Football'));
 wrapper.append(audit);
 const matchSelect=el('select'),matchContent=el('div','api-match-detail-content'),explorer=el('details','api-reference-group');
 explorer.append(el('summary','','Ficha de partido · alineaciones y eventos'));
 matchSelect.setAttribute('aria-label','Partido de referencia 2024');explorer.append(matchSelect,matchContent);wrapper.append(explorer);
 function renderRanking(){
   const list=detailedFixtures(scope.value),rows=detailedPlayers(list);
   const appearances=rows.reduce((a,p)=>a+p.metrics.played.value,0);
   const minutes=rows.reduce((a,p)=>a+p.metrics.minutes.known,0);
   const goals=rows.reduce((a,p)=>a+p.metrics.goals.value,0);
   const assists=rows.reduce((a,p)=>a+(p.metrics.assists.value??0),0);
   const stats=el('div','result-metrics');
   for(const [label,v] of [['Partidos',list.length],['Jugadores utilizados',rows.filter(p=>p.metrics.played.value>0).length],['Goles conciliados',goals],['Asistencias registradas',assists]]){
     const card=el('div','result-metric');card.append(el('strong','',v),el('small','',label));stats.append(card);
   }
   summary.replaceChildren(stats,el('p','muted','Minutos: '+minutes+'/'+appearances+' participaciones con dato · '+list.filter(m=>Object.keys(m.teamStats).length).length+'/'+list.length+' partidos con estadísticas colectivas.'));
   const collective=el('div','api-detail-collective'),aggregate=collectiveSummary(list);
   for(const [k,label] of Object.entries(teamMetrics)){
     const m=aggregate[k],card=el('div','api-detail-metric');
     card.append(el('small','muted',label),el('strong','',fmt(m.value)+(k==='possession'&&m.value!=null?'%':'')),el('small','muted',m.known+'/'+m.total+' PJ'));collective.append(card);
   }
   summary.append(el('h3','','Promedios colectivos por partido con dato'),collective);
   const keys=['played','starts','goals','assists','minutes','goals90',...Object.keys(detailMetrics).filter(k=>!['played','starts','goals','assists','minutes','goals90'].includes(k))];
   const listRows=sortDetailedPlayers(rows.filter(p=>p.metrics.played.value>0),sort.value).map(p=>({values:[playerLabel(p),...keys.map(k=>valueCell(metricText(p.metrics[k],k),p.metrics[k]))]}));
   rank.replaceChildren(table(['Jugador',...keys.map(k=>detailMetrics[k])],listRows,'Rendimiento por partido UC 2024'));
   const unused=rows.filter(p=>p.metrics.played.value===0);
   if(unused.length)rank.append(el('p','muted','Convocados sin participación en este alcance: '+unused.map(p=>p.name).join(', ')+'.'));
 }
 function renderMatch(){
   const m=detailedFixtures().find(x=>String(x.id)===matchSelect.value);
   if(!m){matchContent.replaceChildren();return}
   const f=m.fixture;
   const score=scoreCard(f);
   const info=el('div','api-detail-match-info');
   info.append(score,el('p','muted',date(f.date)+' · '+archive.competitions[f.competition]+' · '+phase(f.round)),
     el('p','','DT: '+(m.coach||'—')+' · Formación: '+(m.formation||'No informada')));
   const blocks=el('div','api-detail-lineups');
   for(const [title,rows] of [['Once inicial',m.players.filter(p=>p.started)],['Suplentes',m.players.filter(p=>!p.started)]]){
     const block=el('div','api-detail-lineup');block.append(el('h4','',title));
     for(const p of rows){const row=el('div','api-detail-lineup-row');row.append(el('strong','',p.number??'—'),el('span','',names.get(p.id)),el('small','muted',!p.started?(p.played?'Ingresó':'No ingresó'):(positions[p.position]||'—')));block.append(row)}
     blocks.append(block);
   }
   const content=[info,blocks,el('h3','','Estadísticas colectivas')];
   if(Object.keys(m.teamStats).length)content.push(table(['Métrica',teamName(f.home),teamName(f.away)],Object.entries(teamMetrics).map(([k,label])=>({values:[label,...[f.home,f.away].map(t=>{const v=m.teamStats[t]?.[k];return v==null?'—':v+(k==='possession'?'%':'')})]})),'Estadísticas colectivas del partido'));
   else content.push(el('p','muted','Sin bloque colectivo informado para este encuentro.'));
   content.push(el('h3','','Estadísticas individuales UC'));
   const keys=['minutes','goals','assists','shots','shotsOn','passes','keyPasses','tackles','interceptions','saves','yellow','red'];
   const rows=m.players.filter(p=>p.played).map(p=>({values:[playerLabel({id:p.id,name:names.get(p.id)}),...keys.map(k=>k==='goals'?p.goals:k==='assists'?(p.metrics.assists??(p.assistEvents?'≥ '+p.assistEvents:'—')):p.metrics[k])]}));
   content.push(table(['Jugador',...keys.map(k=>detailMetrics[k])],rows,'Estadísticas individuales del partido'));
   content.push(el('h3','','Eventos del encuentro'));
   const eventList=el('div','api-detail-events');
   for(const e of m.events){const row=el('div','api-detail-event'+(e.team===archive.team?' api-detail-event-uc':''));
     const label=e.type==='subst'?'Sale '+(e.player||'—')+' · Entra '+(e.other||'—'):(e.player||'—')+(e.other?' · '+e.other:'');
     row.append(el('strong','',e.minute<0?'Previo':e.minute+(e.extra?'+'+e.extra:'')+'′'),el('small','muted',teamName(e.team)),el('span','', (e.type==='subst'?'Cambio':detailsLabels[e.detail]||eventLabels[e.type]||e.type)+' · '+label));eventList.append(row)}
   content.push(eventList,el('p','muted','Los eventos incluyen tarjetas previas o de suplentes. Se conservan separados de los totales individuales. Fuente de referencia: API-Football.'));
   matchContent.replaceChildren(...content);
 }
 function updateScope(preferred){
   const list=detailedFixtures(scope.value);matchSelect.replaceChildren();
   for(const m of list){const f=m.fixture;option(matchSelect,m.id,date(f.date)+' · '+teamName(f.home)+' '+f.hg+'–'+f.ag+' '+teamName(f.away))}
   matchSelect.value=String(list.find(m=>m.id===preferred)?.id??list[0]?.id??'');
   renderRanking();if(explorer.open)renderMatch();
 }
 scope.addEventListener('change',()=>updateScope());sort.addEventListener('change',renderRanking);
 matchSelect.addEventListener('change',renderMatch);explorer.addEventListener('toggle',()=>{if(explorer.open)renderMatch()});
 root.append(wrapper);updateScope();
 return {selectFixture(id){scope.value='all';wrapper.open=true;explorer.open=true;updateScope(id);explorer.scrollIntoView?.({block:'start',behavior:'smooth'});matchSelect.focus?.({preventScroll:true})}};
}
