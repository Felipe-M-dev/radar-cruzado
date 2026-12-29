import {continentalEvidenceData as evidence} from './continental-evidence-data.mjs';
import {officialSportSource} from './competition.mjs';
import {chileDay} from './calendar.mjs';

// Published minute notation, clipped to the corresponding 45-minute half.
// This is a reproducible approximation, not the actual elapsed time or an official minute total.
export function regulatoryMinute(value){
 const m=typeof value==='string'&&value.match(/^(\d{1,2})′(?:\+(\d{1,2})′)?$/);
 if(!m)return null;
 const n=Number(m[1]);
 if(n<1||n>90||(m[2]!==undefined&&(![45,90].includes(n)||Number(m[2])<1)))return null;
 return n;
}
export function deriveRegulatoryMinutes(scope,source=evidence){
 if(String(scope.year)!==String(source.season)||scope.competition!==source.competitionId||!scope.available||scope.expected!==8||scope.fixtures.length!==8||scope.missing||scope.calendar?.coverage?.libertadores!=='complete'||source.checkedOn>chileDay(scope.now))return null;
 const totals=new Map(),sources=new Set();
 for(const fixture of scope.fixtures){
  const item=source.lineups[fixture.id],record=scope.records.get(fixture.id);
  if(!item||!record||record.appearanceCoverage!=='complete'||!officialSportSource(item.source)||!record.sources.includes(item.source))return null;
  const players=record.players.filter(r=>r.matches===1),entries=Object.entries(item.players||{});
  if(entries.length!==players.length||players.some(r=>!Object.hasOwn(item.players,r.playerId)||r.red!==0))return null;
  const on=[],off=[];let total=0;
  for(const [id,p] of entries){
   const row=players.find(r=>r.playerId===id);
   if(!row||typeof p.starter!=='boolean'||p.starter!==(row.starts===1))return null;
   if(p.starter?p.on!==null:p.on===null)return null;
   const start=p.starter?0:regulatoryMinute(p.on),end=p.off===null?90:regulatoryMinute(p.off);
   if(start===null||end===null||end<start)return null;
   if(!p.starter)on.push(p.on);if(p.off!==null)off.push(p.off);
   totals.set(id,(totals.get(id)||0)+end-start);total+=end-start;
  }
  if(on.sort().join('|')!==off.sort().join('|')||total!==990||players.filter(r=>r.starts===1).length!==11)return null;
  sources.add(item.source);
 }
 return {totals,sources:[...sources],fixtures:scope.fixtures.length};
}
// Only previously audited fixtures in the independent 2026 archive.
// Absence of documentation is never interpreted as an assist of zero.
export function augmentContinentalAssists(record,fixture,now,source=evidence){
 if(fixture.competitionId!==source.competitionId||source.checkedOn>chileDay(now)||record.appearanceCoverage!=='complete')return record;
 const item=source.assistEvidence[fixture.id];
 if(!item||!officialSportSource(item.source)||typeof item.complete!=='boolean')return record;
 const goals=fixture.gf,entries=Object.entries(item.assists||{}),sum=entries.reduce((n,[,v])=>n+v,0);
 if(!Number.isSafeInteger(goals)||entries.some(([id,v])=>!Number.isSafeInteger(v)||v<=0||!record.players.some(r=>r.playerId===id&&r.matches===1))||sum>goals||(item.complete&&sum!==goals))return record;
 const updates=record.players.map(row=>{
  const v=Object.hasOwn(item.assists,row.playerId)?item.assists[row.playerId]:item.complete?0:null;
  if(v===null||row.assists!==null)return row;
  return {...row,assists:v,sources:[...new Set([...(row.sources||record.sources),item.source])]};
 });
 if(record.players.some((r,i)=>r.assists!==null&&((Object.hasOwn(item.assists,r.playerId)&&r.assists!==item.assists[r.playerId])||(item.complete&&r.assists!==(item.assists[r.playerId]||0)))))return record;
 return {...record,checkedOn:source.checkedOn,players:updates,sources:[...new Set([...record.sources,item.source])]};
}
