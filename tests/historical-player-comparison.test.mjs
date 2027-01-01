import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {UC} from '../public/historical-archive.mjs';
import {careerFixtureBounds} from '../public/historical-player-career.mjs';
import {auditComparisonRow,buildComparisonArchive,aggregateComparison,selectedComparison,comparisonEvolution,compareMetricDelta,comparisonPlayerFinder} from '../public/historical-player-comparison.mjs';

const m=(id,season,competition=265)=>({id,season,home:UC,away:10,competition,round:'Regular Season - 1',played:true,status:{short:'FT'},goals:{home:4,away:1},date:season+'-05-01T18:00:00Z'});
const seasons=[{season:2024,fixtures:[m(1,2024),m(2,2024,267)]},{season:2025,fixtures:[m(3,2025)]}];
const calendar=careerFixtureBounds(seasons);
const row=(player,values={},competition=265,role='Attacker')=>({player,team:UC,competition,variants:[{metrics:{games:{appearences:1,lineups:1,minutes:90,position:role,...values.games},goals:{total:2,assists:1,...values.goals},shots:{total:4,on:2,...values.shots},passes:{total:20,key:2,...values.passes},duels:{total:6,won:3,...values.duels},cards:{yellow:0,red:0}}}]});
const stats=[{season:2024,rows:[row(1),row(2,{goals:{assists:null}})]},{season:2025,rows:[row(1,{goals:{total:3}})]}];
const search={players:[{id:1,name:'José Pérez',aliases:['J. Pérez'],years:[2025,2024],affiliations:[[2024,UC,265,3],[2025,UC,265,3]]},{id:2,name:'Juan Pérez',aliases:['J. Pérez'],years:[2024],affiliations:[[2024,UC,265,3],[2024,UC,267,2]]},{id:3,name:'Solo nómina',aliases:[],years:[2024],affiliations:[[2024,UC,265,2]]}]};

