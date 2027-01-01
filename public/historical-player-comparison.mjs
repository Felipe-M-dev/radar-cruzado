// V10.6: audited additive season observations. This is a comparison of the
// available archive, not a certification of whole careers or scouting ratings.
import {careerMetrics,careerFixtureBounds,auditCareerRow} from './historical-player-career.mjs';
import {normalizeSearch} from './historical-search.mjs';

const extra={
 shots:{label:'Remates',path:['shots','total']},
 shotsOn:{label:'Remates al arco',path:['shots','on']},
 passes:{label:'Pases',path:['passes','total']},
 keyPasses:{label:'Pases clave',path:['passes','key']},
 tackles:{label:'Entradas',path:['tackles','total']},
 blocks:{label:'Bloqueos',path:['tackles','blocks']},
 interceptions:{label:'Intercepciones',path:['tackles','interceptions']},
 duels:{label:'Duelos',path:['duels','total']},
 duelsWon:{label:'Duelos ganados',path:['duels','won']},
 dribbles:{label:'Intentos de regate',path:['dribbles','attempts']},
 dribblesWon:{label:'Regates exitosos',path:['dribbles','success']},
 foulsDrawn:{label:'Faltas recibidas',path:['fouls','drawn']},
 foulsCommitted:{label:'Faltas cometidas',path:['fouls','committed']},
 saves:{label:'Atajadas',path:['goals','saves'],keeper:true},
 conceded:{label:'Goles recibidos',path:['goals','conceded'],keeper:true},
 penaltiesSaved:{label:'Penales atajados',path:['penalty','saved'],keeper:true}
};
export const comparisonMetrics=Object.freeze(Object.fromEntries(Object.entries({...careerMetrics,...extra}).map(([k,v])=>[k,{...v,rate:!['played','starts','minutes'].includes(k)}])));
export const comparisonGroups=Object.freeze({
 general:{label:'General',keys:['played','starts','minutes','goals','assists','yellow','red']},
 attack:{label:'Ataque',keys:['goals','assists','shots','shotsOn','keyPasses','dribbles','dribblesWon','foulsDrawn']},
 midfield:{label:'Distribución y mediocampo',keys:['passes','keyPasses','assists','duels','duelsWon','tackles','interceptions','dribblesWon']},
 defence:{label:'Defensa',keys:['tackles','interceptions','blocks','duels','duelsWon','foulsCommitted','yellow','red']},
 keeper:{label:'Portería',keys:['saves','conceded','penaltiesSaved','passes']}
});
export const positionName={Goalkeeper:'Arquero',Defender:'Defensa',Midfielder:'Volante',Attacker:'Delantero'};
export const positionGroup={Goalkeeper:'keeper',Defender:'defence',Midfielder:'midfield',Attacker:'attack'};
const position=v=>v==='Forward'?'Attacker':Object.hasOwn(positionName,v)?v:null;
const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const id=v=>Number.isSafeInteger(v)&&v>0;
const keys=Object.keys(comparisonMetrics);
const blanks=()=>Object.fromEntries(keys.map(k=>[k,null]));
const sort=(a,b)=>b.season-a.season||a.team-b.team||a.competition-b.competition;
const tuple=(y,t,c)=>[y,t,c].join(':');
const missingRow=(season,team,competition,kind,review)=>({season,team,competition,kind,position:null,values:blanks(),review,issues:[]});
const metricValue=(source,k)=>{const [g,f]=comparisonMetrics[k].path;return count(source?.[g]?.[f])};
export function auditComparisonRow(r,season,calendar){
 const audit=auditCareerRow(r,season,calendar);
 const source=r.variants?.length===1?r.variants[0].metrics:null;
 const pos=position(source?.games?.position);
 let review=audit.review,values=review?blanks():Object.fromEntries(keys.map(k=>[k,metricValue(source,k)])),issues=[];
 if(!review){
   const {played,minutes}=values;
   // Positive on-field counts (excluding bench cards) with zero appearances
   // are inconsistent. 120-minute upper bound covers extra time; no
   // out-of-scope player-season totals are reconstructed.
   const onField=keys.filter(k=>!['played','starts','yellow','red'].includes(k));
   if(played===0&&onField.some(k=>(values[k]??0)>0))review='Cero PJ con minutos o acciones positivas';
   else if(played!=null&&minutes!=null&&minutes>120*played)review='Minutos superiores a 120 por partido informado';
   if(review)values=blanks();
   else{
     for(const [part,total] of [['shotsOn','shots'],['duelsWon','duels'],['dribblesWon','dribbles']]){
       if(values[part]!=null&&values[total]!=null&&values[part]>values[total]){
         issues.push(comparisonMetrics[part].label+' superiores a '+comparisonMetrics[total].label.toLowerCase());values[part]=values[total]=null;
       }
     }
     // Goalkeeping metrics are not transferable to outfield roles; unknown
     // positional metadata is not silently assumed to be a goalkeeper.
     if(pos!=='Goalkeeper')for(const k of keys.filter(k=>comparisonMetrics[k].keeper))values[k]=null;
   }
 }
 return {season,team:r.team,competition:r.competition,kind:'stats',position:pos,values,review,issues};
}

