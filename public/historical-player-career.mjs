import {historicalFixtures} from './historical-archive.mjs';

// Totals within the local archive, never an assertion about a player's whole career.
export const careerMetrics=Object.freeze({
 played:{label:'Partidos',path:['games','appearences']},
 starts:{label:'Titularidades',path:['games','lineups']},
 minutes:{label:'Minutos',path:['games','minutes']},
 goals:{label:'Goles',path:['goals','total']},
 assists:{label:'Asistencias',path:['goals','assists']},
 yellow:{label:'Amarillas',path:['cards','yellow']},
 red:{label:'Rojas',path:['cards','red']}
});
const validId=v=>Number.isSafeInteger(v)&&v>0;
const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const emptyValues=()=>Object.fromEntries(Object.keys(careerMetrics).map(k=>[k,null]));
const metrics=v=>Object.fromEntries(Object.entries(careerMetrics).map(([k,{path:[g,f]}])=>[k,count(v?.[g]?.[f])]));
export function careerYears(archiveYears,catalogYears,contextYear){
 const all=[...new Set(archiveYears.filter(Number.isInteger))].sort((a,b)=>b-a);
 const known=Array.isArray(catalogYears)?catalogYears.filter(y=>all.includes(y)):[];
 if(!known.length)return all;
 return all.filter(y=>known.includes(y)||y===contextYear);
}
const scopeKey=(season,team,competition)=>[season,team,competition].join(':');
// Bounds are evidence from the same archive, not independently certified totals.
export function careerFixtureBounds(archives){
 const bounds=new Map(),years=new Set();
 for(const d of archives){
   if(!Number.isInteger(d?.season)||!Array.isArray(d.fixtures))continue;
   const {rows,conflicts}=historicalFixtures([d]);if(conflicts.length)continue;
   years.add(d.season);
   for(const m of rows){
     if(m.played!==true||!['FT','AET','PEN'].includes(m.status?.short))continue;
     for(const [team,side] of [[m.home,'home'],[m.away,'away']]){
       if(!validId(team)||!validId(m.competition))continue;
       const key=scopeKey(d.season,team,m.competition),b=bounds.get(key)||{season:d.season,team,competition:m.competition,played:0,goals:0,goalsKnown:0};
       b.played++;const goals=count(m.goals?.[side]);if(goals!=null){b.goals+=goals;b.goalsKnown++}bounds.set(key,b);
     }
   }
 }
 return {bounds,years};
}
export function auditCareerRow(row,season,calendar){
 const unique=row.variants?.length===1,values=unique?metrics(row.variants[0]?.metrics):emptyValues();
 let review=unique?null:'Variantes contradictorias';
 if(unique&&calendar){
   const b=calendar.bounds.get(scopeKey(season,row.team,row.competition));
   if(!calendar.years.has(season))review='Calendario no disponible para contraste';
   else if(!b)review='Sin partidos finalizados del equipo en el archivo';
   else if(values.played!=null&&values.played>b.played)review=values.played+' PJ informados / '+b.played+' partidos finalizados del equipo';
   else if(values.starts!=null&&values.played!=null&&values.starts>values.played)review='Titularidades superiores a partidos informados';
   else if(values.goals!=null&&b.goalsKnown===b.played&&values.goals>b.goals)review=values.goals+' goles informados / '+b.goals+' goles del equipo';
 }
 return {season,team:row.team,competition:row.competition,values:review?emptyValues():values,conflict:!unique,review};
}
export function buildPlayerCareer(playerId,archives,requestedYears,fixtureArchives=null){
 const expected=[...new Set(requestedYears)].sort((a,b)=>b-a),loaded=new Set(),byKey=new Map();
 const calendar=fixtureArchives===null?null:careerFixtureBounds(fixtureArchives),populated=new Set();
 if(!validId(playerId))return {rows:[],requestedYears:expected,loadedYears:[],missingYears:expected,missingCalendars:[],gaps:[]};
 for(const data of archives){
   if(!expected.includes(data?.season)||!Array.isArray(data.rows))continue;
   loaded.add(data.season);
   for(const r of data.rows){
     if(!validId(r.team)||!validId(r.competition))continue;
     const key=scopeKey(data.season,r.team,r.competition);populated.add(key);
     if(r.player!==playerId)continue;
     const record=auditCareerRow(r,data.season,calendar);
     const prior=byKey.get(key);
     // Multiple observations are never added. Contradictory variants are excluded entirely.
     if(prior){
       if(prior.conflict||record.conflict||JSON.stringify(prior.values)!==JSON.stringify(record.values)||prior.review!==record.review)byKey.set(key,{...record,values:emptyValues(),conflict:true,review:'Observaciones contradictorias'});
     }else byKey.set(key,record);
   }
 }
 const rows=[...byKey.values()].sort((a,b)=>b.season-a.season||a.team-b.team||a.competition-b.competition);
 const clubs=new Set(rows.map(r=>r.season+':'+r.team));
 // A whole missing team/competition block means no inference of zero appearances.
 const gaps=calendar?[...calendar.bounds.values()].filter(b=>clubs.has(b.season+':'+b.team)&&!populated.has(scopeKey(b.season,b.team,b.competition))):[];
 return {rows,requestedYears:expected,loadedYears:expected.filter(y=>loaded.has(y)),missingYears:expected.filter(y=>!loaded.has(y)),missingCalendars:calendar?expected.filter(y=>!calendar.years.has(y)):[],gaps};
}
export function filterCareer(rows,team='all',competition='all'){
 return rows.filter(r=>(team==='all'||r.team===Number(team))&&(competition==='all'||r.competition===Number(competition)));
}
export function careerTotals(rows,{coverageComplete=true}={}){
 return Object.fromEntries(Object.keys(careerMetrics).map(key=>{
   const values=rows.map(r=>r.values[key]).filter(v=>v!=null);
   return [key,{value:values.length?values.reduce((a,b)=>a+b,0):null,known:values.length,total:rows.length,complete:coverageComplete&&rows.length>0&&values.length===rows.length}];
 }));
}
export function careerMetricText(metric){
 if(metric.value==null)return '—';
 return (metric.complete?'':'≥ ')+metric.value.toLocaleString('es-CL');
}
export function careerBySeason(rows,years,missingYears=[],gaps=[]){
 return [...new Set(years)].sort((a,b)=>b-a).map(season=>{
   const list=rows.filter(r=>r.season===season),missing=missingYears.includes(season);
   return {season,missing,rows:list,teams:[...new Set(list.map(r=>r.team))],metrics:careerTotals(list,{coverageComplete:!missing&&!gaps.some(g=>g.season===season)})};
 });
}
