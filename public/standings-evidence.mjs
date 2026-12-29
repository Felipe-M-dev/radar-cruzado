import {leagueHistoryData} from './league-history-data.mjs';
import {validateLeagueArchive,teamProfile} from './league-analysis.mjs';
import {officialSportSource,playedDay,resultsFor,validStandingTable} from './competition.mjs';
import {validDay,chileDay} from './calendar.mjs';

const fields=['played','wins','draws','losses','goalsFor','goalsAgainst'];
const count=n=>Number.isSafeInteger(n)&&n>=0;
const boca='https://gol.conmebol.com/libertadores/es/equipos/boca-juniors';
const cruzeiro='https://gol.conmebol.com/libertadores/es/equipos/cruzeiro';
const barcelona='https://gol.conmebol.com/libertadores/es/equipos/barcelona-sc';
// Only matches not involving UC; the other six are taken from the verified UC archive.
export const libertadoresGroupEvidence={
 season:2026,tableId:'2026-libertadores-tabla',competitionId:'libertadores',asOf:'2026-05-28',
 fixtures:[
  ['2026-04-07','barcelona-sc','cruzeiro',0,1,cruzeiro,barcelona],
  ['2026-04-14','boca-juniors','barcelona-sc',3,0,boca,barcelona],
  ['2026-04-28','cruzeiro','boca-juniors',1,0,cruzeiro,boca],
  ['2026-05-05','barcelona-sc','boca-juniors',1,0,barcelona,boca],
  ['2026-05-19','boca-juniors','cruzeiro',1,1,boca,cruzeiro],
  ['2026-05-28','cruzeiro','barcelona-sc',4,0,cruzeiro,barcelona]
 ].map(([date,home,away,homeGoals,awayGoals,...sources])=>({date,home,away,homeGoals,awayGoals,sources}))
};
function verifiedGroup(table,data,evidence,now){
 if(!evidence||data.season!==evidence.season||table.id!==evidence.tableId||
  table.asOf!==evidence.asOf||evidence.competitionId!=='libertadores'||table.coverage!=='complete'||table.rows.length!==4||!Array.isArray(evidence.fixtures))return null;
 const teams=new Set(table.rows.map(r=>r.team)),local=resultsFor(data,'libertadores',now).filter(m=>m.phase.startsWith('Fase de grupos')&&playedDay(m)<=table.asOf);
 if(local.length!==6||evidence.fixtures.length!==6)return null;
 if(!evidence.fixtures.every(m=>m&&!([m.home,m.away].includes('uc'))&&Array.isArray(m.sources)&&m.sources.length>=2&&new Set(m.sources).size===m.sources.length&&m.sources.every(officialSportSource)))return null;
 const matches=[...local.map(m=>({date:playedDay(m),home:m.home,away:m.away,homeGoals:m.result.homeGoals,awayGoals:m.result.awayGoals,sources:[m.result.source]})),...evidence.fixtures];
 const pairs=new Set(),teamDates=new Set();
 for(const m of matches){
  if(!teams.has(m.home)||!teams.has(m.away)||m.home===m.away||!validDay(m.date)||!m.date.startsWith(String(data.season)+'-')||m.date>table.asOf||m.date>chileDay(now)||!count(m.homeGoals)||!count(m.awayGoals))return null;
  const pair=m.home+':'+m.away,hd=m.home+':'+m.date,ad=m.away+':'+m.date;
  if(pairs.has(pair)||teamDates.has(hd)||teamDates.has(ad))return null;
  pairs.add(pair);teamDates.add(hd);teamDates.add(ad);
 }
 for(const row of table.rows){
  const {all:s,home,away}=teamProfile(matches,row.team);
  if(home.played!==3||away.played!==3||s.played!==6||s.wins*3+s.draws!==row.points||s.goalsFor-s.goalsAgainst!==row.goalDifference||
   !fields.every(k=>row[k]===null||row[k]===s[k]))return null;
 }
 return {matches,sources:[...new Set(matches.flatMap(m=>m.sources))]};
}
// Presentation only: preserve the source snapshot, official ranks, points and model reference.
// An invalid or incomplete archive leaves every original cell unchanged.
export function enrichHistoricalStanding(table,data,competitionId,now=Date.now(),{league=leagueHistoryData,group=libertadoresGroupEvidence}={}){
 if(!validStandingTable(table,data,now)||data.season!==2026||table.coverage!=='complete')return table;
 let evidence=null;
 if(competitionId==='liga-primera'&&table.id==='2026-liga-primera-tabla'&&table.source===league?.tableSource&&validateLeagueArchive(league,data,now)){
  evidence={matches:league.fixtures,sources:[league.source]};
 }else if(competitionId==='libertadores')evidence=verifiedGroup(table,data,group,now);
 if(!evidence||!table.rows.every(row=>{const stats=teamProfile(evidence.matches,row.team).all;return fields.every(k=>row[k]===null||row[k]===stats[k])&&stats.goalsFor-stats.goalsAgainst===row.goalDifference}))return table;
 const derivedFields=[];
 const rows=table.rows.map(row=>{
  const stats=teamProfile(evidence.matches,row.team).all,derived=fields.filter(k=>row[k]===null);
  if(derived.length)derivedFields.push(...derived);
  return {...row,...Object.fromEntries(derived.map(k=>[k,stats[k]])),derivedFields:derived};
 });
 return derivedFields.length?{...table,rows,derivedSources:evidence.sources,derivedMatchCount:evidence.matches.length}:table;
}
