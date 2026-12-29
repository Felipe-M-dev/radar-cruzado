import {deriveRegulatoryMinutes} from './continental-evidence.mjs';
export const rankingMetrics=[
 {key:'goals',label:'Goleadores',unit:'goles'},
 {key:'assists',label:'Asistencias',unit:'asistencias'},
 {key:'minutes',label:'Minutos jugados',unit:'min'},
 {key:'starts',label:'Titularidades',unit:'titularidades'},
 {key:'goals90',label:'Goles por 90 min',unit:'G/90',metric:'goals'},
 {key:'assists90',label:'Asistencias por 90 min',unit:'A/90',metric:'assists'}
];
export const rankingMinMinutes=450;
// Rankings describe verified coverage, not an assertion that the full squad is measured.
export function buildRankings(rows,scope,{limit=5}={}){
 const regulation=deriveRegulatoryMinutes(scope);
 return rankingMetrics.map(def=>{
  const calculated=!!regulation&&(def.key==='minutes'||!!def.metric);
  const eligible=[],counts={complete:0,partial:0,unknown:0,belowMinimum:0,zero:0};
  for(const row of rows){
   const stats=row.stats,minutes=calculated?{status:'complete',value:regulation.totals.get(row.player.id)||0}:stats.metrics.minutes,m=def.key==='minutes'?minutes:stats.metrics[def.metric||def.key];
   if(scope.preseason||!scope.available||!scope.expected||!m||m.status==='preseason'){counts.unknown++;continue}
   if(m.status==='partial'||(def.metric&&minutes?.status==='partial')){
    counts.partial++;
    // A positive documented subtotal is a lower bound, not a final total.
    // Rates cannot be constructed from incomplete denominators or numerators.
    if(!def.metric&&Number.isFinite(m.value)&&m.value>0)eligible.push({player:row.player,value:m.value,partial:true,reference:!!m.referenceTotals?.length});
    continue;
   }
   if(m.status!=='complete'||(def.metric&&minutes?.status!=='complete')){counts.unknown++;continue}
   if(def.metric&&minutes.value<rankingMinMinutes){counts.belowMinimum++;continue}
   const value=def.metric?(calculated?Math.round(m.value*90/minutes.value*100)/100:stats.rates[def.key]):m.value;
   if(!Number.isFinite(value)||value<0){counts.unknown++;continue}
   counts.complete++;
   if(value===0){counts.zero++;continue}
   eligible.push({player:row.player,value,partial:false,reference:!!(m.referenceTotals?.length||def.metric&&minutes?.referenceTotals?.length),minutes:minutes?.status==='complete'?minutes.value:null});
  }
  eligible.sort((a,b)=>b.value-a.value||a.player.name.localeCompare(b.player.name,'es')||a.player.id.localeCompare(b.player.id));
  const ranked=eligible.map((r,i)=>({...r,rank:i&&r.value===eligible[i-1].value?0:i+1}));
  for(let i=1;i<ranked.length;i++)if(ranked[i].rank===0)ranked[i].rank=ranked[i-1].rank;
  // Coverage gaps anywhere in this filtered population make cumulative order provisional.
  // Keep every tie at the last visible rank and let the UI reveal the remaining values.
  return {...def,calculated,counts,total:rows.length,provisional:!def.metric&&(counts.partial>0||counts.unknown>0),rows:ranked.filter(r=>r.rank<=limit),remainingRows:ranked.filter(r=>r.rank>limit)};
 });
}
