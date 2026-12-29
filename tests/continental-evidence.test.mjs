import {test} from 'node:test';
import assert from 'node:assert/strict';
import {continentalEvidenceData as evidence} from '../public/continental-evidence-data.mjs';
import {deriveRegulatoryMinutes,regulatoryMinute,augmentContinentalAssists} from '../public/continental-evidence.mjs';
import {buildPlayerScope,playerStatsFor} from '../public/player-stats.mjs';
import {seasonPlayers} from '../public/historical-roster.mjs';
import {buildRankings} from '../public/player-rankings.mjs';
const now=Date.parse('2026-12-29T12:00:00-03:00');
const getScope=()=>buildPlayerScope({year:2026,competition:'libertadores',now});
test('eight official lineups reconcile all 122 appearances and 7920 regulation player-minutes',()=>{
 const scope=getScope(),derived=deriveRegulatoryMinutes(scope);
 assert.equal(derived.fixtures,8);assert.equal(derived.sources.length,8);
 assert.equal(Object.values(evidence.lineups).reduce((n,r)=>n+Object.keys(r.players).length,0),122);
 assert.equal([...derived.totals.values()].reduce((a,b)=>a+b,0),7920);
 assert.equal(derived.totals.get('bernedo'),720);assert.equal(derived.totals.get('ampuero'),720);assert.equal(derived.totals.get('zampedri'),601);
 assert.equal(playerStatsFor({id:'zampedri',roles:['DEL']},scope).metrics.minutes.status,'partial');
 assert.equal(deriveRegulatoryMinutes(buildPlayerScope({year:2026,competition:'all',now})),null);
 assert.equal(deriveRegulatoryMinutes(buildPlayerScope({year:2026,competition:'libertadores',now:Date.parse('2026-12-27T23:00:00-03:00')})),null);
 assert.equal(regulatoryMinute('90′+4′'),90);assert.equal(regulatoryMinute('45′+2′'),45);
 assert.equal(regulatoryMinute('77′'),77);for(const bad of ['99′','1′+2′','90′+0′','foo',null])assert.equal(regulatoryMinute(bad),null);
});
test('inconsistent, incomplete, or non-official substitution evidence fails atomically',()=>{
 const scope=getScope();
 for(const mutate of [e=>delete e.lineups['2026-libertadores-f01'],e=>e.lineups['2026-libertadores-f01'].source='https://example.org/fake',e=>e.lineups['2026-libertadores-f01'].players.medel.off='44′',e=>e.lineups['2026-libertadores-f01'].players.zuqui.starter=true]){
  const e=structuredClone(evidence);mutate(e);assert.equal(deriveRegulatoryMinutes(scope,e),null);
 }
});
test('documented assists remain partial across competition and only enter provisional cumulative rankings',()=>{
 const scope=getScope(),chosen=seasonPlayers(2026,[]).map(player=>({player,stats:playerStatsFor(player,scope)}));
 const r=buildRankings(chosen,scope);
 const assists=r.find(x=>x.key==='assists');
 assert.equal(assists.provisional,true);assert.deepEqual(assists.rows.map(x=>[x.player.id,x.value,x.rank,x.partial]),[['montes',2,1,true],['zuqui',1,2,true],['valencia',1,2,true],['giani',1,2,true]]);
 assert.equal(r.find(x=>x.key==='minutes').calculated,true);
 assert.equal(r.find(x=>x.key==='goals90').rows[0].player.id,'zampedri');
 assert.equal(r.find(x=>x.key==='goals90').rows[0].value,0.6);
 assert.equal(r.find(x=>x.key==='assists90').rows.length,0);
 const fixture=scope.fixtures.find(x=>x.id==='2026-libertadores-f02'),record=scope.records.get(fixture.id),bad=structuredClone(evidence);bad.assistEvidence[fixture.id].assists.zuqui=99;
 assert.equal(augmentContinentalAssists(record,fixture,now,bad),record);
});
