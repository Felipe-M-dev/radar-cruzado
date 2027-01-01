import {UC,LEAGUE} from './historical-archive.mjs';
import {comparisonMetrics,comparisonGroups,positionName,positionGroup,comparisonPlayerFinder,filterComparisonRows,selectedComparison,comparisonEvolution,compareMetricDelta} from './historical-player-comparison.mjs';
const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
const button=(label,action)=>{const b=el('button','api-detail-link',label);b.type='button';b.addEventListener('click',action);return b};
const integer=new Intl.NumberFormat('es-CL',{maximumFractionDigits:0}),decimal=new Intl.NumberFormat('es-CL',{minimumFractionDigits:2,maximumFractionDigits:2});
const fmt=(v,mode)=>v==null?'—':(mode==='rate'?decimal:integer).format(v);
const metricText=(m,mode)=>m.notApplicable?'No aplica':mode==='rate'?fmt(m.per90,mode):m.value==null?'—':(m.complete?'':'≥ ')+fmt(m.value,mode);
const scope=(s)=>({year:s.year,team:s.team,competition:s.competition});
const labelOf=(side)=>side==='a'?'A':'B';
function optionList(input,rows,value){
 input.replaceChildren();
 for(const [v,label] of rows){const o=el('option','',label);o.value=String(v);input.append(o)}
 input.value=String(value??'');
 return input;
}
function field(parent,label,input,aria=label){
 const f=el('label','dc-history-field');input.setAttribute('aria-label',aria);f.append(el('span','',label),input);parent.append(f);return input;
}
function selector(parent,label,options,value,change,aria=label){
 const input=field(parent,label,el('select'),aria);optionList(input,options,value);input.addEventListener('change',()=>change(input.value));return input;
}
const sideState=(player,year)=>({player,query:'',year:String(year??'all'),team:String(UC),competition:String(LEAGUE)});
export const createPlayerComparisonState=(years=[])=>({a:sideState(6529,years[0]),b:sideState(6529,years[1]??years[0]),mode:'total',group:'auto',trend:'goals'});

