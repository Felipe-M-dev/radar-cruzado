import {calendarData} from './calendar-data.mjs';
import {competitions} from './competition.mjs';
import {fixtureDateLabel} from './calendar.mjs';
import {combinedPlayerStatsData,competitionsForSeason,seasonsFor,buildPlayerScope,playerStatsFor,samePosition,metricText,rateText,metricLabels,baseMetrics,keeperMetrics} from './player-stats.mjs';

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
 scope.expected?scope.records.size+' de '+scope.expected+' partidos conocidos con ficha individual'+(scope.missing?' · '+scope.missing+' sin resultado verificado':'')+'.':'Sin partidos con datos individuales verificados.';
const legend='— Sin dato · * Total parcial. La cobertura se refiere a los partidos conocidos, no al calendario completo.';
const metricTitle=item=>item.status==='preseason'?'Temporada aún no iniciada':item.officialTotals?.length?'Incluye total oficial de competición'+(item.status==='partial'?' · resto parcial':''):item.known+' de '+item.expected+' partidos conocidos con dato';
const abbreviations={matches:'PJ',starts:'Tit.',minutes:'Min.',goals:'G',assists:'A',yellow:'TA',red:'TR',cleanSheets:'VI',saves:'At.',goalsConceded:'GC'};
function cell(row,tag,text,title){const c=el(tag,'',text);if(title)c.title=title;row.append(c);return c}
export function renderComparison(root,players,scope,role,onPlayer){
 root.replaceChildren();
 root.append(el('p','stats-coverage',coverageText(scope)));
 if(String(scope.year)!==String(calendarData.season))root.append(el('p','muted','Histórico UC del plantel vigente actual; no representa el plantel completo de '+scope.year+'.'));
 const chosen=samePosition(players,role);
 if(!chosen.length){root.append(el('p','muted','Sin jugadores vigentes en esta posición.'));return}
 const keys=role==='POR'?[...baseMetrics,...keeperMetrics]:baseMetrics;
 const scroll=el('div','standings-scroll'),table=el('table','standings-table player-stats-table'),thead=el('thead'),head=el('tr'),body=el('tbody');
 cell(head,'th','Jugador').setAttribute('scope','col');
 for(const key of keys)cell(head,'th',abbreviations[key],metricLabels[key]).setAttribute('scope','col');
 cell(head,'th','G/90','Goles por 90 minutos').setAttribute('scope','col');cell(head,'th','A/90','Asistencias por 90 minutos').setAttribute('scope','col');
 thead.append(head);
 for(const player of chosen){
  const stats=playerStatsFor(player,scope),row=el('tr'),name=cell(row,'th','');name.setAttribute('scope','row');
  const button=el('button','stats-player',player.name);button.type='button';button.onclick=()=>onPlayer(player);name.append(button);
  for(const key of keys)cell(row,'td',metricText(stats.metrics[key]),metricTitle(stats.metrics[key]));
  cell(row,'td',rateText(stats.rates.goals90));cell(row,'td',rateText(stats.rates.assists90));body.append(row);
 }
 table.append(thead,body);scroll.append(table);root.append(scroll,el('p','muted stats-legend',legend+' G/90 y A/90 requieren minutos y métricas completos.'));
}
export function createProfileStatistics(player,{data=combinedPlayerStatsData,calendar=calendarData,now=Date.now()}={}){
 const root=el('section','player-profile-statistics'),heading=el('h3','detail-section-title'),filters=el('div','stats-filters'),year=el('select'),comp=el('select'),content=el('div');
 year.setAttribute('aria-label','Temporada de la ficha');comp.setAttribute('aria-label','Competición de la ficha');
 for(const y of seasonsFor(data))addOption(year,y,y);
 year.value=String(calendar.season);competitionOptions(comp,year.value,{data,calendar});filters.append(year,comp);root.append(heading,filters,content);
 const render=()=>{
  heading.textContent='Estadísticas UC · '+year.value;
  const scope=buildPlayerScope({year:year.value,competition:comp.value,data,calendar,now}),stats=playerStatsFor(player,scope),grid=el('div','profile-stats');
  for(const item of Object.values(stats.metrics)){const box=el('div','profile-stat');box.title=metricTitle(item);box.append(el('strong','',metricText(item)),el('span','',metricLabels[item.key]));grid.append(box)}
  const rates=el('div','profile-rates');
  for(const [key,label] of [['goals90','Goles / 90 min'],['assists90','Asistencias / 90 min']]){
   const box=el('div','profile-stat profile-rate');box.className='profile-rate';box.append(el('strong','',rateText(stats.rates[key])),el('span','',label));rates.append(box);
  }
  content.replaceChildren(el('p','stats-coverage',coverageText(scope)),grid,rates,el('p','muted stats-legend',legend+' Las tasas requieren cobertura completa y minutos positivos.'));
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
