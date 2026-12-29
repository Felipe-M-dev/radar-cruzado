import {test} from 'node:test';
import assert from 'node:assert/strict';
import {historyData} from '../public/history-data.mjs';
import {leagueHistoryData} from '../public/league-history-data.mjs';
import {enrichHistoricalStanding,libertadoresGroupEvidence} from '../public/standings-evidence.mjs';
const data=historyData.calendar,now=Date.parse('2026-12-29T12:00:00-03:00');
const table=id=>data.standings[id].tables[0];
test('all historical league GC and group D missing metrics reconcile with official match archives',()=>{
 const liga=enrichHistoricalStanding(table('liga-primera'),data,'liga-primera',now);
 assert.equal(liga.derivedMatchCount,240);
 assert.ok(liga.rows.every(r=>r.goalsAgainst===r.goalsFor-r.goalDifference&&r.derivedFields.join()==='goalsAgainst'));
 assert.equal(liga.rows.find(r=>r.team==='uc').goalsAgainst,41);
 const lib=enrichHistoricalStanding(table('libertadores'),data,'libertadores',now);
 assert.equal(lib.derivedMatchCount,12);
 assert.deepEqual(lib.rows.map(r=>[r.team,r.wins,r.draws,r.losses,r.goalsFor,r.goalsAgainst]),[
 ['uc',4,1,1,8,4],['cruzeiro',3,2,1,8,3],['boca-juniors',2,1,3,6,5],['barcelona-sc',1,0,5,2,12]]);
 assert.deepEqual(lib.rows.map(r=>[r.rank,r.points]),table('libertadores').rows.map(r=>[r.rank,r.points]));
 assert.equal(table('libertadores').rows[0].goalsFor,null);
 assert.equal(table('liga-primera').rows[0].goalsAgainst,null);
 for(const id of ['copa-liga','copa-chile'])assert.equal(enrichHistoricalStanding(table(id),data,id,now),table(id));
});
test('missing, duplicated, unofficial, future or inconsistent evidence preserves the source table',()=>{
 const t=table('libertadores');
 for(const mutate of [g=>g.fixtures.pop(),g=>g.fixtures[0]=g.fixtures[1],g=>g.fixtures[0].sources[0]='https://example.org/no',g=>g.fixtures[0].date='2026-06-01',g=>g.fixtures[0].homeGoals++ ]){
  const g=structuredClone(libertadoresGroupEvidence);mutate(g);assert.equal(enrichHistoricalStanding(t,data,'libertadores',now,{group:g}),t);
 }
 const l=structuredClone(leagueHistoryData);l.fixtures.pop();assert.equal(enrichHistoricalStanding(table('liga-primera'),data,'liga-primera',now,{league:l}),table('liga-primera'));
});
