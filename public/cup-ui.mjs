import {cupJourney} from './cup.mjs';
import {teamIdentity} from './team-identity.mjs';
import {fixtureDateLabel} from './calendar.mjs';
import {validResult} from './competition.mjs';

const el=(tag,cls='',text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(text);return n};
const link=(url,label)=>{const a=el('a','competition-source',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a};
const statusLabels={qualified_pending:'UC clasificada · programación pendiente',not_registered:'Sin partidos UC registrados',transferred:'UC pasa a Sudamericana',registered:'Partidos registrados',conditional:'Por definir · sujeto a clasificación',not_played:'UC fuera de competencia',bypassed:'UC clasificada directamente',advanced:'UC clasificada',eliminated:'UC eliminada',champion:'UC campeona',runner_up:'UC subcampeona'};
const matchStates={scheduled:'Programado',date_only:'Fecha confirmada',weekend:'Fin de semana previsto',postponed:'Postergado',cancelled:'Cancelado',played:'Resultado pendiente de validación'};
function seriesCard(series,phase,data,now){
 const card=el('div','cup-series'),teams=el('div','cup-series-teams'),score=series.aggregate?series.aggregate.join(' – '):'— : —';
 teams.append(teamIdentity(data.teams.uc,{id:'uc',layout:'stack'}),el('strong','cup-aggregate',score),teamIdentity(data.teams[series.rival],{id:series.rival,layout:'stack'}));
 card.append(teams,el('small','muted',series.aggregate?(series.status==='decided'?(phase.legs===2?'Marcador global':'Marcador final'):'Marcador parcial · no definitivo'):'Sin marcador confirmado'));
 if(series.penalties)card.append(el('p','cup-penalties','Penales (UC – rival): '+series.penalties.join(' – ')));
 if(series.winner)card.append(el('p','cup-winner','Ganador de la '+(phase.legs===2?'llave':'partido')+': '+data.teams[series.winner].name));
 else card.append(el('p','muted',series.status==='incomplete'?'Llave pendiente de completar o validar.':'Definición pendiente.'));
 for(const m of series.fixtures){
  const line=el('div','cup-leg'),ok=validResult(m,data,now);
  line.append(el('strong','',m.phase),el('span','',data.teams[m.home].name+' '+(ok?m.result.homeGoals+' – '+m.result.awayGoals:'vs.')+' '+data.teams[m.away].name),el('small','muted',fixtureDateLabel(m)+' · '+(ok?'Resultado oficial':(matchStates[m.status]||'Por confirmar'))),link(ok?m.result.source:m.source,ok?'Resultado oficial ↗':'Programación oficial ↗'));
  card.append(line);
 }
 return card;
}
export function renderCup(root,data,id,now=Date.now()){
 root.replaceChildren();
 if(id==='liga-primera'){root.hidden=true;return}
 root.hidden=false;
 const journey=cupJourney(data,id);
 if(!journey){root.append(el('p','muted','Formato de fases pendiente de verificación para esta temporada.'));return}
 const list=el('div','cup-journey');
 root.append(el('p','muted','Recorrido de la UC en esta competición. Las fases futuras no implican clasificación confirmada.'));
 for(const p of journey.phases){
  const item=el('section','cup-stage cup-status-'+p.status),head=el('div','cup-stage-head');
  head.append(el('h4','',p.label),el('span','cup-stage-status',statusLabels[p.status]));item.append(head);
  if(p.group){
   const r=p.group.table.rows.find(r=>r.team==='uc'),out=p.group.zones.uc;
   item.append(el('p','cup-group-result','Posición '+r.rank+' · '+r.points+' pts · '+out.label),link(p.group.table.source,'Tabla oficial ↗'));
  }else if(p.legs===0&&p.fixtures.length)item.append(el('p','muted','Partidos de grupo: '+p.fixtures.length+' registrados; clasificación final pendiente.'));
  for(const series of p.series)item.append(seriesCard(series,p,data,now));
  list.append(item);
 }
 root.append(list,link(journey.source,'Reglamento / formato oficial ↗'));
}
