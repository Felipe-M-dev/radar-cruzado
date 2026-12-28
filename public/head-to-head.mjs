import {competitions,playedDay,resultsFor,resultSummary,unverifiedResultCount} from './competition.mjs';
import {calendarData} from './calendar-data.mjs';
import {seasonsFor,seasonCalendar} from './player-stats.mjs';

// Only documented fixtures and stable team IDs; no name-based identity matching.
export function availableCalendars(){
 return [...new Set([String(calendarData.season),...seasonsFor()])].map(y=>seasonCalendar(y)).filter(Boolean);
}
export function opponentId(match){
 if(match?.home==='uc'&&match.away&&match.away!=='uc')return match.away;
 if(match?.away==='uc'&&match.home&&match.home!=='uc')return match.home;
 return null;
}
export function rivalsFor(calendars){
 const rivals=new Map();
 for(const cal of [...calendars].sort((a,b)=>Number(b.season)-Number(a.season))){
  for(const match of cal.fixtures||[]){
   const id=opponentId(match),team=cal.teams?.[id];
   if(id&&team?.name&&!rivals.has(id))rivals.set(id,{...team,id});
  }
 }
 return [...rivals.values()].sort((a,b)=>a.name.localeCompare(b.name,'es')||a.id.localeCompare(b.id));
}
export function competitionsForRivalHistory(calendars,season='all'){
 const selected=calendars.filter(c=>season==='all'||String(c.season)===String(season));
 return Object.entries(competitions).filter(([id])=>selected.some(c=>Object.hasOwn(c.coverage||{},id)));
}
function balance(matches){
 const summary=resultSummary(matches);
 return {...summary,goalDifference:summary.goalsFor-summary.goalsAgainst,
  winRate:summary.played?summary.wins/summary.played*100:null};
}
export function rivalHistory(calendars,rivalId,{season='all',competition='all',now=Date.now()}={}){
 const matches=[],coverage=[],seen=new Set(),years=new Set();
 for(const cal of calendars){
  const year=String(cal.season);
  if((season!=='all'&&year!==String(season))||years.has(year))continue;
  years.add(year);
  const subset={...cal,fixtures:(cal.fixtures||[]).filter(m=>rivalId&&opponentId(m)===rivalId)};
  const entries=Object.entries(cal.coverage||{}).filter(([id])=>competition==='all'||id===competition);
  const played=resultsFor(subset,competition,now);
  const missing=unverifiedResultCount(subset,competition,now);
  for(const match of played){
   const key=year+':'+match.id;
   if(!seen.has(key)){seen.add(key);matches.push({...match,season:year})}
  }
  coverage.push({year,played:played.length,missing,
   status:!entries.length?'unavailable':entries.every(([,s])=>s==='complete')&&!missing?'complete':
    entries.every(([,s])=>s==='pending')&&!played.length&&!missing?'pending':'partial'});
 }
 matches.sort((a,b)=>playedDay(b).localeCompare(playedDay(a))||String(b.kickoff||'').localeCompare(String(a.kickoff||''))||a.id.localeCompare(b.id));
 coverage.sort((a,b)=>Number(b.year)-Number(a.year));
 return {rivalId,season,competition,matches,coverage,missing:coverage.reduce((n,c)=>n+c.missing,0),
  total:balance(matches),home:balance(matches.filter(m=>m.home==='uc')),away:balance(matches.filter(m=>m.away==='uc'))};
}
