// V10.3.4. Compare the recorded UC fixtures, never infer titles from provider tables.
import {UC,LEAGUE,historicalFixtures,historyBalance,scoredFixture} from './historical-archive.mjs';

const institutionalSource='https://cruzados.cl/wp-content/uploads/2023/05/Informe-de-Gestion-2022-Cruzados.pdf#page=52';
export const historicalHonours=Object.freeze([
 {year:2018,competition:LEAGUE,title:'Campeonato Nacional',source:institutionalSource},
 {year:2019,competition:LEAGUE,title:'Campeonato Nacional',source:institutionalSource},
 {year:2019,competition:527,title:'Supercopa de Chile',source:institutionalSource},
 {year:2020,competition:LEAGUE,title:'Campeonato Nacional',source:institutionalSource},
 {year:2020,competition:527,title:'Supercopa de Chile',source:institutionalSource},
 {year:2021,competition:LEAGUE,title:'Campeonato Nacional',source:institutionalSource},
 {year:2021,competition:527,title:'Supercopa de Chile',source:institutionalSource}
].map(Object.freeze));
export const regularLeague=m=>m.competition===LEAGUE&&/^regular season\s*-\s*\d+$/i.test(String(m.round??'').trim());
const uc=m=>m.home===UC||m.away===UC;
const ratio=(n,d)=>d>0?n/d:null;
export const winRate=b=>ratio(b.wins*100,b.played);
const scopeMatches=(m,scope)=>scope==='league'?regularLeague(m):scope==='all'||m.competition===Number(scope);

export function recordedStreaks(rows){
 const out={wins:0,unbeaten:0,losses:0};
 const ordered=rows.filter(m=>m.status?.short!=='CANC').map(m=>({m,time:Date.parse(m.date??'')}));
 // With an undated or simultaneous match, chronology cannot be established.
 if(ordered.some(x=>!Number.isFinite(x.time)))return null;
 ordered.sort((a,b)=>a.time-b.time);
 if(ordered.some((x,i)=>i&&x.time===ordered[i-1].time))return null;
 let w=0,u=0,l=0,known=0;
 for(const {m} of ordered){
   if(!scoredFixture(m)){w=u=l=0;continue}
   known++;
   const result=historyBalance([m],UC);
   w=result.wins?w+1:0;u=result.losses?0:u+1;l=result.losses?l+1:0;
   out.wins=Math.max(out.wins,w);out.unbeaten=Math.max(out.unbeaten,u);out.losses=Math.max(out.losses,l);
 }
 return known?out:null;
}
function leagueTable(season,regular,conflicts){
 if(!season)return {state:'missing'};
 const state=season.standingsState;
 if(state!=='reconciled')return {state:state==='partial-snapshot'?'partial-snapshot':state==='review'?'review':'unavailable'};
 const rows=(season.standings??[]).flat().filter(t=>t.team?.id===UC);
 if(rows.length!==1)return {state:'unavailable'};
 const t=rows[0],b=historyBalance(regular,UC),a=t.all;
 if(conflicts||!b.played||regular.some(m=>!scoredFixture(m)&&m.status?.short!=='CANC')||
   b.played!==a?.played||b.wins!==a.win||b.draws!==a.draw||b.losses!==a.lose||b.gf!==a.goals?.for||b.ga!==a.goals?.against||
   !Number.isInteger(t.rank)||t.rank<1||!Number.isInteger(t.points))return {state:'review'};
 return {state:'reconciled',rank:t.rank,points:t.points};
}

export function compareHistoricalSeasons(seasons,years,scope='league'){
 const byYear=new Map(seasons.map(s=>[s.season,s]));
 const {rows,conflicts}=historicalFixtures(seasons);
 // The generic fixture merge does not compare season or round. Reject ambiguous
 // attribution here rather than silently assigning a match to the first year.
 const versions=new Map(),bad=new Set(conflicts);
 for(const s of seasons)for(const m of s.fixtures){
   const version=JSON.stringify([s.season,m.season??s.season,m.round]);
   if((versions.has(m.id)&&versions.get(m.id)!==version)||(m.season!=null&&m.season!==s.season))bad.add(m.id);
   versions.set(m.id,version);
 }
 const valid=rows.filter(m=>!bad.has(m.id)&&uc(m));
 const competitions=[...new Set(valid.map(m=>m.competition))];
 const result=[...new Set(years)].sort((a,b)=>b-a).map(year=>{
   const s=byYear.get(year);if(!s)return {year,available:false,table:{state:'missing'}};
   const all=valid.filter(m=>m.season===year),selected=all.filter(m=>scopeMatches(m,scope)),regular=all.filter(regularLeague);
   const rejected=predicate=>new Set(s.fixtures.filter(m=>uc(m)&&bad.has(m.id)&&predicate(m)).map(m=>m.id)).size;
   const conflictCount=rejected(m=>scopeMatches(m,scope)),balance=historyBalance(selected,UC);
   return {year,available:true,listed:selected.length,unscored:selected.length-balance.played,conflictCount,
     competitions:[...new Set(selected.map(m=>m.competition))],
     otherLeague:all.filter(m=>m.competition===LEAGUE&&!regularLeague(m)).length,
     excludedCompetitions:s.coverage?.excludedCompetitions??[],
     ...balance,winRate:winRate(balance),gfRate:ratio(balance.gf,balance.played),gaRate:ratio(balance.ga,balance.played),
     home:historyBalance(selected.filter(m=>m.home===UC),UC),away:historyBalance(selected.filter(m=>m.away===UC),UC),
     streaks:conflictCount?null:recordedStreaks(selected),table:leagueTable(s,regular,rejected(regularLeague))};
 });
 return {rows:result,competitions,conflicts:[...bad]};
}
