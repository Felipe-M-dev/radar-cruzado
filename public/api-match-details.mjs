import {apiMatchDetails} from './api-match-details-data.mjs';
import {apiFootballArchive as archive} from './api-football-data.mjs';

export const detailMetrics={played:'PJ',starts:'Tit.',goals:'Goles',assists:'Asist.',minutes:'Min.',shots:'Remates',shotsOn:'Al arco',passes:'Pases',keyPasses:'Pases clave',tackles:'Entradas',interceptions:'Intercepciones',saves:'Atajadas',yellow:'TA',red:'TR',goals90:'G/90'};
export const teamMetrics={shots:'Remates',shotsOn:'Al arco',possession:'Posesión',passes:'Pases',accuratePasses:'Pases precisos',corners:'Córners',fouls:'Faltas',saves:'Atajadas',offsides:'Fuera de juego'};
export function detailedFixtures(comp='all',data=apiMatchDetails,reference=archive){
 const byId=new Map(reference.matches.map(m=>[m.id,m]));
 return data.matches.map(m=>({...m,fixture:byId.get(m.id)})).filter(m=>m.fixture&&(comp==='all'||String(m.fixture.competition)===String(comp))).sort((a,b)=>b.fixture.date.localeCompare(a.fixture.date)||b.id-a.id);
}
const sumMetric=(rows,key)=>{
 let known=0,value=0;
 for(const p of rows){
   const v=p.metrics[key];
   if(Number.isInteger(v)&&v>=0){known++;value+=v}
   else if(key==='assists')value+=p.assistEvents;
 }
 return {value:known===rows.length||value>0?value:null,known,total:rows.length,complete:known===rows.length};
};
const exact=(value,total)=>({value,known:total,total,complete:true});
export function detailedPlayers(matches,data=apiMatchDetails){
 const groups=new Map();
 for(const m of matches)for(const p of m.players){
   if(!groups.has(p.id))groups.set(p.id,[]);
   groups.get(p.id).push(p);
 }
 const names=new Map(data.players.map(p=>[p.id,p.name]));
 return [...groups].map(([id,all])=>{
   const played=all.filter(p=>p.played);
   const metrics={played:exact(played.length,matches.length),starts:exact(played.filter(p=>p.started).length,matches.length),goals:exact(played.reduce((n,p)=>n+p.goals,0),played.length)};
   for(const k of ['assists','minutes','shots','shotsOn','passes','keyPasses','tackles','interceptions','saves','yellow','red'])metrics[k]=sumMetric(played,k);
   const min=metrics.minutes;
   metrics.goals90={value:min.complete&&min.value>=450?90*metrics.goals.value/min.value:null,complete:min.complete&&min.value>=450,known:min.known,total:min.total};
   return {id,name:names.get(id)||String(id),metrics,bench:all.length-played.length};
 });
}
export function sortDetailedPlayers(rows,key){
 return rows.slice().sort((a,b)=>{
   const x=a.metrics[key],y=b.metrics[key];
   // Rank documented positives before zeros or unknown; no official rank is assigned.
   const group=m=>m.value==null?3:m.value===0?2:m.complete?0:1;
   return group(x)-group(y)||(y.value??0)-(x.value??0)||a.name.localeCompare(b.name,'es')||a.id-b.id;
 });
}
export function metricText(metric,key){
 if(metric.value==null)return '—';
 const value=key==='goals90'?metric.value.toLocaleString('es-CL',{minimumFractionDigits:2,maximumFractionDigits:2}):String(metric.value);
 return (metric.complete?'':'≥ ')+value;
}
export function collectiveSummary(matches,team=archive.team){
 return Object.fromEntries(Object.keys(teamMetrics).map(k=>{
   const values=matches.map(m=>m.teamStats[team]?.[k]).filter(v=>Number.isInteger(v));
   return [k,{value:values.length?values.reduce((a,b)=>a+b,0)/values.length:null,known:values.length,total:matches.length}];
 }));
}

// Compare only exact provider identities and complete match-derived metrics
// within the same league season. This is diagnostic, not a merge.
export function referenceDiscrepancies(data=apiMatchDetails,reference=archive){
 const totals=new Map(reference.players.map(p=>[p.id,p]));
 const rows=detailedPlayers(detailedFixtures('265',data,reference),data);
 return rows.filter(p=>p.metrics.played.value>0&&totals.has(p.id)).map(p=>{
   const old=totals.get(p.id).metrics;
   const differences=Object.keys(old).filter(k=>p.metrics[k]?.complete&&old[k]!=null&&old[k]!==p.metrics[k].value)
    .map(k=>({key:k,season:old[k],matches:p.metrics[k].value}));
   return {id:p.id,name:p.name,differences};
 }).filter(p=>p.differences.length);
}

// Grid coordinates are reference positions, not tracked player movements.
export function tacticalRows(lineup){
 const starters=lineup?.players?.filter(p=>p.started)??[];
 if(starters.length!==11||new Set(starters.map(p=>p.id)).size!==11||!/^\d+(?:-\d+)+$/.test(lineup.formation??''))return null;
 const sizes=[1,...lineup.formation.split('-').map(Number)];
 if(sizes.some(n=>n<1||n>5)||sizes.reduce((a,b)=>a+b,0)!==11)return null;
 const rows=sizes.map(()=>[]);
 for(const p of starters){
   if(typeof p.grid!=='string'||!/^\d+:\d+$/.test(p.grid))return null;
   const [r,c]=p.grid.split(':').map(Number);
   if(r<1||r>sizes.length||c<1||c>sizes[r-1]||rows[r-1].some(x=>x.column===c))return null;
   rows[r-1].push({player:p,column:c});
 }
 if(rows.some((row,i)=>row.length!==sizes[i]))return null;
 return rows.map(row=>row.sort((a,b)=>a.column-b.column).map(x=>x.player));
}