test('rejects contradictory season totals and positive action counts with zero appearances; avoids imputing missing metrics',()=>{
 let v=auditComparisonRow(row(1,{games:{appearences:0,lineups:0,minutes:40}}),2024,calendar);
 assert.match(v.review,/Cero PJ/);assert.equal(v.values.minutes,null);assert.equal(v.values.goals,null);
 v=auditComparisonRow(row(1,{games:{minutes:121}}),2024,calendar);assert.match(v.review,/Minutos superiores/);
 v=auditComparisonRow(row(1,{games:{appearences:3}}),2024,calendar);assert.match(v.review,/PJ informados/);
 v=auditComparisonRow(row(1,{goals:{assists:null},shots:{on:7},duels:{won:9}}),2024,calendar);
 assert.equal(v.review,null);assert.equal(v.values.assists,null);assert.equal(v.values.shots,null);assert.equal(v.values.shotsOn,null);assert.equal(v.values.duels,null);assert.equal(v.values.duelsWon,null);assert.equal(v.issues.length,2);assert.equal(v.values.goals,2);
 const duplicate=row(1);duplicate.variants.push({metrics:{}});v=auditComparisonRow(duplicate,2024,calendar);assert.match(v.review,/Variantes contradictorias/);
});
test('keeper-specific metrics only apply to known goalkeeper roles; unknown roles not asserted as non-applicable',()=>{
 const g=auditComparisonRow(row(1,{goals:{total:0,saves:3,conceded:1}},265,'Goalkeeper'),2024,calendar);
 assert.equal(aggregateComparison([g]).metrics.saves.per90,3);
 const f=auditComparisonRow(row(1,{goals:{saves:3,conceded:1}},265,'Defender'),2024,calendar);
 assert.equal(f.values.saves,null);assert.equal(aggregateComparison([f]).metrics.saves.notApplicable,true);
 const unk=auditComparisonRow(row(1,{goals:{saves:3}},265,'Unknown'),2024,calendar);
 assert.equal(aggregateComparison([unk]).metrics.saves.notApplicable,false);
 const mixed=aggregateComparison([g,f]);assert.equal(mixed.metrics.saves.complete,false);assert.equal(mixed.metrics.saves.per90,null);
});
test('exact shared scope produces weighted rates, complete deltas and no rates from partial or zero minutes',()=>{
 const a=auditComparisonRow(row(1),2024,calendar),b=auditComparisonRow(row(1,{games:{minutes:45},goals:{total:1}}),2025,calendar);
 const total=aggregateComparison([a,b]);assert.equal(total.metrics.goals.value,3);assert.equal(total.metrics.minutes.value,135);assert.equal(total.metrics.goals.per90,2);
 const partial=aggregateComparison([a,{...b,values:{...b.values,assists:null}}]);assert.equal(partial.metrics.assists.value,1);assert.equal(partial.metrics.assists.complete,false);assert.equal(partial.metrics.assists.per90,null);
 assert.equal(compareMetricDelta(total.metrics.assists,partial.metrics.assists),null);
 assert.equal(compareMetricDelta(total.metrics.goals,aggregateComparison([a]).metrics.goals,'rate'),0);
 assert.equal(aggregateComparison([b]).metrics.goals.per90,null);
 const zeroMinutes={...b,values:{...b.values,minutes:0}};
 assert.equal(aggregateComparison([a,zeroMinutes]).metrics.goals.per90,null);
 assert.equal(aggregateComparison([]).metrics.goals.value,null);
});
test('archive records missing player rows, possible team competition gaps and contradictory variants without double-counting',()=>{
 const d=buildComparisonArchive(seasons,stats,search),p=d.players.find(p=>p.id===1),q=d.players.find(p=>p.id===2),n=d.players.find(p=>p.id===3);
 assert.equal(p.rows.find(r=>r.competition===267).kind,'gap');assert.equal(q.rows.find(r=>r.competition===267).kind,'missing');assert.equal(n.rows[0].kind,'missing');
 assert.equal(selectedComparison(p,{year:2024,competition:'all',team:UC}).metrics.goals.complete,false);
 assert.equal(selectedComparison(p,{year:2024,competition:265,team:UC}).metrics.goals.per90,2);
 assert.equal(selectedComparison(p,{year:2025,competition:265,team:UC}).metrics.goals.per90,3);
 assert.equal(selectedComparison(q,{year:2024,competition:265,team:UC}).metrics.assists.value,null);
 assert.equal(selectedComparison(n,{year:'all',competition:265,team:UC}).metrics.played.value,null);
 const evol=comparisonEvolution(p,{year:2025,team:UC,competition:265},[2025,2024]);assert.deepEqual(evol.map(v=>v.metrics.goals.value),[3,2]);
 const duplicated=buildComparisonArchive(seasons,[{season:2024,rows:[row(1),row(1),row(2),row(2,{goals:{total:3}})]}],search);
 assert.equal(duplicated.players.find(p=>p.id===1).rows.filter(r=>r.season===2024&&r.competition===265).length,1);
 assert.match(duplicated.players.find(p=>p.id===2).rows.find(r=>r.competition===265).review,/contradictorias/);
 const find=comparisonPlayerFinder(d);assert.deepEqual(find('J Perez').map(v=>v.id),[1,2]);assert.deepEqual(find('jose perez').map(v=>v.id),[1]);
});
test('shipped comparator index is deterministic, retains distinct players and demonstrates same-player seasons',()=>{
 const read=p=>JSON.parse(readFileSync(new URL('../public/historical-data/'+p,import.meta.url),'utf8'));
 const ys=read('index.json').seasons.map(v=>v.season);
 const search=JSON.parse(readFileSync(new URL('../public/historical-search/index.json',import.meta.url),'utf8'));
 const archive=JSON.parse(readFileSync(new URL('../public/historical-player-comparison/index.json',import.meta.url),'utf8'));
 assert.deepEqual(archive,buildComparisonArchive(ys.map(y=>read('seasons/'+y+'.json')),ys.map(y=>read('seasons/'+y+'-players.json')),search));
 const rows=archive.players.flatMap(p=>p.rows);
 assert.equal(archive.players.length,2862);assert.equal(rows.filter(r=>r.kind==='stats').length,6413);
 assert.equal(rows.filter(r=>r.kind==='stats'&&r.review).length,165);
 const p=archive.players.find(p=>p.id===6529),a=selectedComparison(p,{year:2026,team:UC,competition:265}),b=selectedComparison(p,{year:2025,team:UC,competition:265});
 assert.equal(a.metrics.goals.value,27);assert.equal(b.metrics.goals.value,16);assert.equal(a.metrics.goals.per90,27*90/2320);assert.equal(b.metrics.goals.per90,16*90/2204);
 const cup=selectedComparison(p,{year:2024,team:UC,competition:267});assert.equal(cup.metrics.goals.value,null);assert.equal(cup.metrics.goals.per90,null);
});
