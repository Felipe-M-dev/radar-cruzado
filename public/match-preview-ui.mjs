import {competitionLabel} from './competition-extras.mjs';
import {broadcastLabel} from './broadcast.mjs';
import {teamIdentity,matchIdentity} from './team-identity.mjs';
import {playedDay} from './competition.mjs';
import {localDayLabel,fixtureDateLabel} from './calendar.mjs';
import {roundedProbabilities} from './poisson.mjs';
import {historyData} from './history-data.mjs';

const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
const rate=n=>new Intl.NumberFormat('es-CL',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n);
const source=(url,label)=>{const a=el('a','competition-source',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a};
const labels={V:'Victoria',E:'Empate',D:'Derrota'};
const modes={confirmed:'Vigente / oficial',projected:'Proyección',rumors:'Con rumores'};
const metric=(label,value)=>{const n=el('div','preview-metric');n.append(el('strong','',value),el('small','muted',label));return n};
function probabilityCards(f,variant='reference'){
 const box=el('div','preview-probabilities '+variant);
 for(const [key,label,cls] of [['win','Victoria UC','win'],['draw','Empate','draw'],['loss','Derrota UC','loss']]){
  const card=el('div','preview-probability '+cls);
  card.append(el('strong','',f.rounded[key]+'%'),el('small','',label));box.append(card);
 }
 return box;
}
export function createMatchPreviewLink(preview){
 const box=el('div','fixture-analysis-link');
 box.append(el('h4','','Análisis previo'));
 if(preview.forecast?.available){
  box.append(probabilityCards(preview.forecast),el('p','muted','Poisson V7.8 · Ref. experimental · Liga '+preview.reference.year));
 }else box.append(el('p','muted','Sin estimación verificable por ahora.'));
 const a=el('a','secondary preview-link','Ver análisis del partido');a.href='#analisis-previo';box.append(a);
 return box;
}
function compareTeam(team,id,row,mean,profile){
 const card=el('div','preview-team'),metrics=el('div','preview-team-metrics');
 const heading=el('h4','');heading.append(teamIdentity(team,{id}));
 card.append(heading,el('p','muted',row.rank+'° · '+row.played+' PJ · V '+row.wins+' · E '+row.draws+' · D '+row.losses));
 metrics.append(metric('GF / partido',rate(row.attack)),metric('GC / partido',rate(row.conceded)));card.append(metrics);
 const comparisons=el('div','preview-comparisons');
 comparisons.append(el('span','preview-comparison '+(row.attack>mean?'positive':row.attack<mean?'caution':''),
  row.attack>mean?'Ataque sobre promedio':row.attack<mean?'Ataque bajo promedio':'Ataque en el promedio'),
  el('span','preview-comparison '+(row.conceded<mean?'positive':row.conceded>mean?'caution':''),
  row.conceded<mean?'Recibe menos goles que la media':row.conceded>mean?'Recibe más goles que la media':'GC en el promedio'));
 card.append(comparisons);
 if(profile){
  const venues=el('div','preview-team-venues');
  for(const [label,split] of [['Local',profile.home],['Visitante',profile.away]]){
   const line=el('div','preview-team-venue');line.append(el('strong','',label+' · '+split.played+' PJ'),
    el('small','muted','V '+split.wins+' · E '+split.draws+' · D '+split.losses+' · GF '+split.goalsFor+' · GC '+split.goalsAgainst));venues.append(line);
  }
  card.append(venues);
 }
 return card;
}
function formPanel(preview,rivalName){
 const box=el('div','preview-block');
 box.append(el('h3','','Forma reciente'));
 if(preview.league){
  const data=preview.league;
  box.append(el('p','muted','Últimos cinco resultados de Liga '+data.year+' · más reciente primero.'));
  for(const [name,profile] of [['Universidad Católica',data.uc],[rivalName,data.rival]]){
   const row=el('div','league-form-row'),form=el('div','preview-form');
   row.append(el('strong','',name));
   for(const m of profile.recent){
    const a=source(data.source,m.outcome);a.className='result-outcome outcome-'+m.outcome;
    a.title=localDayLabel(m.date)+' · '+(historyData.calendar.teams[m.opponent]?.name||m.opponent)+' · '+name+' '+m.gf+'–'+m.ga+' · '+labels[m.outcome];
    a.setAttribute('aria-label',a.title);form.append(a);
   }
   row.append(form);box.append(row);
  }
  box.append(source(data.source,'Resultados oficiales de la temporada ↗'));return box;
 }
 box.append(el('p','muted','Últimos partidos oficiales UC registrados, más reciente primero.'));
 const form=el('div','preview-form');
 for(const m of preview.recent){
  const a=source(m.result.source,m.outcome);a.className='result-outcome outcome-'+m.outcome;
  a.title=localDayLabel(playedDay(m))+' · '+(m.home==='uc'?m.awayTeam.name:m.homeTeam.name)+' · UC '+m.gf+'–'+m.ga+' · '+labels[m.outcome];
  a.setAttribute('aria-label',a.title);form.append(a);
 }
 if(preview.recent.length)box.append(form);else box.append(el('p','muted','Sin partidos UC verificados.'));
 box.append(el('p','muted','Sin serie reciente independiente de '+rivalName+' en los datos incorporados.'));
 return box;
}
function lineupPanel(starters,system,mode,highlights,reference,onPlayer){
 const block=el('div','preview-block');
 block.append(el('h3','','Once de referencia'),el('p','muted',system+' · '+(modes[mode]||'Proyección')+' · No es una alineación oficial.'));
 const grid=el('div','preview-lineup');
 for(const {role,player} of starters){
  const b=el('button','preview-player'+(player?'':' vacant'));b.type='button';b.disabled=!player;
  b.append(el('small','',role),el('strong','',player?.name||'Vacante'));
  if(player&&!['vigente','oficial','renovacion_oficial'].includes(player.status))b.append(el('span','preview-pending','Pendiente'));
  if(player)b.onclick=()=>onPlayer(player);
  grid.append(b);
 }
 block.append(grid,el('h4','preview-subhead','Jugadores destacados con datos completos'));
 if(highlights.length){
  const rows=el('div','preview-highlights');
  for(const h of highlights){
   const row=el('div','preview-highlight'),b=el('button','',h.player.name);b.type='button';b.onclick=()=>onPlayer(h.player);
   row.append(b,el('strong','',h.value+' '+h.label.toLowerCase()+' · Liga '+reference.year));
   for(const url of h.sources)row.append(source(url,'Fuente oficial ↗'));
   rows.append(row);
  }
  block.append(rows);
 }else block.append(el('p','muted','Sin cifras individuales positivas y completas comparables para este once.'));
 block.append(el('p','muted','Solo jugadores oficiales del once con métricas completas. No es un ranking general de calidad ni confirma titularidad.'));
 return block;
}
const decimal3=n=>new Intl.NumberFormat('es-CL',{minimumFractionDigits:3,maximumFractionDigits:3}).format(n);
const percent=n=>new Intl.NumberFormat('es-CL',{maximumFractionDigits:1}).format(n*100)+'%';
function evaluationPanel(e){
 const box=el('section','preview-block model-evaluation');
 box.append(el('h3','','Evaluación retrospectiva del modelo'));
 if(!e||!e.count){box.append(el('p','muted','No hay un archivo de liga completo y reconciliado para una evaluación comparable.'));return box}
 box.append(el('p','muted','Liga '+e.year+' · '+e.count+' de '+e.total+' partidos comparables · '+localDayLabel(e.start)+' a '+localDayLabel(e.end)+' · '+e.uc.count+' encuentros UC.'));
 const table=el('table','model-evaluation-table'),head=el('thead'),header=el('tr');
 for(const label of ['Modelo','Acierto','Brier ↓','Pérdida log. ↓'])header.append(el('th','',label));
 head.append(header);table.append(head);
 const body=el('tbody');
 for(const [id,label] of [['base','Poisson V7.8'],['enhanced','Alternativa V7.9'],['frequencies','Frecuencia liga']]){
  const item=e.summary[id],tr=el('tr','evaluation-row '+id);
  tr.append(el('td','',label),el('td','',percent(item.accuracy)),el('td','',decimal3(item.brier)),el('td','',decimal3(item.logLoss)));body.append(tr);
 }
 table.append(body);const wrap=el('div','model-evaluation-scroll');wrap.append(table);box.append(wrap);
 const better=e.summary.enhanced.brier<e.summary.base.brier&&e.summary.enhanced.logLoss<e.summary.base.logLoss;
 box.append(el('p','preview-emphasis',better?'La variante mejora ambas pérdidas frente a V7.8 en esta muestra; falta validación independiente.':'La variante V7.9 no mejora ambas pérdidas frente a V7.8 en esta muestra. Se conserva V7.8 como referencia.'));
 if(e.summary.frequencies.brier<e.summary.base.brier&&e.summary.frequencies.brier<e.summary.enhanced.brier&&e.summary.frequencies.logLoss<e.summary.base.logLoss&&e.summary.frequencies.logLoss<e.summary.enhanced.logLoss)
  box.append(el('p','muted','El punto de referencia simple (frecuencia de resultados previos de la liga) obtuvo menor Brier y pérdida logarítmica que ambos Poisson.'));
 box.append(el('p','muted','Acierto: resultado de mayor probabilidad; Brier y pérdida logarítmica: cuanto menor, mejor. Todos los modelos se evalúan en los mismos partidos, usando solo resultados de fechas anteriores y un mínimo de 10 partidos por localía relevante. V7.8 usa la UC como referencia en sus encuentros y el equipo local en los demás. Son predicciones reconstruidas, no pronósticos emitidos en 2026.'));
 if(e.ucRows.length){
  const details=el('details','preview-method evaluation-details');details.append(el('summary','','Comparar predicciones y resultados UC · '+e.ucRows.length+' partidos'));
  const list=el('div','evaluation-results');
  for(const r of [...e.ucRows].reverse()){
   const m=r.match,local=m.home==='uc',rival=historyData.calendar.teams[local?m.away:m.home]?.name||'Rival',gf=local?m.homeGoals:m.awayGoals,ga=local?m.awayGoals:m.homeGoals;
   const oriented=p=>roundedProbabilities(local?p:{win:p.loss,draw:p.draw,loss:p.win});
   const b=oriented(r.base),a=oriented(r.enhanced);
   const row=el('div','evaluation-result');
   row.append(el('strong','',localDayLabel(m.date)+' · '+rival+' · UC '+gf+'–'+ga),el('small','muted',(local?'Local':'Visitante')+' · '+r.trainingMatches+' partidos de entrenamiento'),
    el('span','','V7.8: '+b.win+' / '+b.draw+' / '+b.loss+'% · V7.9: '+a.win+' / '+a.draw+' / '+a.loss+'%'));
   list.append(row);
  }
  details.append(el('p','muted','Porcentajes en orden victoria UC / empate / derrota UC.'),list);box.append(details);
 }
 box.append(source(e.source,'Archivo oficial de resultados ↗'),el('p','muted','Evaluación de una sola temporada, no calibración prospectiva ni garantía de acierto en otra competición. No se ajustaron los parámetros de la variante para mejorar esta muestra.'));
 return box;
}
export function renderMatchPreview(root,preview,{starters=[],system='4-2-3-1',mode='projected',onPlayer=()=>{}}={}){
 root.replaceChildren();
 if(!preview.match){root.append(el('p','competition-empty','Sin encuentro próximo con fecha y rival verificados para analizar.'),evaluationPanel(preview.evaluation));return}
 const m=preview.match,rival=m.home==='uc'?m.awayTeam:m.homeTeam,ref=preview.reference,f=preview.forecast;
 const header=el('div','preview-header');
 header.append(matchIdentity(m),competitionLabel(m,[fixtureDateLabel(m)]),broadcastLabel(m,{showRights:true}),source(m.source,'Programación oficial ↗'));root.append(header);
 const grid=el('div','preview-grid'),comparison=el('div','preview-block'),forecast=el('div','preview-block');
 comparison.append(el('h3','','Comparación de rendimiento'));
 if(ref){
  comparison.append(el('p','muted','Liga de Primera '+ref.year+' · '+ref.table.phase+' · al '+localDayLabel(ref.table.asOf)));
  const teams=el('div','preview-team-grid');
  teams.append(compareTeam(m.home==='uc'?m.homeTeam:m.awayTeam,'uc',ref.uc,ref.leagueMean,preview.league?.uc),compareTeam(rival,m.home==='uc'?m.away:m.home,ref.rival,ref.leagueMean,preview.league?.rival));
  comparison.append(teams,el('p','muted','Promedio de liga: '+rate(ref.leagueMean)+' goles por equipo y partido.'),source(ref.table.source,'Tabla oficial ↗'));
  if(ref.derivedGA)comparison.append(el('p','muted','GC no publicado directamente: calculado como GF − diferencia de gol cuando corresponde.'));
 }else comparison.append(el('p','competition-empty','No hay una clasificación de liga comparable y reconciliada de ambos equipos en la temporada del partido o la anterior.'));
 comparison.append(formPanel(preview,rival.name));
 forecast.append(el('h3','','Estimación a 90 min · Poisson'));
 if(f.available){
  forecast.append(el('h4','preview-subhead','Referencia V7.8'),probabilityCards(f),el('p','preview-emphasis','Goles medios estimados: UC '+rate(f.lambda.uc)+' · '+rival.name+' '+rate(f.lambda.rival)));
  const venue=el('div','preview-venue');
  venue.append(el('strong','',f.venue==='home'?'UC como local nominal':'UC como visitante nominal'),
   el('p','muted',f.split.played+' PJ · '+f.split.wins+' V · '+f.split.draws+' E · '+f.split.losses+' D · GF '+f.split.goalsFor+' · GC '+f.split.goalsAgainst),
   el('p','muted','GF/PJ '+rate(f.split.goalsFor/f.split.played)+' · GC/PJ '+rate(f.split.goalsAgainst/f.split.played)));
  forecast.append(venue);
  const details=el('details','preview-method');details.append(el('summary','','Cómo se calcula'),
   el('p','','Media UC = GF/PJ de la UC en esa localía × GC/PJ del rival en liga ÷ promedio de goles por equipo de la liga. Media rival = GF/PJ del rival × GC/PJ de la UC en esa localía ÷ promedio de liga.'),
   el('p','','Distribuciones Poisson independientes de los goles; suma de marcadores a favor de UC, empates y marcadores adversos. Porcentajes enteros ajustados para sumar 100%.'),
   el('p','','Una tabla oficial completa, al menos 10 equipos y 10 partidos por equipo; totales de liga reconciliados con los resultados UC y al menos 10 partidos de la UC en la localía nominal.'));
  forecast.append(details,el('p','muted','Referencia experimental V7.8 · Liga '+ref.year+'; no modela cambios de plantel, lesiones, entrenador, localía específica del rival, prórrogas ni tandas. No estima clasificación a otra fase.'));
  if(preview.alternative){
   const alt=el('div','preview-alternative'),alternate=preview.alternative;
   alt.append(el('h4','preview-subhead','Escenario alternativo V7.9'),probabilityCards(alternate,'alternative'),el('p','muted','Goles medios estimados: UC '+rate(alternate.lambda.uc)+' · '+rival.name+' '+rate(alternate.lambda.rival)));
   const method=el('details','preview-method');method.append(el('summary','','Cómo se calcula la alternativa'),
    el('p','','Tasas de cada equipo en su localía: suavizadas con cinco partidos equivalentes de su media general y ponderadas por forma reciente (85% tasa suavizada, 15% últimos cinco en liga). Se cruzan ataque y defensa de ambos y se dividen por la media de goles de liga de esa localía. Poisson independiente.'),
    el('p','muted',alternate.trainingMatches+' encuentros previos de Liga '+preview.league.year+'. Los parámetros son fijos y no se ajustaron con los resultados de la evaluación.'));
   alt.append(method,el('p','muted','Variante experimental; no sustituye automáticamente la referencia. Consulta la evaluación retrospectiva más abajo.'));forecast.append(alt);
  }
 }else forecast.append(el('p','competition-empty','Estimación no disponible. '+f.reason));
 grid.append(comparison,forecast);root.append(grid,lineupPanel(starters,system,mode,preview.highlights,ref,onPlayer),evaluationPanel(preview.evaluation));
}
