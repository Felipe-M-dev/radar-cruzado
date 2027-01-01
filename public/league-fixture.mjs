import {chileDay,validDay,validKickoff} from './calendar.mjs';

// The league shares the canonical UC fixtures. Other clubs stay outside
// the UC calendar so that club statistics and previews cannot count them.
export function leagueRounds(data){
 const entries=data.tournaments?.['liga-primera']?.fixtures||[],canonical=new Map((data.fixtures||[]).map(f=>[f.id,f]));
 const rounds=new Map(),seen=new Set();
 for(const entry of entries){
  const f=entry.fixtureId?canonical.get(entry.fixtureId):entry;
  if(!f||f.competitionId!=='liga-primera'||!Number.isInteger(f.round)||f.round<1||f.round>30||seen.has(f.id)||!Object.hasOwn(data.teams,f.home)||!Object.hasOwn(data.teams,f.away)||f.home===f.away)continue;
  seen.add(f.id);
  if(!rounds.has(f.round))rounds.set(f.round,[]);
  rounds.get(f.round).push({...f,homeTeam:data.teams[f.home],awayTeam:data.teams[f.away]});
 }
 return [...rounds].sort(([a],[b])=>a-b).map(([round,matches])=>({round,matches}));
}
export function fixtureDay(match){
 if(validKickoff(match.kickoff))return chileDay(Date.parse(match.kickoff));
 return validDay(match.date)?match.date:null;
}
export function defaultLeagueRound(rounds,now=Date.now()){
 const today=chileDay(now);
 return (rounds.find(r=>r.matches.some(m=>!['played','cancelled'].includes(m.status)&&fixtureDay(m)>=today))||rounds.at(-1))?.round??1;
}
export function filterLeagueRounds(rounds,round='all',team='all'){
 return rounds.filter(r=>round==='all'||r.round===Number(round)).map(r=>({...r,matches:r.matches.filter(m=>team==='all'||[m.home,m.away].includes(team))})).filter(r=>r.matches.length);
}
