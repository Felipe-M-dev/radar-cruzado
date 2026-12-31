import {test} from 'node:test';
import assert from 'node:assert/strict';
import {comparisonRow,comparisonText,matchTeamComparison} from '../public/match-team-comparison.mjs';
import {detailedFixtures} from '../public/api-match-details.mjs';
test('comparison distinguishes missing, zero, ties, percentages and decimals',()=>{
 assert.deepEqual(comparisonRow('x','X','count',10,5).widths,[100,50]);
 assert.deepEqual(comparisonRow('x','X','count',0,0).widths,[0,0]);
 assert.deepEqual(comparisonRow('x','X','count',3,3).widths,[100,100]);
 assert.deepEqual(comparisonRow('x','X','percent',62,38).widths,[62,38]);
 assert.deepEqual(comparisonRow('x','X','percent',79,70).widths,[79,70]);
 assert.deepEqual(comparisonRow('x','X','decimal',0.8,1.6).widths,[50,100]);
 for(const raw of [null,undefined,'0',-1,NaN,Infinity,1.2]){
  const row=comparisonRow('x','X','count',raw,3);
  assert.deepEqual(row.values,[null,3]);assert.deepEqual(row.widths,[null,null]);assert.equal(row.complete,false);
 }
 assert.deepEqual(comparisonRow('x','X','percent',101,30).values,[null,30]);
 assert.equal(comparisonText(null,'count'),'—');assert.equal(comparisonText(0,'count'),'0');
 assert.equal(comparisonText(62,'percent'),'62%');
 assert.match(comparisonText(0.8,'decimal'),/^0[.,]80$/);
});
test('complete archived pairs preserve the fixture home and away order, with explicit gaps',()=>{
 const fixtures=detailedFixtures(),counts=new Map();
 let available=0;
 for(const m of fixtures){
  const c=matchTeamComparison(m),rows=c.groups.flatMap(g=>g.rows);
  assert.equal(c.total,17);
  if(c.available)available++;
  for(const row of rows){
   assert.deepEqual(row.values,[m.teamStats[m.fixture.home]?.[row.key]??null,m.teamStats[m.fixture.away]?.[row.key]??null]);
   if(row.complete){counts.set(row.key,(counts.get(row.key)||0)+1);assert.ok(row.widths.every(w=>w>=0&&w<=100))}
   else assert.deepEqual(row.widths,[null,null]);
  }
  assert.equal(c.complete,rows.filter(r=>r.complete).length);
 }
 assert.equal(available,31);
 assert.equal(counts.get('passAccuracy'),31);
 assert.equal(counts.get('expectedGoals'),8);
 assert.equal(counts.get('yellowCards'),30);
 assert.equal(counts.get('redCards'),10);
 assert.equal(counts.get('offsides'),30);
});
