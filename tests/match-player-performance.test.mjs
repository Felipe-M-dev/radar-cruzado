import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apiMatchDetails as data} from '../public/api-match-details-data.mjs';
import {matchPlayerPerformance,individualGroups,individualLabels,individualText} from '../public/match-player-performance.mjs';

test('all matches cover both squads, exact lineup identities and unchanged UC metrics',()=>{
 let blocks=0;const totals={uc:[0,0,0,0],rival:[0,0,0,0]};
 for(const m of data.matches){
  if(Object.keys(m.individualStats).length)blocks++;
  for(const l of m.lineups){
   const result=matchPlayerPerformance(m,l.team),source=m.individualStats[l.team];
   const sum=totals[l.team===2994?'uc':'rival'];
   sum[0]+=result.total;sum[1]+=result.minutesKnown;sum[2]+=result.ratingKnown;sum[3]+=result.unmatched.length;
   assert.deepEqual(result.rows.map(p=>p.id),l.players.filter(p=>p.played).map(p=>p.id));
   for(const p of result.rows){
    const record=source?.players[p.id];
    if(record){
     assert.ok(record.sourceStatsId===p.id||l.team===2994&&p.id===311291&&record.sourceStatsId===352295);
     if(record.metrics.goals!==null)assert.equal(p.values.goals,record.metrics.goals);
     if(record.metrics.assists!==null)assert.equal(p.values.assists,record.metrics.assists);
    }
    if(l.team===2994){
     const old=m.players.find(x=>x.id===p.id);
     for(const key of Object.keys(old.metrics).filter(k=>k!=='assists'))assert.equal(p.values[key],old.metrics[key]);
     assert.equal(p.values.goals,old.goals);assert.equal(p.values.assists,old.assistEvents);
    }
   }
  }
 }
 assert.equal(blocks,31);assert.deepEqual(totals,{uc:[528,482,475,1],rival:[520,471,460,1]});
});
test('pass and duel percentages are derived from counts; retain explicit zero and unknown',()=>{
 const m=data.matches.find(m=>m.individualStats['2994']?.players[311291]?.metrics.passes===25&&m.individualStats['2994']?.players[311291]?.metrics.rating===6.6);
 const p=matchPlayerPerformance(m,2994).rows.find(p=>p.id===311291);
 assert.equal(p.values.rating,6.6);assert.equal(p.values.passes,25);assert.equal(p.values.accuratePasses,23);assert.equal(p.values.passAccuracy,92);
 assert.equal(p.values.duelAccuracy,100);
 assert.equal(individualText(0,'shots'),'0');assert.equal(individualText(null,'rating'),'—');assert.equal(individualText(92,'passAccuracy'),'92%');
 assert.equal(individualText(6.6,'rating'),'6,6');
 const clone=structuredClone(m);
 const metrics=clone.individualStats['2994'].players[311291].metrics;
 metrics.passes=0;metrics.accuratePasses=0;metrics.duels=5;metrics.duelsWon=null;
 const row=matchPlayerPerformance(clone,2994).rows.find(p=>p.id===311291);
 assert.equal(row.values.passAccuracy,null);assert.equal(row.values.duelAccuracy,null);
});
test('missing blocks and unresolved IDs are not converted into individual data',()=>{
 const cup=data.matches.find(m=>!Object.keys(m.individualStats).length);
 for(const l of cup.lineups){
  const result=matchPlayerPerformance(cup,l.team);
  assert.equal(result.available,false);assert.equal(result.minutesKnown,0);assert.equal(result.ratingKnown,0);
  assert.ok(result.rows.every(p=>p.values.minutes==null&&p.values.rating==null&&Number.isInteger(p.values.goals)));
 }
 const mismatch=data.matches.find(m=>m.id===1161375),result=matchPlayerPerformance(mismatch,2331);
 assert.equal(result.unmatched[0].sourceStatsId,278166);
 assert.equal(result.rows.find(p=>p.id===373707).values.minutes,undefined);
 assert.ok(!result.rows.some(p=>p.id===278166));
});
test('goalkeeper category excludes field players and groups have labels',()=>{
 for(const m of data.matches)for(const l of m.lineups){
  const g=matchPlayerPerformance(m,l.team,'goalkeeper');assert.ok(g.rows.every(p=>p.position==='G'));
 }
 for(const g of Object.values(individualGroups))for(const k of g.keys)assert.ok(individualLabels[k]);
});
