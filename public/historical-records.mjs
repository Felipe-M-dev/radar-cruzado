// Historical observations from the normalized local archive. No official
// career totals, no inferred goals, no joins of identities by name.
import {UC,LEAGUE,historyBalance,historicalFixtures,scoredFixture} from './historical-archive.mjs';
import {regularLeague,winRate} from './historical-season-comparison.mjs';
const positive=n=>Number.isSafeInteger(n)&&n>0;
const uc=m=>m.home===UC||m.away===UC;
const count=v=>Number.isSafeInteger(v)&&v>=0;
const signature=m=>JSON.stringify([m.id,m.season,m.home,m.away,m.competition,m.round,m.date,m.played,m.status?.short,m.goals?.home,m.goals?.away]);
const hasId=p=>positive(p?.id);
const eventKey=e=>JSON.stringify([e.type,e.detail,e.team?.id,hasId(e.player)?e.player.id:e.player?.name,hasId(e.assist)?e.assist.id:e.assist?.name,e.time?.elapsed,e.time?.extra]);
const uniqueEvents=events=>[...new Map(events.map(e=>[eventKey(e),e])).values()];
function matchingDetail(m,d){return d?.match&&signature(m)===signature(d.match)}
function goalEvents(m,events){
 const goals=events.filter(e=>e.type==='Goal'&&['Normal Goal','Penalty','Own Goal'].includes(e.detail));
 const totals=list=>[list.filter(e=>e.team?.id===m.home).length,list.filter(e=>e.team?.id===m.away).length];
 const matches=list=>list.every(e=>[m.home,m.away].includes(e.team?.id))&&totals(list).every((n,i)=>n===[m.goals.home,m.goals.away][i]);
 if(matches(goals))return goals; // provider usually omits shootouts entirely
 // Some PEN fixtures contain an appended shootout at 120 + kick number.
 // Only discard that block if it reconciles with the recorded shootout AND
 // the remaining goals reconcile with the match score.
 if(m.status?.short==='PEN'){
   const kicks=goals.filter(e=>e.detail==='Penalty'&&e.time?.elapsed===120&&e.time?.extra>0);
   const rest=goals.filter(e=>!kicks.includes(e));
   const p=m.score?.penalty;
   if(count(p?.home)&&count(p?.away)&&kicks.every(e=>[m.home,m.away].includes(e.team?.id))&&totals(kicks).every((n,i)=>n===[p.home,p.away][i])&&matches(rest))return rest;
 }
 return null;
}
export function extractMatchRecords(m,d){
 const empty={coach:null,players:[],goalEvents:false,appearanceEvidence:false,unattributed:scoredFixture(m)?(m.home===UC?m.goals.home:m.goals.away):0,ownGoalsFor:0,detailMatched:false};
 if(!scoredFixture(m)||!matchingDetail(m,d))return empty;
 const lines=(d.lineups??[]).filter(l=>l.team===UC),line=lines.length===1?lines[0]:null;
 const coach=positive(line?.coach?.id)&&line.coach.name?{id:line.coach.id,name:line.coach.name}:null;
 const starters=line?.startXI??[],subs=line?.substitutes??[];
 const roster=[...starters,...subs],ids=roster.filter(hasId).map(p=>p.id);
 // Reject ambiguous IDs rather than counting the same player twice.
 const known=new Set(ids.filter(id=>ids.indexOf(id)===ids.lastIndexOf(id)));
 const appearances=new Set(starters.filter(p=>known.has(p.id)).map(p=>p.id));
 const events=uniqueEvents(d.events??[]);
 const bench=new Set(subs.filter(p=>known.has(p.id)).map(p=>p.id));
 for(const e of events)if(e.team?.id===UC&&e.type==='subst'&&bench.has(e.assist?.id)&&known.has(e.player?.id)&&appearances.has(e.player.id)&&e.assist.id!==e.player.id)appearances.add(e.assist.id);
 // Positive minutes corroborate an appearance only for a unique same-team
 // roster identity. Unknown or mismatched statistics IDs do not get merged.
 const stats=(d.playerStatistics??[]).filter(b=>b.team===UC);
 if(stats.length===1){
   const ps=stats[0].players??[];
   for(const p of ps)if(known.has(p.player?.id)&&ps.filter(q=>q.player?.id===p.player.id).length===1&&p.statistics?.length===1&&count(p.statistics[0].games?.minutes)&&p.statistics[0].games.minutes>0)appearances.add(p.player.id);
 }
 const individual=new Map([...appearances].map(id=>[id,{id,pj:1,g:0,a:0}]));
 const goalList=goalEvents(m,events);
 let unattributed=empty.unattributed,ownGoalsFor=0;
 if(goalList){
   for(const e of goalList.filter(e=>e.team?.id===UC)){
     if(e.detail==='Own Goal'){ownGoalsFor++;unattributed--;continue}
     const id=e.player?.id;
     if(!known.has(id))continue;
     // A scoring event is match participation evidence even if a substitution
     // is missing; no player can be credited without the exact roster ID.
     if(!individual.has(id))individual.set(id,{id,pj:1,g:0,a:0});
     individual.get(id).g++;unattributed--;
     const aid=e.assist?.id;
     if(e.detail==='Normal Goal'&&aid!==id&&known.has(aid)){
       if(!individual.has(aid))individual.set(aid,{id:aid,pj:1,g:0,a:0});
       individual.get(aid).a++;
     }
   }
 }
 return {coach,players:[...individual.values()].sort((a,b)=>a.id-b.id),goalEvents:goalList!==null,appearanceEvidence:starters.length===11&&starters.every(p=>known.has(p.id)),unattributed,ownGoalsFor,detailMatched:true};
}
export function buildRecordsArchive(seasons,readDetail){
 const {rows,conflicts}=historicalFixtures(seasons),seen=new Map(),bad=new Set(conflicts);
 for(const s of seasons)for(const m of s.fixtures){
   const sig=signature({...m,season:m.season??s.season});
   if((seen.has(m.id)&&seen.get(m.id)!==sig)||(m.season!=null&&m.season!==s.season))bad.add(m.id);
   seen.set(m.id,sig);
 }
 const records=rows.filter(m=>uc(m)&&!bad.has(m.id)).map(m=>{
   const {id,season,home,away,competition,round,date,status,played,goals,venue,detail,score}=m;
   return {id,season,home,away,competition,round,date,status:{short:status?.short},played,goals,venue,detail:!!detail,penalty:score?.penalty??null,
     ...(scoredFixture(m)?extractMatchRecords(m,detail?readDetail(m):null):{})};
 });
 return {schemaVersion:1,years:seasons.map(s=>s.season).sort((a,b)=>b-a),conflicts:[...bad].filter(id=>seasons.some(s=>s.fixtures.some(m=>m.id===id&&uc(m)))).sort((a,b)=>a-b),records,
   exclusions:seasons.map(s=>({year:s.season,competitions:s.coverage?.excludedCompetitions??[]}))};
}
export const recordsScope=(m,year,competition)=>(year==='all'||m.season===Number(year))&&(competition==='all'||(competition==='league'?regularLeague(m):m.competition===Number(competition)));
const normalize=s=>String(s??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function venueAlias(v){const name=normalize(v?.name).replace(/^estadio /,'');let city=normalize(v?.city);if(city==='santiago de chile')city='santiago';return name&&city?name+'|'+city:null}
function venueGroups(all){
 const aliases=new Map();
 for(const m of all){const v=m.venue,k=venueAlias(v);if(k&&positive(v?.id)){const ids=aliases.get(k)??new Set();ids.add(v.id);aliases.set(k,ids)}}
 return v=>{
   if(!v?.name)return null;
   const alias=venueAlias(v),ids=aliases.get(alias);
   // Join ID-less rows only with an unambiguous exact normalized name AND city.
   const id=positive(v.id)?v.id:ids?.size===1?[...ids][0]:null;
   if(!id&&!alias)return null;
   return {key:id?'id:'+id:'name:'+alias,name:v.name,city:v.city??''};
 };
}
const rate=b=>winRate(b);
function groups(rows,key){
 const grouped=new Map();
 for(const m of rows){const k=key(m);if(!k)continue;const entry=grouped.get(k.key)??{...k,matches:[]};entry.matches.push(m);grouped.set(k.key,entry)}
 return [...grouped.values()].map(({matches,...entry})=>({...entry,...historyBalance(matches,UC)})).sort((a,b)=>b.played-a.played||b.wins-a.wins||String(a.key).localeCompare(String(b.key)));
}
function streakRecords(rows){
 const result={wins:null,unbeaten:null,losses:null,clean:null,scoring:null};
 for(const year of new Set(rows.map(m=>m.season))){
   const games=rows.filter(m=>m.season===year&&m.status?.short!=='CANC').map(m=>({m,time:Date.parse(m.date??'')})).sort((a,b)=>a.time-b.time);
   if(games.some((v,i)=>!Number.isFinite(v.time)||(i&&games[i-1].time===v.time)))continue;
   const runs={};
   for(const {m} of games){
     const b=scoredFixture(m)?historyBalance([m],UC):null;
     const checks={wins:b?.wins,unbeaten:b&&!b.losses,losses:b?.losses,clean:b&&b.ga===0,scoring:b&&b.gf>0};
     for(const k of Object.keys(result)){
       if(!checks[k]){runs[k]=null;continue}
       const r=runs[k]??{count:0,first:m,last:m,year};r.count++;r.last=m;runs[k]=r;
       if(!result[k]||r.count>result[k].count)result[k]={...r};
     }
   }
 }
 return result;
}
export function historicalRecords(data,{year='all',competition='league',minRival=5}={}){
 const rows=data.records.filter(m=>recordsScope(m,year,competition)),games=rows.filter(scoredFixture);
 const balance=historyBalance(games,UC),byPlayer=new Map();
 const metrics={details:0,appearances:0,goals:0,coach:0,venue:0,unattributed:0,ownGoalsFor:0};
 const venueKey=venueGroups(data.records);
 for(const m of games){
   if(m.detailMatched)metrics.details++;if(m.appearanceEvidence)metrics.appearances++;if(m.goalEvents)metrics.goals++;
   if(m.coach)metrics.coach++;if(venueKey(m.venue))metrics.venue++;metrics.unattributed+=m.unattributed??(m.home===UC?m.goals.home:m.goals.away);metrics.ownGoalsFor+=m.ownGoalsFor??0;
   for(const p of m.players??[]){const r=byPlayer.get(p.id)??{id:p.id,pj:0,g:0,a:0,startsYears:new Set()};r.pj+=p.pj;r.g+=p.g;r.a+=p.a;r.startsYears.add(m.season);byPlayer.set(p.id,r)}
 }
 const players=[...byPlayer.values()].map(({startsYears,...r})=>({...r,years:[...startsYears].sort((a,b)=>b-a)}));
 const ranked=metric=>players.filter(p=>p[metric]>0).sort((a,b)=>b[metric]-a[metric]||a.id-b.id);
 const diff=m=>m.home===UC?m.goals.home-m.goals.away:m.goals.away-m.goals.home;
 const greatest=games.filter(m=>diff(m)>0).sort((a,b)=>diff(b)-diff(a)||String(b.date).localeCompare(String(a.date))||a.id-b.id);
 const worst=games.filter(m=>diff(m)<0).sort((a,b)=>diff(a)-diff(b)||String(b.date).localeCompare(String(a.date))||a.id-b.id);
 const rivals=groups(games,m=>{const id=m.home===UC?m.away:m.home;return positive(id)?{key:id}:null});
 const eligible=rivals.filter(r=>r.played>=minRival);
 const favourable=eligible.slice().sort((a,b)=>rate(b)-rate(a)||b.played-a.played||a.key-b.key);
 const difficult=eligible.slice().sort((a,b)=>rate(a)-rate(b)||b.played-a.played||a.key-b.key);
 return {rows,games,balance,metrics,players,ranked,greatest,worst,streaks:data.conflicts.length?{wins:null,unbeaten:null,losses:null,clean:null,scoring:null}:streakRecords(rows),rivals,favourable,difficult,
   coaches:groups(games,m=>m.coach?{key:m.coach.id,name:m.coach.name}:null),
   venues:groups(games,m=>venueKey(m.venue)),
   competitions:groups(games,m=>positive(m.competition)?{key:m.competition}:null)};
}
