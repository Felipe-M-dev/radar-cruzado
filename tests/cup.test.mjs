import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cupFormat,cupJourney,groupOutcome,seriesFor} from '../public/cup.mjs';
import {calendarData} from '../public/calendar-data.mjs';
import {historyData} from '../public/history-data.mjs';
const history=historyData.calendar,now=Date.parse('2026-12-28T23:00:00Z');
const stages=(d,id,t=now)=>cupJourney(d,id,t).phases;
test('2027 Sudamericana has conditional later rounds, no invented fixtures or winners',()=>{
 const p=stages(calendarData,'sudamericana');
 assert.deepEqual(p.map(x=>x.id),['preliminary','groups','playoff','round16','quarter','semi','final']);
 assert.equal(p[0].series[0].rival,'la-serena');assert.equal(p[0].series[0].fixtures.length,2);assert.equal(p[0].series[0].winner,null);assert.equal(p[0].series[0].aggregate,null);
 assert.ok(p.slice(1).every(x=>x.status==='conditional'&&x.fixtures.length===0));
 assert.equal(cupFormat(calendarData,'copa-chile'),null);
 assert.deepEqual(cupFormat(calendarData,'libertadores').phases.slice(0,3).map(x=>x.id),['preliminary','phase2','phase3']);
});
test('historical ties preserve UC orientation, aggregate and separate shootouts',()=>{
 const chile=stages(history,'copa-chile')[1];assert.equal(chile.status,'eliminated');assert.deepEqual(chile.series[0].aggregate,[1,1]);assert.deepEqual(chile.series[0].penalties,[2,4]);assert.equal(chile.series[0].winner,'union-la-calera');
 const lib=stages(history,'libertadores')[1];assert.deepEqual(lib.series[0].aggregate,[1,4]);assert.equal(lib.status,'eliminated');
 const sup=stages(history,'supercopa');assert.equal(sup[0].status,'advanced');assert.deepEqual(sup[1].series[0].penalties,[7,8]);assert.equal(sup[1].status,'runner_up');
 assert.equal(stages(history,'copa-liga')[0].status,'eliminated');
 assert.equal(stages(history,'copa-chile')[2].status,'not_played');
});
test('only complete final group standings receive documented, competition-specific destinations',()=>{
 const g=id=>history.standings[id].tables[0];
 assert.equal(groupOutcome(history,'copa-liga',g('copa-liga'),now).uc.zone,'eliminated');
 assert.equal(groupOutcome(history,'copa-chile',g('copa-chile'),now).uc.zone,'advance');
 assert.equal(groupOutcome(history,'libertadores',g('libertadores'),now)['boca-juniors'].zone,'transfer');
 assert.equal(groupOutcome(history,'libertadores',{...g('libertadores'),coverage:'partial'},now),null);
 assert.equal(groupOutcome(history,'libertadores',{...g('libertadores'),phase:'Grupo D · Fecha 6'},now),null);
});
test('partial, duplicate, conflicting, or unverified legs cannot manufacture a winner',()=>{
 const phase=cupFormat(history,'copa-chile').phases[1],fs=history.fixtures.filter(x=>x.competitionId==='copa-chile'&&x.phase.startsWith('Octavos'));
 const run=fixtures=>seriesFor({...history,fixtures},'copa-chile',phase,now)[0];
 assert.equal(run(fs.slice(0,1)).winner,null);assert.deepEqual(run(fs.slice(0,1)).aggregate,[1,1]);
 assert.equal(run([...fs,fs[0]]).winner,null);
 assert.equal(run([fs[0],{...fs[1],status:'cancelled'}]).winner,null);
 assert.equal(run([fs[0],{...fs[1],result:{...fs[1].result,homePenalties:null,awayPenalties:null}}]).winner,null);
 assert.equal(run([fs[0],{...fs[1],result:{...fs[1].result,homeGoals:1}}]).winner,null);
 assert.equal(run([fs[0],{...fs[1],result:{...fs[1].result,source:'https://unknown.example/match'}}]).winner,null);
});
test('2027 preliminary winner advances to groups, with no fictional fixture; group ranks distinguish playoff and direct qualification',()=>{
 const date='2027-06-01',t=Date.parse(date+'T22:00:00Z');
 const fixtures=calendarData.fixtures.map((m,i)=>({...m,status:'played',result:{homeGoals:i?0:2,awayGoals:i?1:0,homePenalties:null,awayPenalties:null,source:m.source,confirmedOn:'2027-03-05'}}));
 const d={...calendarData,fixtures,checkedOn:date};const p=stages(d,'sudamericana',t);
 assert.equal(p[0].status,'advanced');assert.equal(p[1].status,'qualified_pending');assert.equal(p[1].fixtures.length,0);
 const old=history.standings.libertadores.tables[0],table={...old,id:'2027-sudamericana-group',phase:'Grupo D · Clasificación final',asOf:date};
 const groupData={...d,teams:{...history.teams,...d.teams},standings:{sudamericana:{status:'published',tables:[table]}}};
 const z=groupOutcome(groupData,'sudamericana',table,t);assert.equal(z.uc.zone,'advance');assert.equal(z.cruzeiro.zone,'playoff');assert.equal(z['boca-juniors'].zone,'eliminated');
 const pp=stages(groupData,'sudamericana',t);assert.equal(pp[2].status,'bypassed');assert.equal(pp[3].status,'qualified_pending');
});
