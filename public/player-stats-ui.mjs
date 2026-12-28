import {createPlayerTimeline} from './performance-ui.mjs';
import {historicalGroups,historicalRosterFor,historicalPlayerFor,seasonPlayers,compareStatRows} from './historical-roster.mjs';
import {official} from './engine.mjs';
import {calendarData} from './calendar-data.mjs';
import {competitions} from './competition.mjs';
import {fixtureDateLabel} from './calendar.mjs';
import {combinedPlayerStatsData,competitionsForSeason,seasonsFor,buildPlayerScope,playerStatsFor,metricText,rateText,metricLabels,baseMetrics,keeperMetrics} from './player-stats.mjs';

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
const legend='— Sin dato · * Total parcial. La cobertura se refiere a los partidos conocidos, no al calendario completo.';
const metricTitle=item=>item.status==='preseason'?'Temporada aún no iniciada':item.officialTotals?.length?'Incluye total oficial de competición'+(item.status==='partial'?' · resto parcial':''):item.known+' de '+item.expected+' partidos conocidos con dato';
const abbreviations={matches:'PJ',starts:'Tit.',minutes:'Min.',goals:'G',assists:'A',yellow:'TA',red:'TR',cleanSheets:'VI',saves:'At.',goalsConceded:'GC'};
function cell(row,tag,text,title){const c=el(tag,'',text);if(title)c.title=title;row.append(c);return c}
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
  cell(row,'td',rateText(stats.rates.goals90));cell(row,'td',rateText(stats.rates.assists90));body.append(row);
 }
 table.append(thead,body);scroll.append(table);root.append(scroll,el('p','muted stats-legend',legend+' G/90 y A/90 requieren minutos y métricas completos.'));
}
export function createProfileStatistics(player,{data=combinedPlayerStatsData,calendar=calendarData,now=Date.now(),initialYear=calendar.season,initialCompetition='all',livePlayers=null,historical=false}={}){
 const root=el('section','player-profile-statistics'),heading=el('h3','detail-section-title'),filters=el('div','stats-filters'),year=el('select'),comp=el('select'),content=el('div');
 year.setAttribute('aria-label','Temporada de la ficha');comp.setAttribute('aria-label','Competición de la ficha');
 for(const y of seasonsFor(data))addOption(year,y,y);
 year.value=seasonsFor(data).includes(String(initialYear))?String(initialYear):String(calendar.season);competitionOptions(comp,year.value,{data,calendar});
 if(initialCompetition==='all'||competitionsForSeason(year.value,data,calendar).some(([id])=>id===initialCompetition))comp.value=initialCompetition;
 filters.append(year,comp);root.append(heading,filters,content);
 const member=y=>historicalRosterFor(y)?!!historicalPlayerFor(y,player.id):!livePlayers||livePlayers.some(p=>p.id===player.id&&official(p));
 const scopeStats=(y,c)=>{const scope=buildPlayerScope({year:y,competition:c,data,calendar,now});return {scope,stats:scope.available&&member(y)?playerStatsFor(player,scope):null}};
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
  const scope=buildPlayerScope({year:year.value,competition:comp.value,data,calendar,now}),grid=el('div','profile-stats');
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
   const box=el('div','profile-stat profile-rate');box.className='profile-rate';box.append(el('strong','',rateText(stats.rates[key])),el('span','',label));rates.append(box);
  }
  content.replaceChildren(el('p','stats-coverage',coverageText(scope)),grid,rates,el('p','muted stats-legend',legend+' Las tasas requieren cobertura completa y minutos positivos.'));
  if(member(year.value))content.append(createPlayerTimeline(player,scope));
  if(livePlayers&&seasonsFor(data).length>1)content.append(comparison());
  if(stats.totalSources.length){
   const details=el('details','stats-sources');details.append(el('summary','','Totales oficiales publicados'));
   for(const total of stats.totalSources){
    const item=el('div','stats-source-item');item.append(el('strong','',competitions[total.competitionId]+' · '+metricLabels[total.metric]+': '+total.value));
    const a=el('a','','Fuente oficial ↗');a.href=total.source;a.target='_blank';a.rel='noopener noreferrer';item.append(a);details.append(item);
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