export function renderHistoricalPlayerComparison(root,{data,state,table,teamName,teamBadge,competitionName,playerLabel}){
 const find=comparisonPlayerFinder(data),byId=new Map(data.players.map(p=>[p.id,p])),years=data.years;
 const first=data.players.find(p=>p.id===6529)||find('').find(p=>p.rows.some(r=>r.team===UC))||find('')[0];
 if(!first){root.replaceChildren(el('p','muted','El archivo no contiene jugadores para comparar.'));return}
 const header=el('div','dc-player-compare-header'),cards=el('div','dc-player-compare-pair'),toolbar=el('div','dc-player-compare-toolbar'),content=el('div','dc-player-compare-content');
 const hosts={a:el('section','dc-player-compare-card dc-player-compare-a'),b:el('section','dc-player-compare-card dc-player-compare-b')};
 cards.append(hosts.a,hosts.b);
 header.append(el('h3','','Comparar jugadores'),el('p','muted','Selecciona dos jugadores o el mismo en distintas temporadas. Totales de temporada de referencia del archivo 2018–2026, sujetos a cobertura y consistencia.'));
 const actions=el('div','dc-player-compare-actions');
 actions.append(button('Usar jugador A en B',()=>{state.b.player=state.a.player;state.b.query='';normalizeSide('b');renderSide('b');update()}),
 button('Intercambiar A y B',()=>{[state.a,state.b]=[state.b,state.a];renderSide('a');renderSide('b');update()}));
 root.replaceChildren(header,cards,actions,toolbar,content);
 const sorts=(ids,name)=>[...new Set(ids)].sort((a,b)=>name(a).localeCompare(name(b),'es')||a-b);
 function normalizeSide(side){
   const s=state[side];
   if(!byId.has(s.player))s.player=first.id;
   const p=byId.get(s.player),yrs=[...new Set([...p.years,...p.rows.map(r=>r.season)])].sort((a,b)=>b-a);
   if(s.year!=='all'&&!yrs.includes(Number(s.year)))s.year=String(yrs[0]??'all');
   const scoped=filterComparisonRows(p.rows,{year:s.year}),teams=sorts(scoped.map(r=>r.team),teamName);
   if(s.team!=='all'&&!teams.includes(Number(s.team)))s.team=teams.includes(UC)?String(UC):'all';
   const competitions=sorts(filterComparisonRows(scoped,{team:s.team}).map(r=>r.competition),competitionName);
   if(s.competition!=='all'&&!competitions.includes(Number(s.competition)))s.competition=competitions.includes(LEAGUE)?String(LEAGUE):'all';
   return {p,yrs,teams,competitions,r:selectedComparison(p,scope(s))};
 }
 function renderSide(side,focusField=null){
   const s=state[side],{p,yrs,teams,competitions,r}=normalizeSide(side),name=labelOf(side),host=hosts[side],controls=el('div','dc-player-compare-fields');
   const search=el('input','dc-search-input');search.type='search';search.autocomplete='off';search.placeholder='Nombre o apellido';search.value=s.query;
   const playerChoice=el('select'),help=el('small','muted dc-player-compare-hits');
   field(controls,'Buscar jugador',search,'Buscar jugador '+name);field(controls,'Seleccionar jugador',playerChoice,'Seleccionar jugador '+name);controls.append(help);
   function updateChoices(){
     const hits=find(s.query),subset=hits.slice(0,50),contains=subset.some(v=>v.id===p.id),rows=subset.map(v=>[v.id,v.name+' · #'+v.id]);
     if(!contains)rows.unshift([p.id,p.name+' · #'+p.id+' (seleccionado)']);
     optionList(playerChoice,rows,p.id);
     help.textContent=(s.query.trim()?hits.length+' coincidencias':'Escribe un nombre para filtrar los jugadores')+(hits.length>50?' · hasta 50 en la lista':'');
   }
   search.addEventListener('input',()=>{s.query=search.value;updateChoices()});
   playerChoice.addEventListener('change',()=>{const v=Number(playerChoice.value);if(byId.has(v)){s.player=v;s.query='';renderSide(side,'player');update()}});
   updateChoices();
   const filters=el('div','dc-player-compare-filters');
   const change=(k,v)=>{s[k]=v;renderSide(side,k);update()};
   const fields={player:playerChoice,year:selector(filters,'Temporada',[['all','Todas'],...yrs.map(v=>[v,v])],s.year,v=>change('year',v),'Temporada jugador '+name),
     team:selector(filters,'Equipo',[['all','Todos'],...teams.map(v=>[v,teamName(v)])],s.team,v=>change('team',v),'Equipo jugador '+name),
     competition:selector(filters,'Competición',[['all','Todas'],...competitions.map(v=>[v,competitionName(v)])],s.competition,v=>change('competition',v),'Competición jugador '+name)};
   const identity=el('div','dc-player-compare-identity'),meta=el('div','dc-player-compare-meta');
   identity.append(playerLabel(p.id,p.name,s.year==='all'?p.years[0]:Number(s.year)));
   meta.append(el('span','muted',r.roles.length?r.roles.map(role=>positionName[role]).join(' · ')+' · posición del registro':'Posición histórica no disponible'));
   if(s.team!=='all')meta.append(teamBadge(Number(s.team)));
   identity.append(meta);
   const kpis=el('div','dc-player-compare-kpis');
   for(const k of ['played','minutes','goals','assists']){
     const metric=r.metrics[k],card=el('div','dc-history-metric');card.append(el('strong','',metricText(metric,'total')),el('span','',comparisonMetrics[k].label));
     if(!metric.complete&&metric.total)card.append(el('small','muted',metric.known+'/'+metric.total+' bloques'));
     kpis.append(card);
   }
   const message=el('p','muted dc-player-compare-coverage',r.rows.length?r.valid.length+'/'+r.rows.length+' bloques estadísticos compatibles con el filtro':'Sin registros para este filtro.');
   host.replaceChildren(el('h4','','Jugador '+name),controls,filters,identity,kpis,message);
   if(r.lowSample)host.append(el('p','dc-history-warning','Muestra baja: menos de 900 minutos registrados.'));
   if(r.excluded.length)host.append(el('p','dc-history-warning',r.excluded.length+' bloque(s) faltantes o excluidos. Las tasas incompletas no se calculan.'));
   fields[focusField]?.focus?.();
   return r;
 }
 renderSide('a');renderSide('b');
 const groups=[['auto','Según posición'],...Object.entries(comparisonGroups).map(([k,v])=>[k,v.label])];
 selector(toolbar,'Grupo de indicadores',groups,state.group,v=>{state.group=v;update()});
 const modeWrap=el('div','dc-history-subtabs dc-player-compare-modes');modeWrap.setAttribute('role','group');modeWrap.setAttribute('aria-label','Unidad de comparación');
 const modeButtons=new Map();
 for(const [key,title] of [['total','Totales'],['rate','Por 90 minutos']]){
   const b=button(title,()=>{state.mode=key;update()});modeButtons.set(key,b);modeWrap.append(b);
 }
 toolbar.append(modeWrap);
 const totals=el('section','dc-player-compare-panel'),trend=el('section','dc-player-compare-panel'),coverage=el('section','dc-player-compare-panel');
 content.append(totals,trend,coverage);
 function metricCell(m,mode){
   const cell=el('div','dc-player-compare-cell');cell.append(el('strong','',metricText(m,mode)));
   if(!m.notApplicable&&m.total&&(!m.complete||mode==='rate'&&m.per90==null))cell.append(el('small','muted',m.known+'/'+m.total+' bloques con dato'));
   return cell;
 }
 function chart(sideA,sideB,scopeA,scopeB,sameSeries,selectedMetric,mode){
   const a=comparisonEvolution(sideA,scopeA,years),b=comparisonEvolution(sideB,scopeB,years);
   const metricValue=r=>mode==='rate'?r.metrics[selectedMetric].per90:r.metrics[selectedMetric].value;
   const max=Math.max(1,...a.map(r=>metricValue(r)??0),...(!sameSeries?b.map(r=>metricValue(r)??0):[]));
   const legend=el('div','dc-player-compare-legend');
   legend.append(el('span','dc-player-compare-legend-a','A · '+sideA.name));
   if(!sameSeries)legend.append(el('span','dc-player-compare-legend-b','B · '+sideB.name));
   else legend.append(el('span','muted','Serie única: mismo jugador, equipo y competición.'));
   const body=el('div','dc-player-compare-chart');body.setAttribute('aria-label','Evolución histórica de '+comparisonMetrics[selectedMetric].label+(mode==='rate'?' por 90 minutos':''));
   for(let i=0;i<years.length;i++){
     const y=years[i],line=el('div','dc-player-compare-chart-row'),selected=[];
     if(Number(scopeA.year)===y)selected.push('A');if(Number(scopeB.year)===y)selected.push('B');
     const year=el('div','dc-player-compare-chart-year');year.append(el('strong','',y));if(selected.length)year.append(el('small','muted',selected.join(' / ')));
     const bars=el('div','dc-player-compare-chart-bars');
     for(const [key,row] of sameSeries?[['a',a[i]]]:[['a',a[i]],['b',b[i]]]){
       const m=row.metrics[selectedMetric],value=metricValue(row),bar=el('div','dc-player-compare-chart-bar'),track=el('div','dc-player-compare-track');
       if(value!=null){const fill=el('span','dc-player-compare-fill '+key+(mode==='total'&&!m.complete?' partial':''));fill.style.width=value/max*100+'%';track.append(fill)}
       if(value==null)track.className+=' missing';
       bar.setAttribute('aria-label',(key==='a'?'A':'B')+' '+y+': '+metricText(m,mode));bar.append(track,el('span','dc-player-compare-value',metricText(m,mode)));bars.append(bar);
     }
     line.append(year,bars);body.append(line);
   }
   return [legend,body,el('p','muted','Evolución de las temporadas del archivo con los filtros de equipo y competición de cada jugador; las marcas A/B indican la temporada elegida. Las barras tramadas representan totales parciales.')];
 }
 function coverageDetails(results){
   coverage.replaceChildren(el('h4','','Cobertura y criterios de comparación'),el('p','muted','Solo cifras aditivas de temporada por ID exacto; no se combinan con eventos, nóminas ni los registros por partido de Récords. ≥ = suma parcial conocida; — = dato no disponible. Las diferencias se omiten cuando falta cobertura. Por 90 min = total × 90 / minutos de los mismos bloques completos, mínimo 90 min; los valores con menos de 900 min se consideran muestra baja.'));
   coverage.append(el('p','muted','No se promedian calificaciones ni porcentajes de pase del proveedor. Las estadísticas de portería solo se aplican a registros de arqueros; una posición de referencia puede variar por temporada.'));
   for(const [side,r] of results){
     const details=el('details','api-reference-group'),reviewed=r.rows.filter(v=>v.review||v.issues.length);
     details.append(el('summary','', 'Jugador '+labelOf(side)+' · '+r.valid.length+' bloques compatibles, '+reviewed.length+' con observaciones'));
     if(!reviewed.length)details.append(el('p','muted',r.rows.length?'No se detectaron conflictos en los bloques del filtro. Esto no certifica las cifras ni garantiza la totalidad de la carrera.':'Sin bloques del archivo para el filtro.'));
     else details.append(table(['Temporada','Equipo','Competición','Observación'],reviewed.map(v=>({values:[v.season,teamName(v.team),competitionName(v.competition),[v.review,...v.issues].filter(Boolean).join(' · ')]})), 'Control de cobertura jugador '+labelOf(side)));
     coverage.append(details);
   }
 }
 function update(){
   const pA=byId.get(state.a.player),pB=byId.get(state.b.player),sA=scope(state.a),sB=scope(state.b);
   const a=selectedComparison(pA,sA),b=selectedComparison(pB,sB),mode=state.mode==='rate'?'rate':'total';
   for(const [k,btn] of modeButtons)btn.setAttribute('aria-pressed',String(k===mode));
   const automatic=a.roles.length===1&&b.roles.length===1&&a.roles[0]===b.roles[0]?positionGroup[a.roles[0]]:'general';
   const chosen=state.group==='auto'?automatic??'general':state.group;
   const groupSpec=comparisonGroups[chosen]??comparisonGroups.general;
   const metricKeys=groupSpec.keys.filter(k=>mode==='total'||comparisonMetrics[k].rate);
   totals.replaceChildren(el('h4','',groupSpec.label+' · '+(mode==='rate'?'por 90 minutos':'totales')));
   const rows=metricKeys.map(k=>{
     const m=a.metrics[k],n=b.metrics[k],delta=compareMetricDelta(m,n,mode);
     const diff=delta==null?'—':(delta>0?'+':'')+fmt(delta,mode);
     return {values:[comparisonMetrics[k].label,metricCell(m,mode),metricCell(n,mode),diff]};
   });
   totals.append(table(['Indicador','Jugador A','Jugador B','Diferencia A − B'],rows,'Comparación directa de jugadores'));
   if(pA.id===pB.id&&sA.year===sB.year&&sA.team===sB.team&&sA.competition===sB.competition)totals.append(el('p','muted','Las dos selecciones son idénticas. Cambia una temporada, un equipo o una competición para contrastarlas.'));
   if(a.roles.length&&b.roles.length&&!a.roles.some(x=>b.roles.includes(x)))totals.append(el('p','muted','Los jugadores tienen roles registrados diferentes. Las cifras no equivalen a una evaluación relativa de calidad.'));
   if(mode==='rate')totals.append(el('p','muted','Las tasas se muestran únicamente con numerador y minutos disponibles en todos los bloques del filtro y al menos 90 minutos.'));
   // Keep the metric selector separate from the chart content, so changing
   // the graph does not rebuild the player controls.
   if(!metricKeys.includes(state.trend))state.trend=metricKeys[0];
   const line=el('div','dc-player-compare-trend-filter'),graph=el('div');
   trend.replaceChildren(el('h4','','Evolución por temporada'),line,graph);
   const same=pA.id===pB.id&&sA.team===sB.team&&sA.competition===sB.competition;
   const draw=()=>graph.replaceChildren(...chart(pA,pB,sA,sB,same,state.trend,mode));
   selector(line,'Indicador de evolución',metricKeys.map(k=>[k,comparisonMetrics[k].label]),state.trend,v=>{state.trend=v;draw()});
   draw();coverageDetails([['a',a],['b',b]]);
 }
 update();
}
