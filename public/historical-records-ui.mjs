import {UC,LEAGUE} from './historical-archive.mjs';
import {historicalRecords} from './historical-records.mjs';
import {winRate} from './historical-season-comparison.mjs';

const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
const pct=r=>r.played?new Intl.NumberFormat('es-CL',{minimumFractionDigits:1,maximumFractionDigits:1}).format(winRate(r))+'%':'—';
const day=m=>m?.date?new Intl.DateTimeFormat('es-CL',{dateStyle:'short',timeZone:'America/Santiago'}).format(new Date(m.date)):'—';
const metrics={g:'Goles registrados',a:'Asistencias registradas',pj:'Partidos con participación registrada'};
const tabs=[['team','Equipo'],['players','Jugadores'],['context','Entrenadores y estadios']];
const ranges={wins:'Victorias consecutivas',unbeaten:'Invicto',losses:'Derrotas consecutivas',clean:'Vallas invictas consecutivas',scoring:'Partidos consecutivos marcando'};
function panel(title){const n=el('section','dc-record-panel');n.append(el('h4','',title));return n}
function selector(parent,label,options,value,onChange){
 const field=el('label','dc-history-field'),input=el('select');input.setAttribute('aria-label',label);
 for(const [v,t] of options){const o=el('option','',t);o.value=String(v);input.append(o)}
 input.value=String(value);input.addEventListener('change',()=>onChange(input.value));field.append(el('span','',label),input);parent.append(field);return input;
}
function lineStats(r){return [r.played,r.wins,r.draws,r.losses,r.gf,r.ga,pct(r)]}
export function renderHistoricalRecords(root,{data,state,table,teamName,teamBadge,competitionName,playerName,playerLabel,matchDetailButton,openCoach}){
 const controls=el('div','dc-record-filters'),nav=el('div','dc-history-subtabs'),content=el('div','dc-record-content'),buttons=new Map();
 const scopes=[['league','Primera División · fase regular'],['all','Todas las competiciones registradas'],...Array.from(new Set(data.records.map(m=>m.competition))).filter(id=>id!==LEAGUE).sort((a,b)=>competitionName(a).localeCompare(competitionName(b),'es')).map(id=>[id,competitionName(id)])];
 if(!scopes.some(([v])=>String(v)===String(state.competition)))state.competition='league';
 if(state.year!=='all'&&!data.years.includes(Number(state.year)))state.year='all';
 selector(controls,'Período de récords',[['all','Todas las temporadas'],...data.years.map(y=>[y,y])],state.year,v=>{state.year=v;update()});
 selector(controls,'Competición de récords',scopes,state.competition,v=>{state.competition=v;update()});
 nav.setAttribute('role','group');nav.setAttribute('aria-label','Tipo de récords');
 for(const [k,label] of tabs){const b=el('button','api-detail-link',label);b.type='button';b.addEventListener('click',()=>{state.view=k;update()});buttons.set(k,b);nav.append(b)}
 root.replaceChildren(el('h3','','Universidad Católica · récords del archivo'),el('p','muted','Registros de referencia de las temporadas 2018–2026, no récords de toda la historia del club.'),controls,nav,content);
 const statsHeader=['PJ','V','E','D','GF','GC','V %'];
 function balanceTable(title,first,rows,label){
   const p=panel(title);if(!rows.length)p.append(el('p','muted','Sin registros para estos filtros.'));
   else p.append(table([first,...statsHeader],rows.map(r=>({values:[label(r),...lineStats(r)]})),title));
   return p;
 }
 function resultPanel(title,rows){
   const p=panel(title);
   if(!rows.length){p.append(el('p','muted','Sin resultados para estos filtros.'));return p}
   const list=el('div','dc-record-matches');
   for(const m of rows.slice(0,5)){
     const other=m.home===UC?m.away:m.home,home=m.home===UC,goals=m.goals,row=el('article','dc-record-match');
     const info=el('div','dc-record-match-info');info.append(teamBadge(other),el('span','muted',day(m)+' · '+(home?'Local':'Visita')+' · '+competitionName(m.competition)));
     const right=el('div','dc-record-match-result');right.append(el('strong','',home?goals.home+' – '+goals.away:goals.away+' – '+goals.home),matchDetailButton(m));row.append(info,right);list.append(row);
   }
   p.append(list,el('p','muted','Marcadores desde la perspectiva de UC, ordenados por diferencia de goles y fecha.'));return p;
 }
 function teamView(r){
   const b=r.balance,grid=el('div','dc-history-metrics');
   for(const [label,value,tone] of [['Partidos',b.played],['Victorias',b.wins,'win'],['Empates',b.draws,'draw'],['Derrotas',b.losses,'loss'],['GF',b.gf],['GC',b.ga]]){
     const c=el('div','dc-history-metric'+(tone?' '+tone:''));c.append(el('strong','',value),el('span','',label));grid.append(c);
   }
   content.append(grid,el('p','muted',pct(b)+' de victorias · '+r.rows.length+' encuentros listados · '+(r.rows.length-b.played)+' sin marcador final válido.'));
   const streak=panel('Mejores y peores rachas'),tiles=el('div','dc-record-streaks');
   for(const [key,label] of Object.entries(ranges)){const v=r.streaks[key],tile=el('article','dc-record-streak');tile.append(el('span','',label),el('strong','',v?.count??'—'));if(v)tile.append(el('small','muted',day(v.first)+' – '+day(v.last)+' · '+v.year));tiles.append(tile)}
   streak.append(tiles,el('p','muted','Dentro de una misma edición y competición seleccionada (o todas las registradas). Un encuentro sin marcador interrumpe la secuencia; los cancelados no cuentan.'));content.append(streak);
   const matches=el('div','dc-record-pair');matches.append(resultPanel('Mayores victorias',r.greatest),resultPanel('Mayores derrotas',r.worst));content.append(matches);
   const rivals=panel('Rivales por porcentaje de victorias'),filters=el('div','dc-record-filters');selector(filters,'Mínimo de enfrentamientos',[[1,'1 partido'],[3,'3 partidos'],[5,'5 partidos'],[10,'10 partidos']],state.minRival,v=>{state.minRival=Number(v);update()});
   const pair=el('div','dc-record-pair');
   for(const [title,list] of [['Más favorable',r.favourable],['Menos favorable',r.difficult]]){
     const group=el('div','dc-record-rival');group.append(el('h5','',title));
     if(list.length)group.append(table(['Rival','PJ','V','E','D','V %'],list.slice(0,5).map(v=>({values:[teamBadge(v.key),v.played,v.wins,v.draws,v.losses,pct(v)]})),title));
     else group.append(el('p','muted','Ningún rival alcanza el mínimo seleccionado.'));
     pair.append(group);
   }
   rivals.append(filters,pair);
   if(r.rivals.length){const all=el('details','api-reference-group');all.append(el('summary','','Ver balance de todos los rivales ('+r.rivals.length+')'),table(['Rival',...statsHeader],r.rivals.map(v=>({values:[teamBadge(v.key),...lineStats(v)]})), 'Todos los rivales'));rivals.append(all)}
   content.append(rivals,balanceTable('Balance por competición','Competición',r.competitions,v=>competitionName(v.key)));
 }
 function playersView(r){
   const p=panel('Ranking acumulado en UC'),filters=el('div','dc-record-filters');selector(filters,'Ranking de jugadores',Object.entries(metrics),state.metric,v=>{state.metric=v;update()});
   const ordered=r.ranked(state.metric),headers=['#','Jugador','PJ reg.','G reg.','A reg.'];
   const rankRows=ordered.map((v,i)=>({values:[i&&v[state.metric]===ordered[i-1][state.metric]?ordered.findIndex(x=>x[state.metric]===v[state.metric])+1:i+1,playerLabel(v.id,playerName(v.id),v.years[0]),v.pj,v.g,v.a]}));
   p.append(filters,el('p','muted','Ordenado por '+metrics[state.metric].toLowerCase()+'. Solo participaciones y eventos identificados en fichas de partidos; 0 significa ningún registro detectado, no ausencia confirmada. No se suman estadísticas de temporada.'));
   if(rankRows.length){p.append(table(headers,rankRows.slice(0,10),metrics[state.metric]));
     if(rankRows.length>10){const more=el('details','api-reference-group');more.append(el('summary','','Ver resto del ranking ('+(rankRows.length-10)+')'),table(headers,rankRows.slice(10),metrics[state.metric]+' · resto'));p.append(more)}
   }else p.append(el('p','muted','Sin registros positivos de esta métrica.'));
   const m=r.metrics,credited=r.players.reduce((n,v)=>n+v.g,0),assists=r.players.reduce((n,v)=>n+v.a,0);
   p.append(el('p','muted','Cobertura: '+m.appearances+'/'+r.balance.played+' onces con 11 IDs válidos; '+m.goals+'/'+r.balance.played+' cronologías conciliadas con el marcador. '+credited+' goles de UC atribuidos por ID, '+m.ownGoalsFor+' autogoles rivales a favor y '+m.unattributed+' goles de UC sin atribución. '+assists+' asistencias identificadas; las asistencias faltantes no se estiman.'));
   content.append(p);
   if(r.players.length>=2){
     const compare=panel('Comparar dos jugadores'),choices=r.players.slice().sort((a,b)=>playerName(a.id).localeCompare(playerName(b.id),'es')||a.id-b.id);
     const opts=choices.map(v=>[v.id,playerName(v.id)+' ('+v.years.join(', ')+')']);
     if(!choices.some(v=>v.id===state.a))state.a=r.ranked('pj')[0]?.id;
     if(!choices.some(v=>v.id===state.b))state.b=r.ranked('pj').find(v=>v.id!==state.a)?.id??choices[0].id;
     const inputs=el('div','dc-record-filters'),target=el('div');
     function compareRows(){
       const a=choices.find(v=>v.id===state.a),b=choices.find(v=>v.id===state.b);
       if(a===b){target.replaceChildren(el('p','muted','Selecciona dos jugadores distintos.'));return}
       target.replaceChildren(table(['Jugador','PJ reg.','G reg.','A reg.','Temporadas con registro'],[a,b].map(v=>({values:[playerLabel(v.id,playerName(v.id),v.years[0]),v.pj,v.g,v.a,v.years.join(', ')]})), 'Comparación de jugadores'));
     }
     selector(inputs,'Jugador A',opts,state.a,v=>{state.a=Number(v);compareRows()});selector(inputs,'Jugador B',opts,state.b,v=>{state.b=Number(v);compareRows()});
     compare.append(inputs,target);compareRows();content.append(compare);
   }
 }
 function contextView(r){
   const m=r.metrics;
   const coaches=balanceTable('Entrenadores informados','Entrenador',r.coaches,v=>{
     if(typeof openCoach!=='function')return v.name+' · ID '+v.key;
     const link=el('button','api-detail-link',v.name+' · ID '+v.key);link.type='button';link.addEventListener('click',()=>openCoach(Number(v.key),link,UC,state.year,state.competition));return link;
   });
   coaches.append(el('p','muted',m.coach+'/'+r.balance.played+' partidos con DT identificado. Se agrupan solo por ID del proveedor; nombres repetidos pueden representar la misma persona. No se certifican períodos en el cargo.'));
   content.append(coaches);
   const venues=balanceTable('Rendimiento por estadio','Estadio',r.venues,v=>v.name+(v.city?' · '+v.city:''));
   venues.append(el('p','muted',m.venue+'/'+r.balance.played+' partidos con estadio identificable. Se agrupa por ID; registros sin ID se vinculan solo por nombre y ciudad compatibles. Incluye local, visita y sedes neutrales.'));
   content.append(venues);
 }
 function update(){
   for(const [k,b] of buttons)b.setAttribute('aria-pressed',String(k===state.view));
   const r=historicalRecords(data,state);content.replaceChildren();
   if(data.conflicts.length)content.append(el('p','dc-history-warning',data.conflicts.length+' partidos contradictorios excluidos del archivo; rachas no calculadas.'));
   if(!r.balance.played)content.append(el('p','muted','No hay partidos con marcador final válido para estos filtros.'));
   if(state.view==='players')playersView(r);else if(state.view==='context')contextView(r);else teamView(r);
   const coverage=el('details','api-reference-group');coverage.append(el('summary','','Cobertura y criterios de los récords'),el('p','muted','Solo partidos disputados FT, AET y PEN con marcador válido. Las tandas no alteran el balance V/E/D ni el ranking de goles. No se cuentan autogoles como goles de un jugador de UC. Las asistencias requieren ID válido y un gol normal conciliado; las apariciones se reconstruyen del XI, sustituciones, minutos positivos y eventos con identidad coincidente. El registro es parcial y puede diferir del perfil histórico por usar otra metodología. No se infieren partidos ni identidades faltantes.'));
   for(const {year,competitions} of data.exclusions)if((state.year==='all'||Number(state.year)===year)&&competitions.length)coverage.append(el('p','muted',year+' · competiciones excluidas del archivo: '+competitions.map(c=>c.name||competitionName(c.id)).join(', ')));
   content.append(coverage);
 }
 update();
}