export function buildComparisonArchive(seasons,playerSeasons,searchData){
 const years=[...new Set(seasons.map(s=>s.season))].sort((a,b)=>b-a),validYears=new Set(years),calendar=careerFixtureBounds(seasons);
 const players=new Map(),population=new Set(),byPlayer=new Map(),calendarByClub=new Map();
 for(const b of calendar.bounds.values()){
   const key=tuple(b.season,b.team,'all'),list=calendarByClub.get(key)??[];list.push(b);calendarByClub.set(key,list);
 }
 for(const p of searchData.players){
   if(!id(p.id))continue;
   players.set(p.id,{id:p.id,name:p.name,aliases:p.aliases,years:p.years.filter(y=>validYears.has(y)),affiliations:p.affiliations});
 }
 function getRows(pid){
   if(!byPlayer.has(pid))byPlayer.set(pid,new Map());return byPlayer.get(pid);
 }
 for(const s of playerSeasons){
   if(!validYears.has(s.season))continue;
   for(const r of s.rows??[]){
     if(!id(r.player)||!id(r.team)||!id(r.competition))continue;
     const k=tuple(s.season,r.team,r.competition);population.add(k);
     if(!players.has(r.player))players.set(r.player,{id:r.player,name:'Jugador '+r.player,aliases:[],years:[s.season],affiliations:[]});
     const map=getRows(r.player),row=auditComparisonRow(r,s.season,calendar),prior=map.get(k);
     if(!prior)map.set(k,row);
     else if(JSON.stringify(prior)!==JSON.stringify(row))map.set(k,missingRow(s.season,r.team,r.competition,'stats','Observaciones contradictorias'));
   }
 }
 const output=[];
 for(const p of players.values()){
   const map=getRows(p.id),observed=new Set();
   for(const [y,t,c,flags] of p.affiliations){
     if(!validYears.has(y)||!id(t)||!id(c))continue;
     const k=tuple(y,t,c);observed.add(tuple(y,t,'all'));
     if(!map.has(k)&&(flags&2))map.set(k,missingRow(y,t,c,'missing','Nómina registrada sin fila estadística del jugador'));
     else if(!map.has(k)&&(flags&1))map.set(k,missingRow(y,t,c,'missing','Registro estadístico listado pero no recuperado'));
   }
   for(const r of map.values())observed.add(tuple(r.season,r.team,'all'));
   for(const club of observed)for(const b of calendarByClub.get(club)??[]){
     const k=tuple(b.season,b.team,b.competition);
     // A competition gap is possible, not evidence that the player played it.
     if(!population.has(k)&&!map.has(k))map.set(k,missingRow(b.season,b.team,b.competition,'gap','Bloque de estadísticas del equipo ausente; participación no verificada'));
   }
   const rows=[...map.values()].sort(sort);
   output.push({id:p.id,name:p.name,aliases:p.aliases,years:[...new Set([...p.years,...rows.map(r=>r.season)])].sort((a,b)=>b-a),rows});
 }
 return {schemaVersion:1,years,players:output.sort((a,b)=>a.id-b.id),coverage:{calendarYears:[...calendar.years].sort((a,b)=>b-a)}};
}

