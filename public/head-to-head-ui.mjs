import {competitionLabel} from './competition-extras.mjs';
import {teamIdentity,matchIdentity} from './team-identity.mjs';
import {competitions,playedDay} from './competition.mjs';
import {localDayLabel} from './calendar.mjs';

const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
const signed=n=>n>0?'+'+n:String(n);
const percentage=n=>n===null?'—':new Intl.NumberFormat('es-CL',{maximumFractionDigits:1}).format(n)+'%';
const source=m=>{const a=el('a','competition-source','Resultado oficial ↗');a.href=m.result.source;a.target='_blank';a.rel='noopener noreferrer';return a};
const scope=h=>h.coverage.map(c=>c.year).sort().join(' · ');
const coverageHint=h=>h.coverage.some(c=>['partial','pending'].includes(c.status))?' · Cobertura parcial o pendiente':'';
const outcomes={V:'Victoria',E:'Empate',D:'Derrota'};
const outcome=code=>{const n=el('span','result-outcome outcome-'+code,code);n.title=outcomes[code];n.setAttribute('aria-label',outcomes[code]);return n};
const record=s=>'V '+s.wins+' · E '+s.draws+' · D '+s.losses;
const coverageLabels={complete:'Calendario completo',partial:'Calendario parcial',pending:'Calendario pendiente',unavailable:'Competición sin cobertura'};
function matchRow(m){
 const row=el('article','h2h-match'),top=el('div','h2h-match-top'),score=matchIdentity(m,m.result.homeGoals+' – '+m.result.awayGoals,'h2h-score');
 top.append(el('small','muted',localDayLabel(playedDay(m))),outcome(m.outcome));
 row.append(top,score,competitionLabel(m,[m.phase,m.home==='uc'?'Local':'Visitante']));
 if(m.result.homePenalties!==null)row.append(el('p','muted','Penales: '+m.result.homePenalties+' – '+m.result.awayPenalties));
 row.append(source(m));return row;
}
function venueCard(label,s){
 const box=el('div','h2h-venue-card');
 box.append(el('strong','',label),el('span','h2h-venue-rate',percentage(s.winRate)),
  el('small','muted',s.played?s.played+' PJ · '+record(s):'Sin partidos verificados'));
 if(s.played)box.append(el('small','','GF '+s.goalsFor+' · GC '+s.goalsAgainst));
 return box;
}
export function renderRivalHistory(root,history,rival){
 root.replaceChildren();
 if(!rival){root.append(el('p','empty-state','Sin rivales registrados en los calendarios disponibles.'));return}
 const h=history,s=h.total;
 const heading=el('h4','h2h-rival-name');heading.append(teamIdentity({name:'Universidad Católica',short:'UC'},{id:'uc'}),el('span','','vs'),teamIdentity(rival,{id:rival.id}));
 root.append(heading,el('p','muted h2h-period','Temporadas consultadas: '+(scope(h)||'Sin cobertura')+coverageHint(h)));
 if(!s.played)root.append(el('p','competition-empty','Sin enfrentamientos con resultado oficial verificado para esta selección.'));
 else{
  const metrics=el('div','h2h-metrics');
  for(const [label,value] of [['Partidos',s.played],['Victorias',s.wins],['Empates',s.draws],['Derrotas',s.losses],['Dif. goles',signed(s.goalDifference)]]){
   const item=el('div','result-metric');item.append(el('strong','',value),el('small','',label));metrics.append(item);
  }
  const split=el('div','h2h-venue');
  split.append(venueCard('Local',h.home),venueCard('Visitante',h.away));
  const overview=el('div','h2h-summary');
  overview.append(metrics,el('p','result-goals','GF '+s.goalsFor+' · GC '+s.goalsAgainst+' · '+percentage(s.winRate)+' de victorias'),split);
  const recent=el('div','h2h-recent');recent.append(el('h4','result-heading','Últimos enfrentamientos'));
  const list=el('div','h2h-list');for(const m of h.matches.slice(0,5))list.append(matchRow(m));recent.append(list);
  if(h.matches.length>5){
   const detail=el('details','results-history'),older=el('div','h2h-list');
   detail.append(el('summary','','Ver anteriores · '+(h.matches.length-5)));
   for(const m of h.matches.slice(5))older.append(matchRow(m));detail.append(older);recent.append(detail);
  }
  const grid=el('div','h2h-grid');grid.append(overview,recent);root.append(grid);
  root.append(el('p','muted h2h-note','Localía según local/visitante del fixture, incluso en sedes neutrales. Los penales no modifican el balance de victorias, empates y derrotas.'));
 }
 const detail=el('details','h2h-coverage'),list=el('ul','h2h-coverage-list');
 detail.append(el('summary','','Cobertura de los datos'));
 for(const c of h.coverage)list.append(el('li','',c.year+' · '+coverageLabels[c.status]+' · '+c.played+' resultado'+(c.played===1?'':'s')+' verificado'+(c.played===1?'':'s')+(c.missing?' · '+c.missing+' sin resultado validado':'')));
 detail.append(list);root.append(detail);
 root.append(el('p','muted h2h-note','Solo resultados oficiales de las temporadas consultadas; no representa el historial de toda la historia del club.'));
}
export function createRivalPreview(history,rival,onOpen){
 const box=el('div','h2h-preview'),s=history.total;
 box.append(el('h4','','Antecedentes frente al rival'),el('p','muted h2h-preview-period','Temporadas disponibles: '+scope(history)+coverageHint(history)));
 if(s.played){
  const last=history.matches[0];
  box.append(el('strong','h2h-preview-record',s.played+' PJ · '+record(s)),el('p','muted','GF '+s.goalsFor+' · GC '+s.goalsAgainst),
   el('p','h2h-preview-last','Último: UC '+last.gf+' – '+last.ga+' '+rival.name+' · '+localDayLabel(playedDay(last))),source(last));
 }else box.append(el('p','muted','Sin antecedentes verificados en las temporadas disponibles.'));
 const button=el('button','secondary h2h-open','Ver historial ante el rival');button.type='button';button.onclick=onOpen;box.append(button);
 return box;
}
