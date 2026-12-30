import {historicalCrosscheckData} from './historical-crosscheck-data.mjs';
import {createInitialPositionMap} from './lineup-positions-ui.mjs';
import {deriveRegulatoryMinutes} from './continental-evidence.mjs';
import {playerPhotos,photoLicenseUrl,photoCreditLabel} from './players-data.mjs';
import {buildRankings,rankingMinMinutes} from './player-rankings.mjs';
import {createPlayerTimeline} from './performance-ui.mjs';
import {historicalGroups,historicalRosterFor,historicalPlayerFor,seasonPlayers,compareStatRows} from './historical-roster.mjs';
import {official} from './engine.mjs';
import {calendarData} from './calendar-data.mjs';
import {competitions} from './competition.mjs';
import {fixtureDateLabel} from './calendar.mjs';
import {combinedPlayerStatsData,competitionsForSeason,seasonsFor,buildPlayerScope,playerStatsFor,metricText,rateText,rateMetricText,metricLabels,baseMetrics,keeperMetrics} from './player-stats.mjs';

const el=(tag,cls='',str='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=str;return n};
export function addOption(select,value,label){const option=el('option','',label);option.value=String(value);select.append(option)}
export function competitionOptions(select,year,{includeAll=true,data=combinedPlayerStatsData,calendar=calendarData}={}){
 const prior=select.value,options=competitionsForSeason(year,data,calendar);
 select.replaceChildren();
 if(includeAll)addOption(select,'all','Todas las competiciones');
 for(const [id,label] of options)addOption(select,id,label);
 select.value=(includeAll&&prior==='all')||options.some(([id])=>id===prior)?prior:includeAll?'all':options[0]?.[0]||'';
}
const coverageText=scope=>scope.preseason?'Temporada aún no iniciada. Los ceros no son estadísticas históricas.':
 scope.expected?scope.records.size+' de '+scope.expected+' partidos conocidos con datos individuales'+(String(scope.year)!==String(calendarData.season)?' · '+[...scope.records.values()].filter(r=>r.appearanceCoverage==='complete').length+' con alineaciones completas':'')+(scope.missing?' · '+scope.missing+' sin resultado verificado':'')+'.':'Sin partidos con datos individuales verificados.';
const legend='— Sin dato · * Total parcial · † Fuente estadística de referencia (no oficial). La cobertura se refiere a los partidos conocidos, no al calendario completo.';
const metricTitle=item=>item.status==='preseason'?'Temporada aún no iniciada':item.referenceTotals?.length?'Incluye dato de referencia no oficial'+(item.status==='partial'?' · resto parcial':''):item.officialTotals?.length?'Incluye total oficial de competición'+(item.status==='partial'?' · resto parcial':''):item.known+' de '+item.expected+' partidos conocidos con dato';
const abbreviations={matches:'PJ',starts:'Tit.',minutes:'Min.',goals:'G',assists:'A',yellow:'TA',red:'TR',cleanSheets:'VI',saves:'At.',goalsConceded:'GC'};
function cell(row,tag,text,title){const c=el(tag,'',text);if(title)c.title=title;row.append(c);return c}
function referenceDetails(refs){
 const info=el('details','stats-sources');info.append(el('summary','','† Datos estadísticos de referencia · metodología y fuentes'));
 info.append(el('p','muted','Se completa el total de competición cuando coincide con la evidencia disponible. No se asignan valores por partido ni se reemplazan datos oficiales completos.'));
 for(const url of new Set(refs.map(r=>r.source))){const a=el('a','',historicalCrosscheckData.sources[url]+' ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';info.append(a)}
 if(refs.some(r=>r.competitionId==='liga-primera'))for(const [url,label] of Object.entries(historicalCrosscheckData.relatedSources||{})){const a=el('a','',label+' ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';info.append(a)}
 for(const note of historicalCrosscheckData.notes)info.append(el('p','muted',note));return info;
}
function rankingRow(row,ranking,onPlayer){
 const item=el('li','ranking-row'),name=el('button','ranking-player'),photo=playerPhotos[row.player.id],img=el('img','ranking-avatar');
 img.src=photo?.photo||'players/default.svg';img.alt='';img.loading='lazy';img.decoding='async';
 img.onerror=()=>{img.onerror=null;img.src='players/default.svg'};
 if(photo)img.title='Foto: '+photoCreditLabel(photo)+' · '+photo.photoLicense+' (créditos en ficha)';
 name.type='button';name.onclick=()=>onPlayer(row.player);name.append(img,el('span','',row.player.name));
 const place=el('span','ranking-place'+(row.rank<=3?' podium-'+row.rank:''),row.rank);
 const value=el('strong','ranking-value',(row.partial?'≥ ':ranking.calculated?'≈ ':'')+(ranking.metric?rateText(row.value):String(row.value)));
 const hints=[];if(row.partial)hints.push('Acumulado parcial: al menos '+row.value+'.');if(row.reference)hints.push('Incluye dato de referencia no oficial; detalle en la tabla inferior.');if(hints.length)value.title=hints.join(' ');
 item.append(place,name,value);return item;
}
function renderRankings(root,chosen,scope,onPlayer){
 const section=el('section','player-rankings');section.append(el('h3','','Rankings de rendimiento'));
 if(scope.preseason||!scope.expected||!scope.available){section.append(el('p','muted','Sin rankings hasta contar con partidos y datos verificados.'));root.append(section);return}
 section.append(el('p','muted','Acumulados según los datos disponibles. Las tasas requieren 450 minutos documentados, de referencia o calculados con cobertura completa.'));
 const regulation=deriveRegulatoryMinutes(scope),grid=el('div','ranking-grid'),photos=new Map();
 if(regulation){
  const note=el('details','stats-sources');note.append(el('summary','','≈ Minutos reglamentarios calculados · 8 de 8 partidos'));
  note.append(el('p','muted','Aproximación a partir del minuto publicado de entrada y salida, sin tiempo añadido. Se usa una misma convención para todos los jugadores de Libertadores 2026 y solo en estos rankings. No reemplaza el total oficial.'));
  for(const [i,url] of regulation.sources.entries()){const a=el('a','','Alineación oficial '+(i+1)+' ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';note.append(a)}section.append(note);
 }
 for(const ranking of buildRankings(chosen,scope)){
  const box=el('article','ranking-card');box.append(el('h4','',ranking.label));
  if(ranking.calculated)box.append(el('span','ranking-basis','≈ Reglamento · calculado'));
  const c=ranking.counts;
  if(!ranking.rows.length)box.append(el('p','ranking-empty muted',ranking.metric?'Sin valores positivos con cobertura completa.':'Sin acumulados positivos documentados.'));
  else{
   const list=el('ol','ranking-list');
   for(const row of ranking.rows){list.append(rankingRow(row,ranking,onPlayer));if(playerPhotos[row.player.id])photos.set(row.player.id,row.player.name)}
   box.append(list);
  }
  if(ranking.remainingRows.length){
   const more=el('details','ranking-partial');more.append(el('summary','','Ver '+ranking.remainingRows.length+' más'));
   const list=el('ol','ranking-list');for(const row of ranking.remainingRows){list.append(rankingRow(row,ranking,onPlayer));if(playerPhotos[row.player.id])photos.set(row.player.id,row.player.name)}more.append(list);box.append(more);
  }
  const coverage=el('div','ranking-coverage');
  coverage.append(el('span','ranking-coverage-main',c.complete+'/'+ranking.total+' completos'),el('span','',c.partial+' parciales · '+c.unknown+' sin dato'));
  if(ranking.metric)coverage.append(el('span','',c.belowMinimum+' bajo mínimo'));
  if(c.zero)coverage.append(el('span','',c.zero+' con cero'));
  box.append(coverage);
  if(ranking.provisional&&ranking.rows.length)box.append(el('p','ranking-provisional muted','Clasificación provisional · ≥ acumulado parcial; faltan datos.'));
  if(ranking.metric&&ranking.rows.length&&(c.partial||c.unknown))box.append(el('p','ranking-provisional muted','Solo jugadores con cobertura completa.'));
  grid.append(box);
 }
 section.append(grid);
 if(photos.size){
  const credits=el('details','stats-sources');credits.append(el('summary','','Créditos de fotografías'));
  for(const [id,name] of photos){const photo=playerPhotos[id],a=el('a','',name+' · '+photoCreditLabel(photo)+' · '+photo.photoLicense);a.href=photo.photoSource;a.target='_blank';a.rel='noopener noreferrer';credits.append(a);const url=photoLicenseUrl(photo.photoLicense);if(url){const license=el('a','','Licencia '+photo.photoLicense+' ↗');license.href=url;license.target='_blank';license.rel='noopener noreferrer';credits.append(license)}credits.append(el('p','muted',photo.photoChanges||''))}
  credits.append(el('p','muted','Fotografías redimensionadas y comprimidas. Licencia y fuente detalladas en la ficha individual.'));section.append(credits);
 }
 root.append(section);
}
export function renderComparison(root,players,scope,role,onPlayer,{order='name'}={}){
 root.replaceChildren();
 root.append(el('p','stats-coverage',coverageText(scope)));
 const archive=historicalRosterFor(scope.year);
 if(archive){
  const info=el('details','stats-sources roster-coverage');
  info.append(el('summary','','Plantel '+scope.year+' · '+archive.players.length+' futbolistas documentados · nómina '+(archive.coverage==='complete'?'completa':'parcial')));
  info.append(el('p','muted','Incluye inscripciones y futbolistas documentados en actas; la presencia en la nómina no garantiza participación. Dorsales según el registro indicado en cada ficha.'));
  for(const [i,url] of archive.sources.entries()){const a=el('a','','Fuente oficial '+(i+1)+' ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';info.append(a)}
  root.append(info);
 }
 const chosen=seasonPlayers(scope.year,players,role).map(player=>({player,stats:playerStatsFor(player,scope)})).sort((a,b)=>compareStatRows(a,b,order));
 if(!chosen.length){root.append(el('p','muted','Sin jugadores documentados en esta posición.'));return}
 renderRankings(root,chosen,scope,onPlayer);
 const refs=chosen.flatMap(r=>r.stats.referenceSources);
 if(order!=='name')root.append(el('p','muted','Orden por '+(metricLabels[order]||order)+' · Primero totales completos, después parciales y sin dato.'));
 const keys=role==='POR'?[...baseMetrics,...keeperMetrics]:baseMetrics;
 const scroll=el('div','standings-scroll'),table=el('table','standings-table player-stats-table'),thead=el('thead'),head=el('tr'),body=el('tbody');
 cell(head,'th','Jugador').setAttribute('scope','col');
 if(archive)cell(head,'th','Pos.','Grupo posicional de la nómina').setAttribute('scope','col');
 for(const key of keys)cell(head,'th',abbreviations[key],metricLabels[key]).setAttribute('scope','col');
 cell(head,'th','G/90','Goles por 90 minutos').setAttribute('scope','col');cell(head,'th','A/90','Asistencias por 90 minutos').setAttribute('scope','col');
 thead.append(head);
 for(const {player,stats} of chosen){
  const row=el('tr'),name=cell(row,'th','');name.setAttribute('scope','row');
  const button=el('button','stats-player',player.name);button.type='button';button.onclick=()=>onPlayer(player);name.append(button);
  if(archive){if(player.departureSource)name.append(el('small','historical-exit','Salida informada'));cell(row,'td',player.roles.map(r=>historicalGroups[r]||r).join(' / '))}
  for(const key of keys)cell(row,'td',metricText(stats.metrics[key]),metricTitle(stats.metrics[key]));
  cell(row,'td',rateMetricText(stats,'goals90'));cell(row,'td',rateMetricText(stats,'assists90'));body.append(row);
 }
 table.append(thead,body);scroll.append(table);root.append(scroll,el('p','muted stats-legend',legend+' G/90 y A/90 requieren minutos y métricas completos.'));
 if(refs.length)root.append(referenceDetails(refs));
}
export function createProfileStatistics(player,{data=combinedPlayerStatsData,calendar=calendarData,now=Date.now(),initialYear=calendar.season,initialCompetition='all',livePlayers=null,historical=false}={}){
 const root=el('section','player-profile-statistics'),heading=el('h3','detail-section-title'),filters=el('div','stats-filters'),year=el('select'),comp=el('select'),content=el('div');
 year.setAttribute('aria-label','Temporada de la ficha');comp.setAttribute('aria-label','Competición de la ficha');
 for(const y of seasonsFor(data))addOption(year,y,y);
 year.value=seasonsFor(data).includes(String(initialYear))?String(initialYear):String(calendar.season);competitionOptions(comp,year.value,{data,calendar});
 if(initialCompetition==='all'||competitionsForSeason(year.value,data,calendar).some(([id])=>id===initialCompetition))comp.value=initialCompetition;
 filters.append(year,comp);root.append(heading,filters,content);
 const member=y=>historicalRosterFor(y)?!!historicalPlayerFor(y,player.id):!livePlayers||livePlayers.some(p=>p.id===player.id&&official(p));
 const scopeStats=(y,c)=>{const scope=buildPlayerScope({year:y,competition:c,data,calendar,now,reference:true});return {scope,stats:scope.available&&member(y)?playerStatsFor(player,scope):null}};
 function comparison(){
  const details=el('details','stats-sources season-comparison');details.append(el('summary','','Comparar temporadas'));
  const scroll=el('div','standings-scroll'),table=el('table','standings-table season-comparison-table'),head=el('tr'),thead=el('thead'),body=el('tbody');
  cell(head,'th','Temporada');for(const key of ['matches','starts','minutes','goals','assists'])cell(head,'th',abbreviations[key],metricLabels[key]);thead.append(head);
  for(const y of seasonsFor(data)){
   const {scope,stats}=scopeStats(y,comp.value),row=el('tr');
   const status=!scope.available?' · No corresponde':!member(y)?' · Sin registro en plantel':scope.preseason?' · No iniciada':'';
   cell(row,'th',y+status);
   for(const key of ['matches','starts','minutes','goals','assists'])cell(row,'td',stats?metricText(stats.metrics[key]):'—',stats?metricTitle(stats.metrics[key]):'Sin dato');
   body.append(row);
  }
  table.append(thead,body);scroll.append(table);details.append(scroll,el('p','muted',legend+' Se usa la misma competición seleccionada; los parciales no son comparables directamente.'));return details;
 }
 const render=()=>{
  heading.textContent='Estadísticas UC · '+year.value;
  const scope=buildPlayerScope({year:year.value,competition:comp.value,data,calendar,now,reference:true}),grid=el('div','profile-stats');
  // Current follow-up profiles can retain preseason context; historical profiles never infer current membership.
  if((historical||historicalRosterFor(year.value))&&!member(year.value)){
   content.replaceChildren(el('p','muted','Sin registro acreditado de este jugador en el plantel '+year.value+'. No se asignan ceros.'));
   if(livePlayers&&seasonsFor(data).length>1)content.append(comparison());
   return;
  }
  const stats=playerStatsFor(player,scope);
  for(const item of Object.values(stats.metrics)){const box=el('div','profile-stat');box.title=metricTitle(item);box.append(el('strong','',metricText(item)),el('span','',metricLabels[item.key]));grid.append(box)}
  const rates=el('div','profile-rates');
  for(const [key,label] of [['goals90','Goles / 90 min'],['assists90','Asistencias / 90 min']]){
   const box=el('div','profile-stat profile-rate');box.className='profile-rate';box.append(el('strong','',rateMetricText(stats,key)),el('span','',label));rates.append(box);
  }
  content.replaceChildren(el('p','stats-coverage',coverageText(scope)),grid,rates,el('p','muted stats-legend',legend+' Las tasas requieren cobertura completa y minutos positivos.'));
  const regulation=deriveRegulatoryMinutes(scope);
  if(regulation&&regulation.totals.has(player.id)){
   const mins=regulation.totals.get(player.id),note=el('details','stats-sources');
   note.append(el('summary','','≈ '+mins+' minutos reglamentarios calculados'));
   note.append(el('p','muted','A partir de las alineaciones y minutos de cambios publicados, sin tiempo añadido. No es un total oficial de minutos.'));
   for(const [key,label] of [['goals','goles'],['assists','asistencias']])if(mins>=rankingMinMinutes&&stats.metrics[key].status==='complete')note.append(el('p','','≈ '+rateText(Math.round(stats.metrics[key].value*90/mins*100)/100)+(stats.metrics[key].referenceTotals?.length?'†':'')+' '+label+'/90 min reglamentarios'));
   for(const [i,url] of regulation.sources.entries()){const a=el('a','','Alineación oficial '+(i+1)+' ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';note.append(a)}
   content.append(note);
  }
  const positions=createInitialPositionMap(player,scope);if(positions)content.append(positions);
  if(member(year.value))content.append(createPlayerTimeline(player,scope));
  if(livePlayers&&seasonsFor(data).length>1)content.append(comparison());
  if(stats.referenceSources.length)content.append(referenceDetails(stats.referenceSources));
  if(stats.totalSources.length){
   const details=el('details','stats-sources');details.append(el('summary','','Totales oficiales publicados o reconciliados'));
   for(const total of stats.totalSources){
    const item=el('div','stats-source-item');item.append(el('strong','',competitions[total.competitionId]+' · '+metricLabels[total.metric]+': '+total.value));
    for(const url of total.sources||[total.source]){const a=el('a','','Fuente oficial ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';item.append(a)}details.append(item);
   }
   content.append(details);
  }
  if(stats.sources.length){
   const details=el('details','stats-sources');details.append(el('summary','','Fuentes oficiales · '+stats.sources.length+' encuentros'));
   for(const record of stats.sources){
    const item=el('div','stats-source-item');item.append(el('strong','',fixtureDateLabel(record.fixture)+' · '+record.fixture.competition));
    for(const [i,url] of record.sources.entries()){const a=el('a','','Fuente '+(i+1)+' ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';item.append(a)}
    details.append(item);
   }content.append(details);
  }
 };
 year.addEventListener('change',()=>{competitionOptions(comp,year.value,{data,calendar});render()});comp.addEventListener('change',render);render();return root;
}
