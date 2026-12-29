import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildRankings} from '../public/player-rankings.mjs';
import {buildPlayerScope,playerStatsFor} from '../public/player-stats.mjs';
import {seasonPlayers} from '../public/historical-roster.mjs';
const now=Date.parse('2026-12-29T12:00:00-03:00');
const metric=(value,status='complete')=>({value,status});
const make=(id,goals,minutes,status='complete')=>({player:{id,name:id},stats:{metrics:{goals:metric(goals,status),minutes:metric(minutes),assists:metric(0),starts:metric(1)},rates:{goals90:goals*90/minutes,assists90:0}}});
test('rankings exclude partial data, suppress zeros and use 450 complete minutes for rates, preserving ties',()=>{
 const rows=[make('a',10,450),make('b',10,900),make('c',99,999,'partial'),make('d',3,449),make('e',0,500)];
 const r=buildRankings(rows,{available:true,expected:8},{limit:1});
 assert.deepEqual(r[0].rows.map(x=>[x.player.id,x.rank]),[['a',1],['b',1]]);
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
 assert.ok(!buildRankings(chosen.map(({player})=>({player,stats:playerStatsFor(player,all)})),all)[0].rows.some(x=>x.player.id==='zampedri'));
});
