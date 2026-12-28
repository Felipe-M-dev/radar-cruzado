import {chileDay,validDay,validKickoff} from './calendar.mjs';
import {playedDay,resultsFor,resultSummary,standingsFor,officialSportSource} from './competition.mjs';
import {opponentId} from './head-to-head.mjs';
import {buildPlayerScope,playerStatsFor} from './player-stats.mjs';
import {official} from './engine.mjs';

export const previewPolicy=Object.freeze({minLeagueTeams:10,minLeagueMatches:10,minVenueMatches:10,maxLambda:20});
const count=n=>Number.isSafeInteger(n)&&n>=0;
const near=(a,b)=>Math.abs(a-b)<1e-9;

// Use only the scheduled match, never a played/cancelled or elapsed fixture.
export function previewDay(match,now=Date.now()){
 if(!opponentId(match)||!officialSportSource(match.source))return null;
 const today=chileDay(now);
 if(match.status==='scheduled'&&validKickoff(match.kickoff)&&Date.parse(match.kickoff)>now)return chileDay(Date.parse(match.kickoff));
 if(['date_only','weekend'].includes(match.status)&&validDay(match.date)&&match.date>=today)return match.date;
 return null;
}
function normalizeRow(row){
 if(!count(row.played)||row.played<previewPolicy.minLeagueMatches||!count(row.goalsFor)||
  ![row.wins,row.draws,row.losses].every(count)||row.wins+row.draws+row.losses!==row.played)return null;
 // GF - DG is an exact identity, not an estimate of an unreported count.
 const derived=row.goalsAgainst===null&&Number.isSafeInteger(row.goalDifference);
 const ga=derived?row.goalsFor-row.goalDifference:row.goalsAgainst;
 if(!count(ga)||Number.isSafeInteger(row.goalDifference)&&row.goalsFor-ga!==row.goalDifference)return null;
 return {...row,goalsAgainst:ga,derivedGA:derived,attack:row.goalsFor/row.played,conceded:ga/row.played};
}
function tableReference(table,cal,rival,day,now){
 if(table.coverage!=='complete'||table.asOf>=day||table.rows.length<previewPolicy.minLeagueTeams)return null;
 const rows=table.rows.map(normalizeRow);
 if(rows.some(r=>!r))return null;
 const uc=rows.find(r=>r.team==='uc'),other=rows.find(r=>r.team===rival);
 if(!uc||!other)return null;
 const total=key=>rows.reduce((n,r)=>n+r[key],0);
 const games=total('played'),gf=total('goalsFor'),ga=total('goalsAgainst');
 if(games%2!==0||gf!==ga||!gf||total('wins')!==total('losses')||total('draws')%2!==0)return null;
 const matches=resultsFor(cal,'liga-primera',now).filter(m=>playedDay(m)<=table.asOf);
 const actual=resultSummary(matches);
 if(!['played','wins','draws','losses','goalsFor','goalsAgainst'].every(k=>actual[k]===uc[k]))return null;
 return {year:String(cal.season),table,uc,rival:other,leagueMean:gf/games,matches,
  derivedGA:rows.some(r=>r.derivedGA),size:rows.length,teamGames:games};
}
// The comparison always uses one same-season league table, never mixes opponents' seasons or competitions.
export function leagueReference(calendars,match,now=Date.now()){
 const day=previewDay(match,now),rival=opponentId(match);
 if(!day)return null;
 const year=Number(day.slice(0,4));
 for(const cal of [...calendars].filter(c=>[year,year-1].includes(Number(c.season))).sort((a,b)=>Number(b.season)-Number(a.season))){
  for(const table of standingsFor(cal,'liga-primera',now).tables){
   const ref=tableReference(table,cal,rival,day,now);
   if(ref)return ref;
  }
 }
 return null;
}
function poissonMass(lambda){
 let p=Math.exp(-lambda),sum=p;
 const values=[p];
 // At the allowed range the discarded probability is negligible; explicitly bound the tail.
 for(let k=1;k<=160&&1-sum>1e-13;k++){p*=lambda/k;values.push(p);sum+=p}
 return values;
}
export function poissonOutcomes(uc,rival){
 if(![uc,rival].every(n=>Number.isFinite(n)&&n>=0&&n<=previewPolicy.maxLambda))return null;
 const a=poissonMass(uc),b=poissonMass(rival);let win=0,draw=0,loss=0;
 for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++){
  const p=a[i]*b[j];if(i>j)win+=p;else if(i===j)draw+=p;else loss+=p;
 }
 const total=win+draw+loss;
 if(!near(total,1))return null;
 return {win:win/total,draw:draw/total,loss:loss/total};
}
export function roundedProbabilities(prob){
 if(!prob)return null;
 const keys=['win','draw','loss'];
 if(!keys.every(k=>Number.isFinite(prob[k])&&prob[k]>=0&&prob[k]<=1)||!near(keys.reduce((n,k)=>n+prob[k],0),1))return null;
 const raw=keys.map(k=>prob[k]*100),rounded=raw.map(Math.floor);
 const order=raw.map((v,i)=>({i,fraction:v-rounded[i]})).sort((a,b)=>b.fraction-a.fraction||a.i-b.i);
 const remaining=100-rounded.reduce((n,v)=>n+v,0);
 for(let i=0;i<remaining;i++)rounded[order[i].i]++;
 return Object.fromEntries(keys.map((k,i)=>[k,rounded[i]]));
}
export function forecastFor(reference,match){
 if(!reference||reference.rival.team!==opponentId(match))return {available:false,reason:'No existe una tabla de liga comparable y reconciliada para ambos equipos.'};
 const venue=match.home==='uc'?'home':'away';
 const split=resultSummary(reference.matches.filter(m=>m[venue]==='uc'));
 if(split.played<previewPolicy.minVenueMatches)return {available:false,reason:'Faltan al menos 10 partidos de la UC en esa localía.',venue,split};
 // Empirical attack x opposition defensive weakness, scaled by the competition mean.
 // Opponent has no venue splits, so its overall league rates are used explicitly.
 const uc=split.goalsFor/split.played*reference.rival.conceded/reference.leagueMean;
 const rival=reference.rival.attack*(split.goalsAgainst/split.played)/reference.leagueMean;
 const probabilities=poissonOutcomes(uc,rival);
 if(!probabilities)return {available:false,reason:'Las tasas no permiten una estimación estable.',venue,split};
 return {available:true,venue,split,lambda:{uc,rival},probabilities,rounded:roundedProbabilities(probabilities)};
}
function recentUC(calendars,day,now){
 const seen=new Set(),matches=[];
 for(const cal of calendars)for(const m of resultsFor(cal,'all',now)){
  const id=cal.season+':'+m.id;
  if(playedDay(m)<day&&!seen.has(id)){seen.add(id);matches.push(m)}
 }
 return matches.sort((a,b)=>playedDay(b).localeCompare(playedDay(a))||String(b.kickoff||'').localeCompare(String(a.kickoff||''))||a.id.localeCompare(b.id)).slice(0,5);
}
// No ranking with partial player totals. Only show evidenced positive metrics for official selected players.
export function playerHighlights(starters,reference,scope){
 if(!reference||!scope?.available||Number(scope.year)!==Number(reference.year)||scope.competition!=='liga-primera'||scope.expected!==reference.uc.played||
  scope.fixtures.length!==scope.expected||scope.fixtures.some(m=>playedDay(m)>reference.table.asOf))return [];
 const rows=starters.filter(s=>s.player&&official(s.player)).map(s=>({player:s.player,stats:playerStatsFor(s.player,scope)}));
 const out=[];
 for(const [key,label] of [['goals','Goles'],['assists','Asistencias'],['cleanSheets','Vallas invictas']]){
  const candidates=rows.filter(r=>r.stats.metrics[key]?.status==='complete'&&r.stats.metrics[key].value>0)
   .sort((a,b)=>b.stats.metrics[key].value-a.stats.metrics[key].value||a.player.name.localeCompare(b.player.name,'es'));
  if(!candidates.length)continue;
  const {player,stats}=candidates[0],metric=stats.metrics[key];
  out.push({player,key,label,value:metric.value,sources:[...new Set((metric.officialTotals||[]).map(t=>t.source))]});
 }
 return out;
}
export function buildMatchPreview(calendars,match,{now=Date.now(),starters=[],scopeFor=buildPlayerScope}={}){
 const day=previewDay(match,now);
 if(!day)return {match:null,reference:null,forecast:null,recent:[],highlights:[]};
 const reference=leagueReference(calendars,match,now),forecast=forecastFor(reference,match);
 const scope=reference?scopeFor({year:reference.year,competition:'liga-primera',now}):null;
 return {match,reference,forecast,recent:recentUC(calendars,day,now),highlights:playerHighlights(starters,reference,scope)};
}
