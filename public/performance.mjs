import {resultsFor,resultSummary,unverifiedResultCount,playedDay} from './competition.mjs';
import {playerMatchMetrics,playerStatsFor} from './player-stats.mjs';
import {official} from './engine.mjs';

export const timelineMetrics=['minutes','goals','assists'];
export const comparisonMetrics=['matches','starts','minutes','goals','assists','yellow','red','cleanSheets','saves','goalsConceded'];
export const appearanceLabels={starter:'Titular',substitute:'Ingresó desde la banca',played:'Participó · titularidad sin dato',absent:'No jugó',unknown:'Participación sin dato'};
export function matchTimeline(player,scope){
 const points=scope.fixtures.slice().sort((a,b)=>playedDay(a).localeCompare(playedDay(b))||String(a.kickoff||'').localeCompare(String(b.kickoff||''))||a.id.localeCompare(b.id))
  .map(fixture=>({fixture,...playerMatchMetrics(player,scope,fixture.id)}));
 return {points,expected:scope.expected,missing:scope.missing||0,preseason:scope.preseason,available:scope.available};
}
export function timelineCoverage(timeline,metric){
 const known=timeline.points.filter(p=>p.metrics[metric]!==null&&p.metrics[metric]!==undefined).length;
 return {known,expected:timeline.expected,missing:timeline.missing};
}
// Use only verified results, split by declared home/away identity, not geography.
export function venuePerformance(data,competition='all',now=Date.now()){
 const results=resultsFor(data,competition,now),missing=unverifiedResultCount(data,competition,now);
 const selected=competition==='all'?Object.values(data.coverage||{}):[data.coverage?.[competition]];
 const summarize=matches=>{
  const s=resultSummary(matches),n=s.played;
  return {...s,winRate:n?Math.round(s.wins*1000/n)/10:null,goalsForRate:n?Math.round(s.goalsFor*100/n)/100:null,goalsAgainstRate:n?Math.round(s.goalsAgainst*100/n)/100:null};
 };
 return {local:summarize(results.filter(f=>f.home==='uc')),away:summarize(results.filter(f=>f.away==='uc')),total:results.length,missing,
  coverageComplete:selected.length>0&&selected.every(c=>c==='complete')&&missing===0};
}
// Two players must share the selected positional group; partial totals remain
// lower bounds, never a ranking or a substitute for a rate.
export function positionalComparison(a,b,scope,role,metric){
 if(!scope.available||!a||!b||a.id===b.id||role==='all'||!a.roles?.includes(role)||!b.roles?.includes(role)||!comparisonMetrics.includes(metric)||(['cleanSheets','saves','goalsConceded'].includes(metric)&&role!=='POR'))return null;
 const rows=[a,b].map(player=>({player,item:playerStatsFor(player,scope).metrics[metric]}));
 const bothComplete=rows.every(r=>r.item?.status==='complete');
 return {rows,bothComplete,preseason:scope.preseason,metric};
}

// Historical continuity is not a sporting-quality score. Only official
// current players with final, complete participation totals for the same
// prior league are comparable. Partial/unknown or pending transfers never
// produce a numerical adjustment. A small secondary weight cannot change
// the tactical priority class or a player's assignment.
export const continuityPolicy={minimumFixtures:12,threshold:0.5,maxAdjustment:10};
export function continuityEvidence(assigned,scope){
 const officialPlayers=assigned.filter(official);
 const historical=officialPlayers.map(player=>{
  const member=scope?.rosterIds?.has(player.id)===true;
  const item=member&&scope?.available?playerStatsFor(player,scope).metrics.matches:null;
  return {id:player.id,name:player.name,member,item};
 });
 const complete=historical.filter(r=>r.item?.status==='complete'&&r.item.known===scope.expected&&Number.isFinite(r.item.value)&&r.item.value>=0&&r.item.value<=scope.expected);
 const scopeValid=scope?.available&&!scope.preseason&&scope.competition==='liga-primera'&&scope.expected>=continuityPolicy.minimumFixtures&&scope.missing===0&&scope.calendar?.coverage?.['liga-primera']==='complete';
 const ready=Boolean(scopeValid&&assigned.length>0&&officialPlayers.length===assigned.length&&complete.length===assigned.length);
 const average=ready?complete.reduce((n,r)=>n+r.item.value,0)/(complete.length*scope.expected):null;
 const adjustment=ready?Math.round(continuityPolicy.maxAdjustment*Math.max(0,(continuityPolicy.threshold-average)/continuityPolicy.threshold)):0;
 return {year:scope?.year??null,competition:scope?.competition??null,expected:scope?.expected??0,assigned:assigned.length,official:officialPlayers.length,
  withData:historical.filter(r=>r.item?.value!==null&&r.item?.value!==undefined).length,complete:complete.length,ready,average,adjustment,players:historical};
}
