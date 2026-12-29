import {matchTimeline,timelineCoverage,timelineMetrics,appearanceLabels,comparisonMetrics,positionalComparison,venuePerformance} from './performance.mjs';
import {metricLabels,metricText} from './player-stats.mjs';
import {playedDay} from './competition.mjs';
import {fixtureDateLabel} from './calendar.mjs';
import {seasonPlayers} from './historical-roster.mjs';
const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
const sourceLink=(url,label='Fuente oficial ↗')=>{const a=el('a','competition-source',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a};
const option=(select,value,label)=>{const o=el('option','',label);o.value=value;select.append(o)};
const format=n=>n===null?'—':n.toLocaleString('es-CL',{maximumFractionDigits:2});
const metricLabel=key=>metricLabels[key]||key;
const opponent=f=>f.home==='uc'?f.awayTeam:f.homeTeam;
const shortDate=f=>playedDay(f).slice(5).split('-').reverse().join('/');
const localLabel=f=>f.home==='uc'?'Local':'Visitante';
function metricSelect(keys,label,selected){
 const select=el('select','performance-select');select.setAttribute('aria-label',label);
 for(const key of keys)option(select,key,metricLabel(key));
 select.value=keys.includes(selected)?selected:keys[0];return select;
}
// Only scroll this horizontal chart; keep the user's position in the modal.
export function revealTimelinePoint(scroll,button){
 if(!scroll?.clientWidth||!button||!scroll.getBoundingClientRect||!button.getBoundingClientRect)return;
 const viewport=scroll.getBoundingClientRect(),point=button.getBoundingClientRect();
 if(!point.width)return;
 const left=viewport.left+(scroll.clientLeft||0),offset=point.left+point.width/2-left-scroll.clientWidth/2;
 scroll.scrollLeft=Math.max(0,Math.min(scroll.scrollWidth-scroll.clientWidth,(scroll.scrollLeft||0)+offset));
}
export function createPlayerTimeline(player,scope){
 const root=el('details','performance-details player-timeline');
 root.append(el('summary','','Evolución por partido'));
 const timeline=matchTimeline(player,scope);
 if(!timeline.points.length){
  root.append(el('p','muted',timeline.preseason?'Temporada aún no iniciada.':'Sin resultados verificados para este período.'));
  return root;
 }
 const metric=metricSelect(timelineMetrics,'Métrica de evolución','minutes'),controls=el('div','stats-filters'),body=el('div','timeline-body');
 controls.append(metric);root.append(controls,body);
 let selectedId=null,revealCurrent=()=>{};
 root.addEventListener('toggle',()=>{if(root.open)revealCurrent()});
 function render(){
  const key=metric.value,coverage=timelineCoverage(timeline,key),points=timeline.points;
  const valid=points.filter(p=>Number.isFinite(p.metrics[key]));
  const max=Math.max(key==='minutes'?90:1,...valid.map(p=>p.metrics[key]));
  const note=el('p','stats-coverage',metricLabel(key)+' · '+coverage.known+' de '+coverage.expected+' partidos conocidos con dato'+(coverage.missing?' · '+coverage.missing+' sin resultado verificado':'')+'.');
  const scroll=el('div','timeline-scroll');scroll.setAttribute('role','region');scroll.setAttribute('aria-label','Gráfico por partido, desplazable horizontalmente');scroll.tabIndex=0;
  const chart=el('div','timeline-chart'),detail=el('div','timeline-match-detail'),buttons=[];
  const navigation=el('div','timeline-navigation'),previous=el('button','timeline-arrow','‹'),next=el('button','timeline-arrow','›'),counter=el('span','timeline-position');
  previous.type=next.type='button';previous.title='Partido anterior';next.title='Partido siguiente';
  previous.setAttribute('aria-label','Partido anterior');next.setAttribute('aria-label','Partido siguiente');counter.setAttribute('aria-live','polite');
  navigation.append(previous,counter,next);
  let index=0;
  revealCurrent=()=>revealTimelinePoint(scroll,buttons[index]?.button);
  const show=p=>{
   index=points.indexOf(p);if(index<0)return;
   selectedId=p.fixture.id;
   previous.disabled=index===0;next.disabled=index===points.length-1;
   counter.textContent='Partido '+(index+1)+' de '+points.length;
   for(const {button,point} of buttons){button.setAttribute('aria-pressed',String(point===p));button.classList.toggle('selected',point===p)}
   const f=p.fixture;
   detail.replaceChildren(el('strong','',fixtureDateLabel(f)+' · '+opponent(f).name),el('span','muted',f.competition+' · '+localLabel(f)+' · UC '+f.gf+' – '+f.ga),el('span','',appearanceLabels[p.appearance]+' · '+metricLabel(key)+': '+(p.metrics[key]===null?'—':p.metrics[key])));
   if(p.sources.length)for(const [i,url] of p.sources.entries())detail.append(sourceLink(url,'Acta / ficha '+(i+1)+' ↗'));
   else detail.append(el('span','muted','Sin registro individual validado.'),sourceLink(f.result.source,'Resultado oficial ↗'));
   revealCurrent();
  };
  previous.onclick=()=>{if(index>0)show(points[index-1])};
  next.onclick=()=>{if(index<points.length-1)show(points[index+1])};
  for(const p of points){
   const value=p.metrics[key],button=el('button','timeline-point'),plot=el('span','timeline-plot'),label=el('span','timeline-value',value===null?'—':value);
   button.type='button';
   const name=opponent(p.fixture).name;
   button.title=fixtureDateLabel(p.fixture)+' · '+name+' · '+metricLabel(key)+': '+(value===null?'Sin dato':value)+' · '+appearanceLabels[p.appearance];
   button.setAttribute('aria-label',button.title);button.setAttribute('aria-pressed','false');
   if(value===null)plot.append(el('span','timeline-unknown','—'));
   else if(value===0)plot.append(el('span','timeline-zero'));
   else{const bar=el('span','timeline-bar');bar.style.height=100*value/max+'%';plot.append(bar)}
   plot.setAttribute('aria-hidden','true');label.setAttribute('aria-hidden','true');
   button.append(label,plot,el('span','timeline-date',shortDate(p.fixture)),el('span','timeline-opponent',opponent(p.fixture).short||name));
   button.onclick=()=>show(p);chart.append(button);buttons.push({button,point:p});
  }
  scroll.append(chart);
  const selected=points.find(p=>p.fixture.id===selectedId);
  // Preserve the chosen fixture if it has a value for the new metric.
  // Otherwise prefer the latest verified value, including an accredited zero.
  const defaultPoint=selected&&Number.isFinite(selected.metrics[key])?selected:valid.at(-1)||selected||points.at(-1);
  body.replaceChildren(note,el('p','muted timeline-scale','Escala: 0–'+max+' · — sin dato · 0 valor acreditado'),navigation,scroll,detail);
  show(defaultPoint);
  if(!valid.length)body.append(el('p','muted','No hay valores por partido verificados para esta métrica.'));
  body.append(el('p','muted stats-legend','Los totales oficiales de una competición pueden ser mayores que la suma de este gráfico: no se distribuyen entre partidos sin acta.'));
 }
 metric.addEventListener('change',render);render();return root;
}
export function renderPeerComparison(root,players,scope,role,onPlayer,selection={}){
 root.replaceChildren();
 const heading=el('h3','','Comparar jugadores por posición');root.append(heading);
 if(role==='all'){root.append(el('p','muted','Selecciona una posición en el filtro superior para comparar dos jugadores del mismo grupo.'));return}
 const pool=seasonPlayers(scope.year,players,role).slice().sort((a,b)=>a.name.localeCompare(b.name,'es'));
 if(pool.length<2){root.append(el('p','muted','Se necesitan dos jugadores documentados en esta posición.'));return}
 if(scope.preseason){root.append(el('p','muted','Temporada aún no iniciada. La comparación gráfica estará disponible con datos de competición.'));return}
 const filters=el('div','stats-filters peer-filters'),first=el('select'),second=el('select');
 first.setAttribute('aria-label','Primer jugador');second.setAttribute('aria-label','Segundo jugador');
 for(const p of pool){option(first,p.id,p.name);option(second,p.id,p.name)}
 first.value=pool.some(p=>p.id===selection.first)?selection.first:pool[0].id;
 second.value=pool.some(p=>p.id===selection.second&&p.id!==first.value)?selection.second:pool.find(p=>p.id!==first.value).id;
 const keys=comparisonMetrics.filter(k=>role==='POR'||!['cleanSheets','saves','goalsConceded'].includes(k));
 const metric=metricSelect(keys,'Métrica de comparación gráfica',selection.metric||'matches'),body=el('div','peer-chart-body');
 filters.append(first,second,metric);root.append(filters,body);
 function render(){
  selection.first=first.value;selection.second=second.value;selection.metric=metric.value;
  const comparison=positionalComparison(pool.find(p=>p.id===first.value),pool.find(p=>p.id===second.value),scope,role,metric.value);
  body.replaceChildren();
  if(!comparison){body.append(el('p','muted','Selecciona dos jugadores distintos.'));return}
  const max=Math.max(1,...comparison.rows.map(r=>r.item?.value??0)),chart=el('div','peer-chart');
  for(const {player,item} of comparison.rows){
   const line=el('div','peer-row'),top=el('div','peer-row-top'),name=el('button','stats-player',player.name);
   name.type='button';name.onclick=()=>onPlayer(player);
   top.append(name,el('strong','peer-value',metricText(item)));
   const track=el('div','peer-track');
   if(item?.value===null||item?.value===undefined)track.append(el('span','peer-no-data','Sin dato'));
   else if(item.value===0)track.append(el('span','peer-zero'));
   else{const bar=el('div','peer-bar'+(item.status==='partial'?' partial':''));bar.style.width=100*item.value/max+'%';track.append(bar)}
   track.setAttribute('aria-hidden','true');
   const note=item?.status==='complete'?'Total completo en partidos conocidos':item?.status==='partial'?'Total parcial · '+item.known+'/'+item.expected+' partidos conocidos con dato':'Sin dato verificado';
   line.append(top,track,el('small','muted',note+(item?.referenceTotals?.length?' · † Fuente de referencia no oficial':'')));chart.append(line);
  }
  body.append(chart,el('p','muted stats-legend',comparison.bothComplete?'Misma temporada, competición y grupo posicional. La comparación de volumen no equivale a una evaluación de calidad.':'* Barra rayada: total parcial. Los valores incompletos no son comparables directamente; no indican superioridad.'));
 }
 for(const select of [first,second,metric])select.addEventListener('change',render);render();
}
export function renderVenuePerformance(root,data,competition='all',now=Date.now()){
 root.replaceChildren();
 const split=venuePerformance(data,competition,now);
 root.append(el('h4','result-heading','Rendimiento local y visitante'));
 if(!split.total){root.append(el('p','muted','Sin resultados oficiales para comparar localía.'));return}
 const cards=el('div','venue-grid');
 for(const [key,label] of [['local','Local'],['away','Visitante']]){
  const s=split[key],card=el('div','venue-card'),top=el('div','venue-card-top'),bar=el('div','venue-bar'),counts=el('div','venue-counts');
  top.append(el('strong','',label),el('span','muted',s.played+' PJ'));
  card.append(top,el('strong','venue-rate',s.winRate===null?'—':format(s.winRate)+'%'),el('small','muted','Victorias'));
  if(s.played){
   for(const [stat,letter] of [['wins','V'],['draws','E'],['losses','D']]){
    if(s[stat]){const segment=el('span','venue-segment '+stat);segment.style.width=100*s[stat]/s.played+'%';bar.append(segment)}
    counts.append(el('span','venue-count '+stat,letter+' '+s[stat]));
   }
   bar.setAttribute('aria-hidden','true');card.append(bar,counts);
   card.append(el('p','venue-goals','GF '+s.goalsFor+' · GC '+s.goalsAgainst),el('small','muted',format(s.goalsForRate)+' GF/PJ · '+format(s.goalsAgainstRate)+' GC/PJ'));
  }else card.append(el('p','muted','Sin partidos registrados.'));
  cards.append(card);
 }
 root.append(cards,el('p','muted stats-legend','Localía según local/visita del fixture, incluso en sedes neutrales. V: victoria, E: empate, D: derrota. No incluye tandas de penales en el balance.'+(split.coverageComplete?'':' Cobertura parcial del calendario o resultados.')+(split.missing?' '+split.missing+' encuentro(s) sin resultado validado.':'')));
}
