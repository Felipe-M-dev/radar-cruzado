import {validDay,validKickoff,chileDay} from './calendar.mjs';
export const competitions={
 'liga-primera':'Liga de Primera',
 'copa-chile':'Copa Chile',
 'copa-liga':'Copa de la Liga',
 'sudamericana':'CONMEBOL Sudamericana',
 'libertadores':'CONMEBOL Libertadores',
 'supercopa':'Supercopa',
 'chile-4':'Definición Chile 4'
};
const officialHosts=new Set(['cruzados.cl','www.cruzados.cl','campeonatochileno.cl','www.campeonatochileno.cl','conmebol.com','www.conmebol.com','gol.conmebol.com','anfp.cl','www.anfp.cl']);
export function officialSportSource(value){
 try{const u=new URL(value);return u.protocol==='https:'&&officialHosts.has(u.hostname)&&!u.username&&!u.password&&!u.port&&u.pathname.length>1}catch{return false}
}
const count=n=>Number.isSafeInteger(n)&&n>=0;
const validTeam=(teams,id)=>typeof id==='string'&&Object.hasOwn(teams,id)&&typeof teams[id]?.name==='string'&&teams[id].name.trim();
const text=v=>typeof v==='string'&&Boolean(v.trim());
export function playedDay(m){
 if(validKickoff(m?.kickoff)&&m.date===null)return chileDay(Date.parse(m.kickoff));
 return m?.kickoff===null&&validDay(m.date)?m.date:null;
}
export function validResult(match,data,now=Date.now()){
 const teams=data.teams||{},r=match?.result;
 if(match?.status!=='played'||!r||!validTeam(teams,match.home)||!validTeam(teams,match.away)||match.home===match.away||![match.home,match.away].includes('uc')||!Object.hasOwn(competitions,match.competitionId)||!officialSportSource(r.source))return false;
 if(!count(r.homeGoals)||!count(r.awayGoals))return false;
 const noPenalties=r.homePenalties===null&&r.awayPenalties===null;
 if(!noPenalties&&!(count(r.homePenalties)&&count(r.awayPenalties)&&r.homePenalties!==r.awayPenalties))return false;
 const day=playedDay(match),today=chileDay(now);
 if(!day||!day.startsWith(String(data.season)+'-')||day>today||!validDay(r.confirmedOn)||r.confirmedOn<day||r.confirmedOn>today||r.confirmedOn>data.checkedOn)return false;
 return !validKickoff(match.kickoff)||Date.parse(match.kickoff)<=now;
}
export function resultsFor(data,competitionId='all',now=Date.now()){
 const seen=new Set();
 return (data.fixtures||[]).filter(m=>{
  if(!validResult(m,data,now)||(competitionId!=='all'&&m.competitionId!==competitionId)||seen.has(m.id))return false;
  seen.add(m.id);return true;
 }).sort((a,b)=>playedDay(b).localeCompare(playedDay(a))||String(b.kickoff||'').localeCompare(String(a.kickoff||''))||a.id.localeCompare(b.id))
 .map(m=>{
  const local=m.home==='uc',r=m.result,gf=local?r.homeGoals:r.awayGoals,ga=local?r.awayGoals:r.homeGoals;
  return {...m,homeTeam:data.teams[m.home],awayTeam:data.teams[m.away],gf,ga,outcome:gf>ga?'V':gf<ga?'D':'E'};
 });
}
export function resultSummary(matches){
 const total={played:matches.length,wins:0,draws:0,losses:0,goalsFor:0,goalsAgainst:0};
 for(const m of matches){
  const key={V:'wins',E:'draws',D:'losses'}[m.outcome];
  if(key)total[key]++;
  total.goalsFor+=m.gf;total.goalsAgainst+=m.ga;
 }
 return {...total,recent:matches.slice(0,5).map(m=>m.outcome)};
}
export function unverifiedResultCount(data,competitionId='all',now=Date.now()){
 const today=chileDay(now);
 return (data.fixtures||[]).filter(m=>{
  if(competitionId!=='all'&&m.competitionId!==competitionId)return false;
  if(m.status==='played'){const day=playedDay(m);return !!day&&day<=today&&!validResult(m,data,now)}
  if(m.status==='scheduled')return validKickoff(m.kickoff)&&Date.parse(m.kickoff)<now;
  if(m.status==='date_only'||m.status==='weekend')return validDay(m.date)&&m.date<today;
  return false;
 }).length;
}
export function validStandingTable(table,data,now=Date.now()){
 if(!table||!text(table.id)||!text(table.phase)||!validDay(table.asOf)||!table.asOf.startsWith(String(data.season)+'-')||table.asOf>data.checkedOn||table.asOf>chileDay(now)||!officialSportSource(table.source)||!['complete','partial'].includes(table.coverage)||!Array.isArray(table.rows)||!table.rows.length)return false;
 const ids=new Set(),ranks=new Set(),teams=data.teams||{};
 for(const r of table.rows){
  if(!r||!validTeam(teams,r.team)||ids.has(r.team)||!Number.isSafeInteger(r.rank)||r.rank<1||ranks.has(r.rank)||!Number.isSafeInteger(r.points))return false;
  ids.add(r.team);ranks.add(r.rank);
  for(const k of ['played','wins','draws','losses','goalsFor','goalsAgainst'])if(r[k]!==null&&!count(r[k]))return false;
  if(r.goalDifference!==null&&!Number.isSafeInteger(r.goalDifference))return false;
  if([r.played,r.wins,r.draws,r.losses].every(count)&&r.played!==r.wins+r.draws+r.losses)return false;
  if(count(r.goalsFor)&&count(r.goalsAgainst)&&r.goalDifference!==null&&r.goalDifference!==r.goalsFor-r.goalsAgainst)return false;
 }
 if(!ids.has('uc'))return false;
 if(table.coverage==='complete'&&(ranks.size<2||Math.min(...ranks)!==1||Math.max(...ranks)!==ranks.size))return false;
 return true;
}
export function standingsFor(data,id,now=Date.now()){
 if(!Object.hasOwn(competitions,id))return {status:'pending',tables:[]};
 const entry=data.standings?.[id];
 if(!entry)return {status:'pending',tables:[]};
 const tables=(Array.isArray(entry.tables)?entry.tables:[]).filter(t=>validStandingTable(t,data,now)).map(t=>({...t,rows:t.rows.slice().sort((a,b)=>a.rank-b.rank)})).sort((a,b)=>b.asOf.localeCompare(a.asOf)||a.id.localeCompare(b.id));
 if(entry.status==='not_applicable'&&text(entry.phase)&&officialSportSource(entry.source))return {status:'not_applicable',phase:entry.phase,source:entry.source,tables};
 return {status:tables.length?'published':'pending',tables};
}
