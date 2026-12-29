import {enrichHistoricalStanding} from './standings-evidence.mjs';
import {groupOutcome,cupFormat,cupZoneLabels} from './cup.mjs';
import {competitionLabel,tableZones,zoneLabels,qualificationSources} from './competition-extras.mjs';
import {broadcastLabel} from './broadcast.mjs';
import {teamIdentity,matchIdentity} from './team-identity.mjs';
import {resultsFor,resultSummary,unverifiedResultCount,standingsFor,competitions} from './competition.mjs';
import {fixtureDateLabel,localDayLabel} from './calendar.mjs';

const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
const sourceLink=(url,label='Fuente oficial ↗')=>{
 const a=el('a','competition-source',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;
};
const outcomes={V:'Victoria',E:'Empate',D:'Derrota'};
const outcomeBadge=code=>{const n=el('span','result-outcome outcome-'+code,code);n.title=outcomes[code];n.setAttribute('aria-label',outcomes[code]);return n};
function matchCard(match){
 const box=el('article','result-card'),header=el('div','result-card-top');
 header.append(el('span','muted',fixtureDateLabel(match)),outcomeBadge(match.outcome));
 const score=matchIdentity(match,match.result.homeGoals+' – '+match.result.awayGoals,'result-score');
 box.append(header,score);
 if(match.result.homePenalties!==null)box.append(el('p','result-penalties','Penales: '+match.result.homePenalties+' – '+match.result.awayPenalties));
 box.append(competitionLabel(match,[match.phase,match.venue]),broadcastLabel(match,{historical:true}),sourceLink(match.result.source,'Resultado oficial ↗'));
 return box;
}
export function renderResults(root,data,competitionId='all',now=Date.now()){
 const results=resultsFor(data,competitionId,now),summary=resultSummary(results),missing=unverifiedResultCount(data,competitionId,now);
 root.replaceChildren();
 const metrics=el('div','result-metrics');
 for(const [label,value] of [['Partidos',summary.played],['Victorias',summary.wins],['Empates',summary.draws],['Derrotas',summary.losses]]){
  const metric=el('div','result-metric');metric.append(el('strong','',value),el('small','',label));metrics.append(metric);
 }
 root.append(metrics,el('p','muted result-count-note','Balance de resultados oficiales registrados.'));
 if(!results.length){
  const empty=el('div','competition-empty');empty.append(el('strong','','Sin resultados oficiales incorporados'),el('p','muted','Cuando se verifiquen los primeros resultados, aparecerán aquí el último partido, el historial y la forma reciente.'));
  root.append(empty);
 }else{
  const form=el('div','result-form'),badges=el('div','result-form-badges');
  for(const code of summary.recent)badges.append(outcomeBadge(code));
  const heading=el('div','result-form-label');heading.append(el('strong','','Forma reciente'),el('small','muted','Más reciente primero'));
  form.append(heading,badges);root.append(form);
  root.append(el('p','result-goals','Goles a favor: '+summary.goalsFor+' · En contra: '+summary.goalsAgainst),el('h4','result-heading','Último resultado'),matchCard(results[0]));
  if(results.length>1){
   const details=el('details','results-history'),list=el('div','result-list');details.append(el('summary','','Ver resultados anteriores · '+(results.length-1)));
   for(const m of results.slice(1))list.append(matchCard(m));
   details.append(list);root.append(details);
  }
  if(results.some(m=>m.result.homePenalties!==null))root.append(el('p','muted','El balance utiliza el marcador del partido; la tanda de penales se muestra por separado.'));
 }
 if(missing)root.append(el('p','muted result-pending',missing+' encuentro'+(missing===1?' con fecha transcurrida o jugado sin resultado validado.':'s con fecha transcurrida o jugados sin resultado validado.')));
}
const cellValue=x=>x===null||x===undefined?'—':String(x);
function renderTable(root,table,data,competitionId){
 const zones=tableZones(data,table,competitionId),groupZones=groupOutcome(data,competitionId,table);
 const heading=el('div','standings-meta');heading.append(competitionLabel({competitionId,competition:competitions[competitionId]},[table.phase]),el('span','muted','Al '+localDayLabel(table.asOf)+(table.coverage==='partial'?' · extracto oficial':'')));
 const wrap=el('div','standings-scroll');wrap.setAttribute('role','region');wrap.setAttribute('aria-label','Tabla de posiciones, desplazable horizontalmente');wrap.tabIndex=0;
 const t=el('table','standings-table'),head=el('thead'),body=el('tbody'),row=el('tr');
 t.setAttribute('aria-label',table.phase+' · clasificación oficial');
 const cols=[['Pos.','Posición'],['Equipo','Equipo'],['PJ','Partidos jugados'],['PG','Partidos ganados'],['PE','Partidos empatados'],['PP','Partidos perdidos'],['GF','Goles a favor'],['GC','Goles en contra'],['DG','Diferencia de gol'],['Pts','Puntos']];
 for(const [label,full] of cols){const th=el('th','',label);th.scope='col';th.title=full;th.setAttribute('aria-label',full);row.append(th)}
 head.append(row);
 for(const r of table.rows){
  const group=groupZones?.[r.team],zone=zones?.[r.team]||group?.zone;
  const tr=el('tr',[r.team==='uc'?'standing-uc':'',zone?'standing-zone zone-'+zone:''].filter(Boolean).join(' '));
  const team=el('th','standing-team');team.scope='row';team.append(teamIdentity(data.teams[r.team],{id:r.team}));
  if(zone)team.append(el('small','standing-zone-label',group?.label||zoneLabels[zone]));
  tr.append(el('td','',r.rank),team);
  for(const key of ['played','wins','draws','losses','goalsFor','goalsAgainst','goalDifference','points']){const derived=r.derivedFields?.includes(key),cell=el('td',key==='points'?'standing-points':'',cellValue(r[key])+(derived?'*':''));if(derived)cell.title='Calculado a partir de resultados oficiales verificados';tr.append(cell)}
  body.append(tr);
 }
 t.append(head,body);wrap.append(t);root.append(heading,wrap,sourceLink(table.source,'Clasificación oficial ↗'));
 if(table.derivedSources){
  const note=el('details','stats-sources');note.append(el('summary','','* Datos calculados a partir de '+table.derivedMatchCount+' resultados oficiales'));
  note.append(el('p','muted','Se completan solamente campos ausentes; posiciones y puntos oficiales permanecen intactos.'));
  for(const [i,url] of table.derivedSources.entries())note.append(sourceLink(url,'Resultados oficiales '+(i+1)+' ↗'));
  root.append(note);
 }
 if(groupZones){
  const legend=el('div','standings-legend');
  for(const zone of new Set(Object.values(groupZones).map(g=>g.zone)))legend.append(el('span','legend-zone zone-'+zone,cupZoneLabels[zone]));
  root.append(legend,sourceLink(cupFormat(data,competitionId).source,'Formato oficial del grupo ↗'));
 }
 if(zones){
  const legend=el('div','standings-legend');
  for(const [zone,label] of Object.entries(zoneLabels))legend.append(el('span','legend-zone zone-'+zone,label));
  root.append(legend,el('p','muted','Destinos internacionales 2027 confirmados, incluidos los cupos por copas y reasignaciones.'),sourceLink(qualificationSources.international,'Cupos internacionales ↗'),sourceLink(qualificationSources.descent,'Descensos ↗'));
 }
}
export function renderStandings(root,data,competitionId='liga-primera',now=Date.now()){
 const current=standingsFor(data,competitionId,now);
 root.replaceChildren();
 if(current.status==='not_applicable'){
  const empty=el('div','competition-empty');empty.append(el('strong','','Sin tabla en esta fase'),el('p','muted',current.phase+' · Eliminación directa.'),sourceLink(current.source,'Formato oficial ↗'));root.append(empty);
 }else if(!current.tables.length){
  const empty=el('div','competition-empty');empty.append(el('strong','','Clasificación pendiente de publicación'),el('p','muted','Todavía no hay una tabla oficial incorporada para '+(competitions[competitionId]||'esta competición')+'.'));root.append(empty);
 }
 for(const table of current.tables)renderTable(root,enrichHistoricalStanding(table,data,competitionId,now),data,competitionId);
 if(current.tables.length)root.append(el('p','muted result-count-note','Posiciones y puntos según el organizador; no se calculan a partir de los partidos de la UC.'));
}
