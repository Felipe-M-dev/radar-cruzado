import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildRankings} from '../public/player-rankings.mjs';
import {buildPlayerScope,playerStatsFor} from '../public/player-stats.mjs';
import {seasonPlayers} from '../public/historical-roster.mjs';
const now=Date.parse('2026-12-29T12:00:00-03:00');
const metric=(value,status='complete')=>({value,status});
const make=(id,goals,minutes,status='complete')=>({player:{id,name:id},stats:{metrics:{goals:metric(goals,status),minutes:metric(minutes),assists:metric(0),starts:metric(1)},rates:{goals90:goals*90/minutes,assists90:0}}});
test('cumulative rankings include positive partials, suppress zeros and preserve ties; rates require complete data',()=>{
 const rows=[make('a',10,450),make('b',10,900),make('c',99,999,'partial'),make('d',3,449),make('e',0,500)];
 const r=buildRankings(rows,{available:true,expected:8},{limit:1});
 assert.deepEqual(r[0].rows.map(x=>[x.player.id,x.rank,x.partial]),[['c',1,true]]);
 assert.deepEqual(r[0].remainingRows.map(x=>[x.player.id,x.rank,x.partial]),[['a',2,false],['b',2,false],['d',4,false]]);
 assert.equal(r[0].provisional,true);
 assert.deepEqual(buildRankings(rows,{available:true,expected:8},{limit:2})[0].rows.map(x=>x.player.id),['c','a','b']);
 assert.deepEqual(r[0].counts,{complete:4,partial:1,unknown:0,belowMinimum:0,zero:1});
 assert.deepEqual(r[4].rows.map(x=>x.player.id),['a']);assert.equal(r[4].counts.belowMinimum,1);
 assert.ok(buildRankings(rows,{available:true,expected:0,preseason:true}).every(x=>!x.rows.length));
});
test('real historical rankings preserve competition and positional scope and never infer incomplete rates',()=>{
 const scope=buildPlayerScope({year:2026,competition:'liga-primera',now});
 const chosen=seasonPlayers(2026,[],'DEL').map(player=>({player,stats:playerStatsFor(player,scope)}));
 const r=buildRankings(chosen,scope);
 assert.equal(r[0].rows[0].player.id,'zampedri');assert.equal(r[0].rows[0].value,30);
 assert.equal(r[0].total,chosen.length);assert.ok(!r[4].rows.some(x=>x.player.id==='zampedri'));
 const all=buildPlayerScope({year:2026,competition:'all',now});
 assert.ok(buildRankings(chosen.map(({player})=>({player,stats:playerStatsFor(player,all)})),all)[0].rows.some(x=>x.player.id==='zampedri'));
});

test('season 2026 all competitions shows leaders by documented accumulated value, not just complete rows',()=>{
 const scope=buildPlayerScope({year:2026,competition:'all',reference:true,now});
 const r=buildRankings(seasonPlayers(2026,[]).map(player=>({player,stats:playerStatsFor(player,scope)})),scope);
 const assists=r.find(x=>x.key==='assists');
 assert.deepEqual(assists.rows.map(x=>[x.player.id,x.value,x.rank,x.partial]),[['giani',13,1,true],['palavecino',12,2,true],['cuevas',7,3,true],['zampedri',7,3,true],['zuqui',7,3,true]]);
 assert.ok(assists.remainingRows.some(x=>x.player.id==='mena'&&x.value===2&&!x.partial));
 assert.equal(new Set([...assists.rows,...assists.remainingRows].map(x=>x.player.id)).size,assists.rows.length+assists.remainingRows.length);
 assert.ok(r.find(x=>x.key==='minutes').rows.every(x=>x.partial));
 assert.ok(r.find(x=>x.key==='starts').rows.every(x=>x.partial));
 assert.ok(r.filter(x=>x.metric).every(x=>!x.rows.length&&!x.remainingRows.length));
});
test('zero partials and unknown values are not ranked or treated as complete zeroes',()=>{
 const rows=[make('partial-zero',0,450,'partial'),make('unknown',null,450,'unknown'),make('positive',1,450)];
 const r=buildRankings(rows,{available:true,expected:3})[0];
 assert.deepEqual(r.rows.map(x=>x.player.id),['positive']);
 assert.equal(r.provisional,true);assert.equal(r.counts.zero,0);
 assert.deepEqual(r.counts,{complete:1,partial:1,unknown:1,belowMinimum:0,zero:0});
 const complete=buildRankings([make('a',1,450),make('b',0,450)],{available:true,expected:3})[0];
 assert.equal(complete.provisional,false);assert.equal(complete.counts.zero,1);
});
