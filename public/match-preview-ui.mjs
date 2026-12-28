import {playedDay} from './competition.mjs';
import {localDayLabel,fixtureDateLabel} from './calendar.mjs';

const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
const rate=n=>new Intl.NumberFormat('es-CL',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n);
const source=(url,label)=>{const a=el('a','competition-source',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a};
const labels={V:'Victoria',E:'Empate',D:'Derrota'};
const modes={confirmed:'Vigente / oficial',projected:'Proyección',rumors:'Con rumores'};
const metric=(label,value)=>{const n=el('div','preview-metric');n.append(el('strong','',value),el('small','muted',label));return n};
function probabilityCards(f){
 const box=el('div','preview-probabilities');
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
  box.append(probabilityCards(preview.forecast),el('p','muted','Referencia experimental · Liga '+preview.reference.year));
 }else box.append(el('p','muted','Sin estimación verificable por ahora.'));
 const a=el('a','secondary preview-link','Ver análisis del partido');a.href='#analisis-previo';box.append(a);
 return box;
}
function compareTeam(name,row,mean){
 const card=el('div','preview-team'),metrics=el('div','preview-team-metrics');
 card.append(el('h4','',name),el('p','muted',row.rank+'° · '+row.played+' PJ · V '+row.wins+' · E '+row.draws+' · D '+row.losses));
 metrics.append(metric('GF / partido',rate(row.attack)),metric('GC / partido',rate(row.conceded)));card.append(metrics);
 const comparisons=el('div','preview-comparisons');
 comparisons.append(el('span','preview-comparison '+(row.attack>mean?'positive':row.attack<mean?'caution':''),
  row.attack>mean?'Ataque sobre promedio':row.attack<mean?'Ataque bajo promedio':'Ataque en el promedio'),
  el('span','preview-comparison '+(row.conceded<mean?'positive':row.conceded>mean?'caution':''),
  row.conceded<mean?'Recibe menos goles que la media':row.conceded>mean?'Recibe más goles que la media':'GC en el promedio'));
 card.append(comparisons);return card;
}
function formPanel(preview,rivalName){
 const box=el('div','preview-block');
 box.append(el('h3','','Forma reciente'),el('p','muted','Últimos partidos oficiales UC registrados, más reciente primero.'));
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
export function renderMatchPreview(root,preview,{starters=[],system='4-2-3-1',mode='projected',onPlayer=()=>{}}={}){
 root.replaceChildren();
 if(!preview.match){root.append(el('p','competition-empty','Sin encuentro próximo con fecha y rival verificados para analizar.'));return}
 const m=preview.match,rival=m.home==='uc'?m.awayTeam:m.homeTeam,ref=preview.reference,f=preview.forecast;
 const header=el('div','preview-header');
 header.append(el('h3','',m.homeTeam.name+' vs '+m.awayTeam.name),el('p','muted',fixtureDateLabel(m)+' · '+m.competition),source(m.source,'Programación oficial ↗'));root.append(header);
 const grid=el('div','preview-grid'),comparison=el('div','preview-block'),forecast=el('div','preview-block');
 comparison.append(el('h3','','Comparación de rendimiento'));
 if(ref){
  comparison.append(el('p','muted','Liga de Primera '+ref.year+' · '+ref.table.phase+' · al '+localDayLabel(ref.table.asOf)));
  const teams=el('div','preview-team-grid');
  teams.append(compareTeam('Universidad Católica',ref.uc,ref.leagueMean),compareTeam(rival.name,ref.rival,ref.leagueMean));
  comparison.append(teams,el('p','muted','Promedio de liga: '+rate(ref.leagueMean)+' goles por equipo y partido.'),source(ref.table.source,'Tabla oficial ↗'));
  if(ref.derivedGA)comparison.append(el('p','muted','GC no publicado directamente: calculado como GF − diferencia de gol cuando corresponde.'));
 }else comparison.append(el('p','competition-empty','No hay una clasificación de liga comparable y reconciliada de ambos equipos en la temporada del partido o la anterior.'));
 comparison.append(formPanel(preview,rival.name));
 forecast.append(el('h3','','Estimación a 90 min · Poisson'));
 if(f.available){
  forecast.append(probabilityCards(f),el('p','preview-emphasis','Goles medios estimados: UC '+rate(f.lambda.uc)+' · '+rival.name+' '+rate(f.lambda.rival)));
  const venue=el('div','preview-venue');
  venue.append(el('strong','',f.venue==='home'?'UC como local nominal':'UC como visitante nominal'),
   el('p','muted',f.split.played+' PJ · '+f.split.wins+' V · '+f.split.draws+' E · '+f.split.losses+' D · GF '+f.split.goalsFor+' · GC '+f.split.goalsAgainst),
   el('p','muted','GF/PJ '+rate(f.split.goalsFor/f.split.played)+' · GC/PJ '+rate(f.split.goalsAgainst/f.split.played)));
  forecast.append(venue);
  const details=el('details','preview-method');details.append(el('summary','','Cómo se calcula'),
   el('p','','Media UC = GF/PJ de la UC en esa localía × GC/PJ del rival en liga ÷ promedio de goles por equipo de la liga. Media rival = GF/PJ del rival × GC/PJ de la UC en esa localía ÷ promedio de liga.'),
   el('p','','Distribuciones Poisson independientes de los goles; suma de marcadores a favor de UC, empates y marcadores adversos. Porcentajes enteros ajustados para sumar 100%.'),
   el('p','','Una tabla oficial completa, al menos 10 equipos y 10 partidos por equipo; totales de liga reconciliados con los resultados UC y al menos 10 partidos de la UC en la localía nominal.'));
  forecast.append(details,el('p','muted','Referencia experimental, no validada mediante pruebas retrospectivas. Usa Liga '+ref.year+'; no modela cambios de plantel, lesiones, entrenador, localía específica del rival, prórrogas ni tandas. No estima clasificación a otra fase.'));
 }else forecast.append(el('p','competition-empty','Estimación no disponible. '+f.reason));
 grid.append(comparison,forecast);root.append(grid,lineupPanel(starters,system,mode,preview.highlights,ref,onPlayer));
}
