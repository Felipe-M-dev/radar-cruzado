import {leagueHistoryData} from './league-history-data.mjs';
import {historyData} from './history-data.mjs';
import {chileDay,validDay} from './calendar.mjs';
import {officialSportSource,playedDay,resultsFor,standingsFor} from './competition.mjs';
import {poissonOutcomes,roundedProbabilities} from './poisson.mjs';

const count=n=>Number.isSafeInteger(n)&&n>=0;
const sorted=matches=>[...matches].sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
const keys=['played','wins','draws','losses','goalsFor','goalsAgainst'];
const empty=()=>({played:0,wins:0,draws:0,losses:0,goalsFor:0,goalsAgainst:0});
export const leagueModelPolicy=Object.freeze({minimumLeagueMatches:80,minimumTeamMatches:10,minimumVenueMatches:10,shrinkMatches:5,recentMatches:5,recentWeight:0.15});
export function teamResults(matches,team){
 return sorted(matches.filter(m=>m.home===team||m.away===team)).map(m=>{
  const local=m.home===team,gf=local?m.homeGoals:m.awayGoals,ga=local?m.awayGoals:m.homeGoals;
  return {...m,team,opponent:local?m.away:m.home,venue:local?'home':'away',gf,ga,outcome:gf>ga?'V':gf<ga?'D':'E'};
 });
}
export function summarizeTeam(rows){
 const s=empty();
 for(const m of rows){
  s.played++;s[m.outcome==='V'?'wins':m.outcome==='D'?'losses':'draws']++;s.goalsFor+=m.gf;s.goalsAgainst+=m.ga;
 }
 return {...s,attack:s.played?s.goalsFor/s.played:null,conceded:s.played?s.goalsAgainst/s.played:null};
}
export function teamProfile(matches,team){
 const all=teamResults(matches,team),recent=all.slice(0,leagueModelPolicy.recentMatches);
 return {id:team,all:summarizeTeam(all),home:summarizeTeam(all.filter(m=>m.venue==='home')),away:summarizeTeam(all.filter(m=>m.venue==='away')),recent,recentSummary:summarizeTeam(recent)};
}
// Validate the independent complete league archive atomically against the preserved official table
// and every UC fixture. A missing or conflicting record blocks the enhanced model rather than
// silently reducing the denominator. Only performed at review time, not at historical cutoffs.
export function validateLeagueArchive(data=leagueHistoryData,calendar=historyData.calendar,now=Date.now()){
 if(!data||data.season!==calendar?.season||data.competitionId!=='liga-primera'||!validDay(data.checkedOn)||data.checkedOn>chileDay(now)||
  !officialSportSource(data.source)||!officialSportSource(data.tableSource)||!Array.isArray(data.teams)||!Array.isArray(data.fixtures))return false;
 const table=standingsFor(calendar,'liga-primera',now).tables.find(t=>t.coverage==='complete'&&t.source===data.tableSource&&t.asOf<=data.checkedOn);
 if(!table)return false;
 const teams=new Set(data.teams),n=teams.size,rounds=2*(n-1),matches=data.fixtures;
 if(n<10||n!==data.teams.length||n!==table.rows.length||!table.rows.every(r=>teams.has(r.team))||matches.length!==n*(n-1))return false;
 const ids=new Set(),pairs=new Set(),teamRounds=new Set(),teamDates=new Set();
 for(const m of matches){
  if(!m||!teams.has(m.home)||!teams.has(m.away)||m.home===m.away||!Number.isSafeInteger(m.round)||m.round<1||m.round>rounds||
   !validDay(m.date)||!m.date.startsWith(String(data.season)+'-')||m.date>table.asOf||!count(m.homeGoals)||!count(m.awayGoals))return false;
  const prefix=data.season+'-liga-primera-f'+String(m.round).padStart(2,'0');
  const expectedId=[m.home,m.away].includes('uc')?prefix:prefix+'-'+m.home+'-'+m.away;
  if(m.id!==expectedId||ids.has(m.id))return false;
  const pair=m.home+':'+m.away,homeRound=m.home+':'+m.round,awayRound=m.away+':'+m.round,hd=m.home+':'+m.date,ad=m.away+':'+m.date;
  if(pairs.has(pair)||teamRounds.has(homeRound)||teamRounds.has(awayRound)||teamDates.has(hd)||teamDates.has(ad))return false;
  ids.add(m.id);pairs.add(pair);teamRounds.add(homeRound);teamRounds.add(awayRound);teamDates.add(hd);teamDates.add(ad);
 }
 for(const row of table.rows){
  const profile=teamProfile(matches,row.team),s=profile.all;
  const ga=count(row.goalsAgainst)?row.goalsAgainst:Number.isSafeInteger(row.goalDifference)&&count(row.goalsFor)?row.goalsFor-row.goalDifference:null;
  if(!count(ga)||profile.home.played!==n-1||profile.away.played!==n-1||!keys.every(k=>s[k]===(k==='goalsAgainst'?ga:row[k]))||
   (Number.isSafeInteger(row.goalDifference)&&s.goalsFor-s.goalsAgainst!==row.goalDifference))return false;
 }
 const uc=resultsFor(calendar,'liga-primera',now),byId=new Map(matches.map(m=>[m.id,m]));
 if(uc.length!==rounds)return false;
 for(const m of uc){
  const record=byId.get(m.id);
  if(!record||record.home!==m.home||record.away!==m.away||record.date!==playedDay(m)||record.homeGoals!==m.result.homeGoals||record.awayGoals!==m.result.awayGoals)return false;
 }
 return true;
}
export function verifiedLeagueArchive(now=Date.now(),calendar=historyData.calendar){
 return validateLeagueArchive(leagueHistoryData,calendar,now)?leagueHistoryData:null;
}
export function leagueSnapshot(data,cutoff){
 if(!data||!validDay(cutoff))return [];
 // Strict date cutoff: do not use any result from the target match day (including earlier kickoffs).
 return data.fixtures.filter(m=>m.date<cutoff);
}
function leagueMeans(matches){
 if(!matches.length)return null;
 const goals=matches.reduce((n,m)=>({home:n.home+m.homeGoals,away:n.away+m.awayGoals}),{home:0,away:0});
 return {home:goals.home/matches.length,away:goals.away/matches.length,overall:(goals.home+goals.away)/(2*matches.length)};
}
function venueRate(profile,venue,field){
 const v=profile[venue],p=leagueModelPolicy,metric=field==='attack'?'goalsFor':'goalsAgainst';
 const regularized=(v[metric]+p.shrinkMatches*profile.all[field])/(v.played+p.shrinkMatches);
 return (1-p.recentWeight)*regularized+p.recentWeight*profile.recentSummary[field];
}
function predict(lambda){
 const probabilities=poissonOutcomes(lambda.home,lambda.away);
 return probabilities?{lambda,probabilities,rounded:roundedProbabilities(probabilities)}:null;
}
// The "base" reproduces V7.8 from the designated reference team's perspective,
// generalized to the nominal home team for league-wide evaluation.
export function modelsForMatch(matches,home,away,referenceTeam=home){
 if(!home||!away||home===away)return null;
 const means=leagueMeans(matches),h=teamProfile(matches,home),a=teamProfile(matches,away),p=leagueModelPolicy;
 if(!means||[means.home,means.away,means.overall].some(v=>v<=0)||matches.length<p.minimumLeagueMatches||
  h.all.played<p.minimumTeamMatches||a.all.played<p.minimumTeamMatches||h.home.played<p.minimumVenueMatches||a.away.played<p.minimumVenueMatches||
  h.recent.length!==p.recentMatches||a.recent.length!==p.recentMatches||![home,away].includes(referenceTeam))return null;
 const base=referenceTeam===home?
  {home:h.home.attack*a.all.conceded/means.overall,away:a.all.attack*h.home.conceded/means.overall}:
  {home:h.all.attack*a.away.conceded/means.overall,away:a.away.attack*h.all.conceded/means.overall};
 const enhanced={home:venueRate(h,'home','attack')*venueRate(a,'away','conceded')/means.home,
  away:venueRate(a,'away','attack')*venueRate(h,'home','conceded')/means.away};
 const results={base:predict(base),enhanced:predict(enhanced)};
 if(!results.base||!results.enhanced)return null;
 const frequencies={win:0,draw:0,loss:0};
 for(const m of matches)frequencies[m.homeGoals>m.awayGoals?'win':m.homeGoals===m.awayGoals?'draw':'loss']++;
 for(const k of Object.keys(frequencies))frequencies[k]/=matches.length;
 return {...results,frequencies,home:h,away:a,means,trainingMatches:matches.length};
}
export function forecastWithLeague(data,match,day,referenceTeam='uc'){
 if(!data||!match||!day||!data.teams.includes(match.home)||!data.teams.includes(match.away))return null;
 const year=Number(day.slice(0,4));
 if(![year,year-1].includes(data.season))return null;
 const prefix=leagueSnapshot(data,day),predictions=modelsForMatch(prefix,match.home,match.away,referenceTeam);
 if(!predictions)return null;
 return {...predictions,year:String(data.season),source:data.source,cutoff:day};
}
export function ucOrientation(prediction,match){
 if(!prediction||![match.home,match.away].includes('uc'))return null;
 const local=match.home==='uc',p=prediction.probabilities;
 const probabilities=local?p:{win:p.loss,draw:p.draw,loss:p.win};
 return {lambda:{uc:local?prediction.lambda.home:prediction.lambda.away,rival:local?prediction.lambda.away:prediction.lambda.home},probabilities,rounded:roundedProbabilities(probabilities)};
}
const outcomes=['win','draw','loss'];
function scorePrediction(p,actual){
 const max=Math.max(...outcomes.map(k=>p[k]));
 // Ties receive fractional credit, avoiding arbitrary selection by outcome order.
 const leaders=outcomes.filter(k=>Math.abs(p[k]-max)<1e-12);
 return {hit:leaders.includes(actual)?1/leaders.length:0,brier:outcomes.reduce((n,k)=>n+(p[k]-(k===actual?1:0))**2,0),logLoss:-Math.log(Math.max(1e-15,p[actual]))};
}
function aggregateEvaluation(rows){
 const summary={};
 for(const model of ['base','enhanced','frequencies']){
  const evaluations=rows.map(r=>scorePrediction(r[model],r.actual));
  summary[model]=evaluations.length?{accuracy:evaluations.reduce((n,e)=>n+e.hit,0)/evaluations.length,brier:evaluations.reduce((n,e)=>n+e.brier,0)/evaluations.length,logLoss:evaluations.reduce((n,e)=>n+e.logLoss,0)/evaluations.length}:null;
 }
 return {count:rows.length,summary};
}
export function backtestLeague(data){
 if(!data)return null;
 const rows=[];
 for(const match of [...data.fixtures].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id))){
  const prefix=leagueSnapshot(data,match.date);
  // For a UC fixture, preserve the UC reference even on visits. Others use the home team.
  const referenceTeam=[match.home,match.away].includes('uc')?'uc':match.home;
  const predicted=modelsForMatch(prefix,match.home,match.away,referenceTeam);
  if(!predicted)continue;
  const actual=match.homeGoals>match.awayGoals?'win':match.homeGoals===match.awayGoals?'draw':'loss';
  rows.push({match,actual,trainingMatches:predicted.trainingMatches,base:predicted.base.probabilities,enhanced:predicted.enhanced.probabilities,frequencies:predicted.frequencies});
 }
 const uc=rows.filter(r=>[r.match.home,r.match.away].includes('uc'));
 return {year:String(data.season),source:data.source,total:data.fixtures.length,start:rows[0]?.match.date||null,end:rows.at(-1)?.match.date||null,
  ...aggregateEvaluation(rows),uc:aggregateEvaluation(uc),rows,ucRows:uc};
}