const matches=(v,filter)=>filter==null||filter==='all'||Number(filter)===v;
export const filterComparisonRows=(rows,scope={})=>rows.filter(r=>matches(r.season,scope.year)&&matches(r.team,scope.team)&&matches(r.competition,scope.competition));
export const isUsable=r=>r.kind==='stats'&&!r.review;
const keeperApplicable=(row,k)=>!comparisonMetrics[k].keeper||row.position==='Goalkeeper';

export function aggregateComparison(rows){
 const valid=rows.filter(isUsable),excluded=rows.filter(r=>!isUsable(r)),metrics={};
 for(const k of keys){
   const applicable=valid.filter(r=>keeperApplicable(r,k)),known=applicable.filter(r=>r.values[k]!=null);
   const total=rows.length,complete=total>0&&known.length===total;
   const value=known.length?known.reduce((sum,r)=>sum+r.values[k],0):null;
   metrics[k]={value,known:known.length,total,complete,notApplicable:!!comparisonMetrics[k].keeper&&valid.length>0&&valid.length===rows.length&&valid.every(r=>r.position&&r.position!=='Goalkeeper')};
 }
 for(const k of keys){
   const m=metrics[k],minutes=metrics.minutes;
   // Require numerator and denominator from the exact same complete set;
   // positive actions with zero minutes cannot contribute to a per-90 rate.
   const full=!!comparisonMetrics[k].rate&&m.complete&&minutes.complete&&minutes.value>=90&&valid.every(r=>r.values.minutes>0||r.values[k]===0);
   m.per90=full?m.value*90/minutes.value:null;
 }
 const roles=[...new Set(valid.map(r=>r.position).filter(Boolean))];
 return {rows,valid,excluded,metrics,roles,lowSample:metrics.minutes.complete&&metrics.minutes.value>0&&metrics.minutes.value<900};
}
export function selectedComparison(player,scope={}){
 return aggregateComparison(filterComparisonRows(player?.rows??[],scope));
}
export function comparisonEvolution(player,scope={},years=[]){
 return years.map(season=>({season,...selectedComparison(player,{...scope,year:season})}));
}
export function compareMetricDelta(a,b,mode='total'){
 if(mode==='rate')return a.per90!=null&&b.per90!=null?a.per90-b.per90:null;
 return a.complete&&b.complete&&a.value!=null&&b.value!=null?a.value-b.value:null;
}
const collator=new Intl.Collator('es',{sensitivity:'base'});
export function comparisonPlayerFinder(data){
 const rows=data.players.map(p=>({p,aliases:[p.name,...p.aliases].map(normalizeSearch).filter(Boolean)})).sort((a,b)=>collator.compare(a.p.name,b.p.name)||a.p.id-b.p.id);
 return query=>{
   const q=normalizeSearch(query),tokens=q.split(' ').filter(Boolean),hits=[];
   for(const {p,aliases} of rows){
     if(!tokens.every(t=>aliases.some(n=>n.split(' ').some(w=>t.length<3?w.startsWith(t):w.includes(t)))))continue;
     hits.push({p,rank:!q?0:aliases.includes(q)?0:aliases.some(n=>n.startsWith(q))?1:2});
   }
   return hits.sort((a,b)=>a.rank-b.rank||collator.compare(a.p.name,b.p.name)||a.p.id-b.p.id).map(x=>x.p);
 };
}
