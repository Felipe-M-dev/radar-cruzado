import {referenceTotal} from './historical-crosscheck.mjs';
import {augmentContinentalAssists} from './continental-evidence.mjs';
import {continentalEvidenceData} from './continental-evidence-data.mjs';
import {calendarData} from './calendar-data.mjs';
import {playerStatsData} from './player-stats-data.mjs';
import {historyData} from './history-data.mjs';
import {historicalRosterFor} from './historical-roster.mjs';
export const combinedPlayerStatsData={...playerStatsData,checkedOn:[playerStatsData.checkedOn,historyData.calendar.checkedOn].sort().at(-1),seasons:{...playerStatsData.seasons,2026:historyData}};
import {competitions,resultsFor,validResult,playedDay,officialSportSource,unverifiedResultCount} from './competition.mjs';
import {chileDay,validDay} from './calendar.mjs';

export const metricLabels={
 matches:'Partidos',starts:'Titularidades',minutes:'Minutos',goals:'Goles',assists:'Asistencias',yellow:'Amarillas',red:'Rojas',
 cleanSheets:'Vallas invictas',saves:'Atajadas',goalsConceded:'Goles recibidos'
};
export const baseMetrics=['matches','starts','minutes','goals','assists','yellow','red'];
export const keeperMetrics=['cleanSheets','saves','goalsConceded'];
const numericMetrics=[...baseMetrics,...keeperMetrics];
const nonAppearanceZero=['matches','starts','minutes','goals','assists',...keeperMetrics];
const validCount=n=>Number.isSafeInteger(n)&&n>=0;
const idPattern=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export function seasonsFor(data=combinedPlayerStatsData){
 return Object.keys(data.seasons||{}).filter(y=>/^\d{4}$/.test(y)).sort((a,b)=>Number(b)-Number(a));
}
// The historical season is isolated from the live update modules.
export function seasonCalendar(year,data=combinedPlayerStatsData,calendar=calendarData){
 if(String(calendar.season)===String(year))return calendar;
 const archive=data.seasons?.[String(year)]?.calendar;
 return archive&&String(archive.season)===String(year)?archive:null;
}
export function competitionsForSeason(year,data=combinedPlayerStatsData,calendar=calendarData){
 const cal=seasonCalendar(year,data,calendar);
 return Object.entries(competitions).filter(([id])=>Object.hasOwn(cal?.coverage||{},id)).map(([id,label])=>[id,id==='supercopa'?'Supercopa '+cal.season:label]);
}
export function validPlayerMatch(record,fixture,data,calendar,now=Date.now()){
 if(!record||!fixture||record.fixtureId!==fixture.id||!validResult(fixture,calendar,now))return false;
 if(!validDay(data.checkedOn)||!validDay(record.checkedOn)||record.checkedOn<playedDay(fixture)||record.checkedOn>chileDay(now)||record.checkedOn>data.checkedOn)return false;
 if(!Array.isArray(record.sources)||!record.sources.length||!record.sources.every(officialSportSource)||new Set(record.sources).size!==record.sources.length)return false;
 if(!['complete','partial'].includes(record.appearanceCoverage)||typeof record.disciplineComplete!=='boolean'||!Array.isArray(record.players)||!record.players.length)return false;
 const ids=new Set();let appearances=0,starters=0,goals=0;
 for(const row of record.players){
  if(!row||typeof row.playerId!=='string'||!idPattern.test(row.playerId)||ids.has(row.playerId)||![0,1].includes(row.matches))return false;
  ids.add(row.playerId);
  if(row.sources!==undefined&&(!Array.isArray(row.sources)||!row.sources.length||new Set(row.sources).size!==row.sources.length||!row.sources.every(source=>record.sources.includes(source))))return false;
  for(const key of numericMetrics)if(row[key]!==null&&!validCount(row[key]))return false;
  if(row.starts!==null&&row.starts>row.matches)return false;
  if(row.matches===0&&nonAppearanceZero.some(key=>row[key]!==null&&row[key]!==0))return false;
  if(row.cleanSheets!==null&&row.cleanSheets>row.matches)return false;
  // Do not require positive minutes for a genuine stoppage-time appearance.
  appearances+=row.matches;starters+=row.starts||0;goals+=row.goals||0;
 }
 if(starters>11||(record.appearanceCoverage==='complete'&&appearances<7))return false;
 const teamGoals=fixture.home==='uc'?fixture.result.homeGoals:fixture.result.awayGoals;
 return goals<=teamGoals;
}
export function buildPlayerScope({year=calendarData.season,competition='all',data=combinedPlayerStatsData,calendar=calendarData,now=Date.now(),reference=false}={}){
 const cal=seasonCalendar(year,data,calendar),season=data.seasons?.[String(year)];
 if(!cal||!season||!(competition==='all'||competitionsForSeason(year,data,calendar).some(([id])=>id===competition)))return {year,competition,fixtures:[],records:new Map(),expected:0,preseason:false,available:false};
 const fixtures=resultsFor(cal,competition,now),byId=new Map(fixtures.map(m=>[m.id,m])),records=new Map();
 for(const record of season.matches||[]){
  const fixture=byId.get(record.fixtureId);
  if(!records.has(record.fixtureId)&&validPlayerMatch(record,fixture,data,cal,now)){
   let augmented=record;
   if(data===combinedPlayerStatsData&&String(year)==='2026'){
    const candidate=augmentContinentalAssists(record,fixture,now);
    if(candidate!==record&&validPlayerMatch(candidate,fixture,{...data,checkedOn:continentalEvidenceData.checkedOn},cal,now))augmented=candidate;
   }
   records.set(record.fixtureId,augmented);
  }
 }
 const missing=unverifiedResultCount(cal,competition,now);
 const expected=fixtures.length+missing;
 const preseason=expected===0&&chileDay(now).slice(0,4)<String(year);
 return {year,competition,fixtures,records,expected,missing,preseason,available:true,checkedOn:[data.checkedOn,...[...records.values()].map(r=>r.checkedOn)].sort().at(-1),calendar:cal,reference:reference&&data===combinedPlayerStatsData,totals:season.officialTotals||[],rosterIds:historicalRosterFor(year)?new Set(historicalRosterFor(year).players.map(p=>p.id)):null,now};
}
function matchValue(record,id,key){
 if(!record)return null;
 const row=record.players.find(p=>p.playerId===id);
 if(row){
  if(row[key]!==null&&row[key]!==undefined)return row[key];
  if(row.matches===0&&nonAppearanceZero.includes(key))return 0;
  return null;
 }
 if(record.appearanceCoverage==='complete'){
  if(nonAppearanceZero.includes(key))return 0;
  if(record.disciplineComplete&&['yellow','red'].includes(key))return 0;
 }
 return null;
}
// Match-level evidence only. Published season totals are never distributed across fixtures.
export function playerMatchMetrics(player,scope,fixtureId){
 const eligible=scope.available&&(!scope.rosterIds||scope.rosterIds.has(player.id))&&scope.fixtures.some(f=>f.id===fixtureId);
 const record=eligible?scope.records.get(fixtureId):null,row=record?.players.find(p=>p.playerId===player.id);
 const keys=player.roles?.includes('POR')?[...baseMetrics,...keeperMetrics]:baseMetrics;
 const metrics=Object.fromEntries(keys.map(key=>[key,matchValue(record,player.id,key)]));
 const sources=record&&(row||record.appearanceCoverage==='complete')?(row?.sources||record.sources):[];
 return {metrics,sources,appearance:metrics.matches===0?'absent':metrics.matches===1?metrics.starts===1?'starter':metrics.starts===0?'substitute':'played':'unknown'};
}
function metric(scope,id,key){
 if(scope.rosterIds&&!scope.rosterIds.has(id)||!scope.available)return {key,value:null,known:0,expected:scope.expected,status:'unknown'};
 if(scope.preseason)return {key,value:0,known:0,expected:scope.expected,status:'preseason'};
 let sum=0,known=0;const officialTotals=[],referenceTotals=[];
 const competitionsInScope=new Set(scope.fixtures.map(f=>f.competitionId));
 for(const comp of competitionsInScope){
  const fixtures=scope.fixtures.filter(f=>f.competitionId===comp);
  let subtotal=0,matched=0;
  for(const fixture of fixtures){
   const v=matchValue(scope.records.get(fixture.id),id,key);
   if(v!==null){matched++;subtotal+=v}
  }
  // A final official competition total replaces (never adds to) the partial match sum.
  const totals=(scope.totals||[]).filter(t=>t.playerId===id&&t.competitionId===comp&&t.metric===key);
  const t=totals.length===1?totals[0]:null;
  const goalLimit=fixtures.reduce((n,f)=>n+f.gf,0);
  const authoritative=t&&validCount(t.value)&&t.value>=subtotal&&officialSportSource(t.source)&&(!t.sources||Array.isArray(t.sources)&&t.sources.includes(t.source)&&t.sources.every(officialSportSource))&&validDay(t.checkedOn)&&t.checkedOn<=scope.checkedOn&&t.checkedOn<=chileDay(scope.now)&&t.checkedOn>=fixtures.map(playedDay).sort().at(-1)&&scope.calendar?.coverage?.[comp]==='complete'&&!unverifiedResultCount(scope.calendar,comp,scope.now)&&(!(key==='matches'||key==='starts')||t.value<=fixtures.length)&&(key!=='goals'||t.value<=goalLimit);
  if(authoritative){sum+=t.value;known+=fixtures.length;officialTotals.push(t)}
  else{
   const supplemental=referenceTotal(scope,id,key,comp,subtotal,matched,fixtures);
   if(supplemental){sum+=supplemental.value;known+=fixtures.length;referenceTotals.push(supplemental)}
   else{sum+=subtotal;known+=matched}
  }
 }
 return {key,value:known?sum:null,known,expected:scope.expected,status:!known?'unknown':known===scope.expected?'complete':'partial',officialTotals,referenceTotals};
}
function per90(metric,minutes){
 if(metric.status!=='complete'||minutes.status!=='complete'||!minutes.value)return null;
 return Math.round(metric.value*90/minutes.value*100)/100;
}
export function playerStatsFor(player,scope){
 const keys=player.roles?.includes('POR')?[...baseMetrics,...keeperMetrics]:baseMetrics;
 const metrics=Object.fromEntries(keys.map(key=>[key,metric(scope,player.id,key)]));
 const sources=scope.fixtures.flatMap(f=>{
  if(scope.rosterIds&&!scope.rosterIds.has(player.id))return [];
  const record=scope.records.get(f.id);
  if(!record)return [];
  const row=record.players.find(r=>r.playerId===player.id);
  const involved=!!row||record.appearanceCoverage==='complete';
  return involved?[{fixture:f,sources:row?.sources||record.sources,checkedOn:record.checkedOn}]:[];
 });
 return {metrics,referenceSources:Object.values(metrics).flatMap(m=>m.referenceTotals||[]),totalSources:Object.values(metrics).flatMap(m=>m.officialTotals||[]),rates:{goals90:per90(metrics.goals,metrics.minutes),assists90:per90(metrics.assists,metrics.minutes)},sources,expected:scope.expected,preseason:scope.preseason};
}
export function metricText(item){
 return item?.value===null||item?.value===undefined?'—':String(item.value)+(item.status==='partial'?'*':'')+(item.referenceTotals?.length?'†':'');
}
export function rateMetricText(stats,key){
 const value=stats.rates[key],m=key==='goals90'?'goals':'assists';
 return rateText(value)+(value!==null&&value!==undefined&&(stats.metrics[m]?.referenceTotals?.length||stats.metrics.minutes?.referenceTotals?.length)?'†':'');
}
export function rateText(value){return value===null||value===undefined?'—':value.toLocaleString('es-CL',{minimumFractionDigits:2,maximumFractionDigits:2})}
export function samePosition(players,role){
 return players.filter(p=>['vigente','oficial','renovacion_oficial'].includes(p.status)&&(role==='all'||p.roles.includes(role))).sort((a,b)=>a.name.localeCompare(b.name,'es'));
}
