import {LEAGUE} from './historical-archive.mjs';
import {compareHistoricalSeasons,historicalHonours,winRate} from './historical-season-comparison.mjs';

const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
const number=(v,d=0)=>v==null?'—':new Intl.NumberFormat('es-CL',{minimumFractionDigits:d,maximumFractionDigits:d}).format(v);
const pct=v=>v==null?'—':number(v,1)+'%';
const metrics={winRate:['Victorias (%)',pct],gfRate:['Goles a favor por partido',v=>number(v,2)],gaRate:['Goles en contra por partido',v=>number(v,2)],played:['Partidos con marcador final',number],gf:['Goles a favor',number],ga:['Goles en contra',number]};
const tableStates={reconciled:'Conciliada',review:'En revisión','partial-snapshot':'Parcial',unavailable:'Sin tabla',missing:'No disponible'};
const value=(r,k)=>r?.available&&r.played?r[k]??null:null;

export function renderHistoricalSeasonComparison(root,{seasons,years,competitionName,table,onRetry,state}){
 const ordered=[...years].sort((a,b)=>b-a);
 const model=compareHistoricalSeasons(seasons,ordered,state.scope);
 const header=el('div','dc-compare-controls'),content=el('div','dc-compare-content');
 function selector(label,options,initial,change){
   const field=el('label','dc-history-field'),input=el('select');input.setAttribute('aria-label',label);
   for(const [v,t] of options){const o=el('option','',t);o.value=String(v);input.append(o)}
   input.value=String(initial);input.addEventListener('change',()=>change(input.value));
   field.append(el('span','',label),input);header.append(field);return input;
 }
 const scopes=[['league','Primera División · fase regular'],['all','Todas las competiciones registradas'],...model.competitions.filter(id=>id!==LEAGUE).sort((a,b)=>competitionName(a).localeCompare(competitionName(b),'es')).map(id=>[id,competitionName(id)])];
 if(!scopes.some(([id])=>String(id)===state.scope))state.scope='league';
 const metricOptions=Object.entries(metrics).map(([k,[label]])=>[k,label]);
 selector('Competición comparada',scopes,state.scope,v=>{state.scope=v;update()});
 selector('Gráfico de evolución',metricOptions,state.metric,v=>{state.metric=v;update()});
 const opts=ordered.map(y=>[y,y]);
 selector('Temporada A',opts,state.a,v=>{state.a=Number(v);update()});
 selector('Temporada B',opts,state.b,v=>{state.b=Number(v);update()});
 const title=el('h3','','Universidad Católica · evolución histórica');
 root.replaceChildren(title,el('p','muted','Comparación de resultados registrados por temporada; no es un historial oficial ni necesariamente completo.'),header,content);
 function update(){
   const {rows}=compareHistoricalSeasons(seasons,ordered,state.scope),[label,fmt]=metrics[state.metric]??metrics.winRate;
   const a=rows.find(r=>r.year===state.a),b=rows.find(r=>r.year===state.b);
   const missing=rows.filter(r=>!r.available);
   content.replaceChildren();
   if(missing.length){const retry=el('button','api-detail-link','Reintentar');retry.type='button';retry.addEventListener('click',onRetry);content.append(el('p','dc-history-warning','Temporadas no disponibles: '+missing.map(r=>r.year).join(', ')),retry)}
   const incompatible=rows.filter(r=>r.conflictCount);
   if(incompatible.length)content.append(el('p','dc-history-warning','Partidos contradictorios excluidos: '+incompatible.map(r=>r.year+' ('+r.conflictCount+')').join(', ')));
   if(state.scope==='all'&&rows.some(r=>r.otherLeague))content.append(el('p','muted','Este filtro incluye encuentros de liga fuera de la fase regular; para comparar el campeonato regular, selecciona Primera División.'));
   const chart=el('section','dc-compare-panel'),bars=el('div','dc-compare-chart');
   chart.append(el('h4','',label));
   const max=state.metric==='winRate'?100:Math.max(1,...rows.map(r=>value(r,state.metric)??0));
   for(const r of rows){const v=value(r,state.metric),row=el('div','dc-compare-chart-row'),track=el('div','dc-compare-track'),fill=el('span','dc-compare-fill');
     row.setAttribute('aria-label',r.year+': '+fmt(v));if(v!=null){fill.style.width=(v/max*100)+'%';track.append(fill)}else track.className+=' is-missing';
     row.append(el('strong','',r.year),track,el('span','dc-compare-chart-value',fmt(v)));bars.append(row)}
   chart.append(bars);content.append(chart);
   const pair=el('section','dc-compare-panel');pair.append(el('h4','','Comparación directa'));
   const pairMetrics=[['Partidos','played',number],['Victorias','wins',number],['Empates','draws',number],['Derrotas','losses',number],['Victorias (%)','winRate',pct],['Goles a favor','gf',number],['Goles en contra','ga',number],['GF por partido','gfRate',v=>number(v,2)],['GC por partido','gaRate',v=>number(v,2)]];
   pair.append(table(['Indicador',state.a,state.b,'Diferencia A − B'],pairMetrics.map(([name,k,format])=>{
     const av=value(a,k),bv=value(b,k),diff=av==null||bv==null?null:av-bv;
     const d=diff==null?'—':(diff>0?'+':'')+number(diff,k==='winRate'?1:k.endsWith('Rate')?2:0)+(k==='winRate'?' pp':'');
     return {values:[name,format(av),format(bv),d]};
   }),'Comparación directa de temporadas'));content.append(pair);
   const data=el('section','dc-compare-panel');data.append(el('h4','','Balance por temporada'),table(['Año','PJ','V','E','D','GF','GC','DG','V %','GF/PJ','GC/PJ'],rows.map(r=>({highlight:r.year===state.a||r.year===state.b,values:[r.year,...['played','wins','draws','losses','gf','ga'].map(k=>value(r,k)),r.played?r.gf-r.ga:null,pct(value(r,'winRate')),number(value(r,'gfRate'),2),number(value(r,'gaRate'),2)]})),'Balance por temporada'));
   content.append(data);
   const locality=el('section','dc-compare-panel');locality.append(el('h4','','Localía y rachas'),table(['Año','Local PJ','Local V %','Visita PJ','Visita V %','Máx. victorias','Máx. invicto','Máx. derrotas'],rows.map(r=>({values:[r.year,r.played?r.home.played:null,pct(r.home?winRate(r.home):null),r.played?r.away.played:null,pct(r.away?winRate(r.away):null),r.streaks?.wins??null,r.streaks?.unbeaten??null,r.streaks?.losses??null]})),'Localía y rachas'),el('p','muted','Localía según fixture, incluso en sede neutral. Rachas de resultados registrados, por fecha de juego; un marcador pendiente interrumpe la secuencia y los cancelados no cuentan. Sin datos suficientes: —. Los penales no cambian el balance V/E/D.'));content.append(locality);
   const standings=el('section','dc-compare-panel');standings.append(el('h4','','Clasificación de Primera División'),table(['Año','Posición','Puntos','Estado de tabla'],rows.map(r=>({values:[r.year,r.table.rank==null?null:r.table.rank+'°',r.table.points??null,tableStates[r.table.state]]})),'Clasificación de referencia por temporada'),el('p','muted','Posición y puntos solo para tablas conciliadas con los resultados de la fase regular; son cifras de referencia del proveedor, no oficiales. Tablas parciales o en revisión no se usan para comparar posiciones.'));content.append(standings);
   const honours=el('section','dc-compare-panel');honours.append(el('h4','','Títulos confirmados por Cruzados'));
   const trophies=historicalHonours.filter(t=>ordered.includes(t.year));
   const tiles=el('div','dc-compare-honours');
   for(const y of ordered){const titles=trophies.filter(t=>t.year===y);if(!titles.length)continue;const card=el('article','dc-compare-honour');card.append(el('strong','',y));for(const t of titles)card.append(el('span','',t.title));tiles.append(card)}
   if(trophies.length){const link=el('a','api-detail-link','Informe de Gestión 2022 · Cruzados (pág. 52)');link.href=trophies[0].source;link.target='_blank';link.rel='noopener noreferrer';honours.append(tiles,link)}
   else honours.append(el('p','muted','Sin títulos documentados en los años del archivo.'));
   honours.append(el('p','muted','Palmarés de todas las competiciones contrastado para 2018–2022; la ausencia de un título en esta lista no acredita que el club no lo haya ganado. Se usa la edición de la competición, no el año de disputa.'));content.append(honours);
   const coverage=el('details','api-reference-group');coverage.append(el('summary','','Cobertura y criterios del archivo'),table(['Año','Registrados','Marcador final','Sin marcador final','Competiciones del filtro','Excluidos por conflicto'],rows.map(r=>({values:[r.year,r.available?r.listed:null,r.available?r.played:null,r.available?r.unscored:null,r.available?r.competitions.map(competitionName).join(' · ')||'—':null,r.available?r.conflictCount:null]})),'Cobertura de resultados'));
   const other=rows.filter(r=>r.otherLeague);
   if(other.length)coverage.append(el('p','muted','Encuentros de liga fuera de la fase regular (solo incluidos en todas las competiciones): '+other.map(r=>r.year+' ('+r.otherLeague+')').join(', ')+'. No integran el balance de liga regular.'));
   coverage.append(el('p','muted','Solo FT/AET/PEN disputados con goles válidos. Los porcentajes y promedios se calculan sobre los partidos con marcador final. La cobertura varía por temporada; las competiciones sin datos no se presumen inexistentes.'));
   for(const r of rows)if(r.excludedCompetitions?.length)coverage.append(el('p','muted',r.year+' · competiciones excluidas en el archivo: '+r.excludedCompetitions.map(c=>c.name||competitionName(c.id)).join(', ')));
   content.append(coverage);
 }
 update();
}
