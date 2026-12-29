import {historicalCrosscheckData as data} from './historical-crosscheck-data.mjs';
import {chileDay} from './calendar.mjs';
import {playedDay,unverifiedResultCount} from './competition.mjs';

// Supplementary season totals are never match evidence or model inputs.
export function referenceTotal(scope,id,key,comp,subtotal,matched,fixtures){
 if(!scope.reference||Number(scope.year)!==data.season||scope.checkedOn<data.checkedOn||chileDay(scope.now)<data.checkedOn||!scope.rosterIds?.has(id)||scope.calendar?.coverage?.[comp]!=='complete'||fixtures.length!==data.expected[comp]||matched===fixtures.length||unverifiedResultCount(scope.calendar,comp,scope.now)||fixtures.some(f=>playedDay(f)>data.checkedOn))return null;
 const t=data.totals[comp]?.[id]?.[key];
 if(!t||!Object.hasOwn(data.sources,t.source)||!Number.isSafeInteger(t.value)||t.value<subtotal||t.value<0)return null;
 if(key==='matches'&&t.value>fixtures.length||key==='goals'&&t.value>fixtures.reduce((n,f)=>n+f.gf,0)||key==='assists'&&t.value>fixtures.reduce((n,f)=>n+f.gf,0))return null;
 // Minutes and appearance totals must not contradict complete official appearance counts.
 if(key==='minutes'){
  const pj=data.totals[comp]?.[id]?.matches?.value;
  if(!Number.isSafeInteger(pj)||t.value>pj*120)return null;
 }
 return {...t,playerId:id,competitionId:comp,metric:key,checkedOn:data.checkedOn};
}
