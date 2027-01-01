// Derived archive only: one result per team and compatible, scored fixture.
import {UC,scoredFixture} from './historical-archive.mjs';
import {regularLeague} from './historical-season-comparison.mjs';
export const normalizeCoachName=v=>String(v??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const positive=v=>Number.isSafeInteger(v)&&v>0;
const empty=()=>({played:0,wins:0,draws:0,losses:0,gf:0,ga:0,clean:0,formations:0});
const scope=(m,team,{year='all',club='all',competition='all'}={})=>(year==='all'||m.season===Number(year))&&(club==='all'||team===Number(club))&&(competition==='all'||(competition==='league'?regularLeague(m):m.competition===Number(competition)));
export const coachNameMatches=(c,q)=>{
 const tokens=normalizeCoachName(q).split(' ').filter(Boolean);
 return [c.name,...(c.aliases??[])].some(n=>tokens.every(t=>normalizeCoachName(n).includes(t)));
};
export function resolveCoach(data,id){return data.coaches.find(c=>c.id===Number(id)||c.sourceIds?.includes(Number(id)))??null}
export function coachObservations(data,filter={}){
 const rows=[],known=new Set(data.coaches.map(c=>c.id));
 let teamMatches=0,assigned=0;
 for(const m of data.matches){
   if(!scoredFixture(m))continue;
   const lines=m.assignments??[];
   for(const team of [m.home,m.away]){
     if(!scope(m,team,filter))continue;
     teamMatches++;
     const matches=lines.filter(a=>a.team===team&&known.has(a.coach));
     if(matches.length!==1||lines.filter(a=>a.coach===matches[0].coach).length!==1)continue;
     const a=matches[0],home=team===m.home,gf=home?m.goals.home:m.goals.away,ga=home?m.goals.away:m.goals.home;
     rows.push({match:m,team,rival:home?m.away:m.home,coach:a.coach,sourceId:a.sourceId,formation:a.formation,home,gf,ga,result:gf>ga?'V':gf===ga?'E':'D'});
     assigned++;
   }
 }
 return {rows,teamMatches,assigned};
}
export function coachBalance(rows){
 const s=empty();
 for(const r of rows){s.played++;s.gf+=r.gf;s.ga+=r.ga;s[r.result==='V'?'wins':r.result==='E'?'draws':'losses']++;s.clean+=Number(r.ga===0);s.formations+=Number(!!r.formation)}
 return {...s,winRate:s.played?s.wins/s.played*100:null,pointsRate:s.played?(3*s.wins+s.draws)/(3*s.played)*100:null,gfRate:s.played?s.gf/s.played:null,gaRate:s.played?s.ga/s.played:null};
}
export function coachGroups(rows,key){
 const groups=new Map();
 for(const r of rows){const k=key(r);if(k==null)continue;const group=groups.get(k)??[];group.push(r);groups.set(k,group)}
 return [...groups].map(([key,items])=>({key,...coachBalance(items),rows:items})).sort((a,b)=>b.played-a.played||String(a.key).localeCompare(String(b.key),'es'));
}
export function coachDirectory(data,filter={},query='',sort='played'){
 const observation=coachObservations(data,filter),counts=coachGroups(observation.rows,r=>r.coach);
 const list=counts.map(r=>({...r,coach:resolveCoach(data,r.key)})).filter(r=>r.coach&&coachNameMatches(r.coach,query));
 const compare=sort==='name'?(a,b)=>a.coach.name.localeCompare(b.coach.name,'es'):
   (a,b)=>(b[sort]??-1)-(a[sort]??-1)||b.played-a.played||a.coach.name.localeCompare(b.coach.name,'es');
 return {...observation,list:list.sort(compare)};
}
export function coachProfile(data,id,filter={}){
 const coach=resolveCoach(data,id),rows=coach?coachObservations(data,filter).rows.filter(r=>r.coach===coach.id):[];
 return {coach,rows,balance:coachBalance(rows),seasons:coachGroups(rows,r=>r.match.season).sort((a,b)=>b.key-a.key),
   clubs:coachGroups(rows,r=>r.team),competitions:coachGroups(rows,r=>r.match.competition),formations:coachGroups(rows,r=>r.formation),
   homeAway:coachGroups(rows,r=>r.home?'Local':'Visita')};
}
export function coachFilterOptions(data){
 return {years:data.years,teams:[...new Set(data.matches.flatMap(m=>[m.home,m.away]))].filter(positive),
   competitions:[...new Set(data.matches.map(m=>m.competition))].filter(positive)};
}
export const initialCoachState=()=>({mode:'directory',year:'all',club:String(UC),competition:'all',query:'',sort:'played',page:1,a:null,b:null});
