import {test} from 'node:test';
import assert from 'node:assert/strict';
import {historyData} from '../public/history-data.mjs';
import {historicalCrosscheckData as data} from '../public/historical-crosscheck-data.mjs';
import {historicalRosterFor} from '../public/historical-roster.mjs';
import {buildPlayerScope,playerStatsFor,playerMatchMetrics,metricText,rateMetricText} from '../public/player-stats.mjs';
import {referenceTotal} from '../public/historical-crosscheck.mjs';
import {resultsFor,resultSummary} from '../public/competition.mjs';
import {buildRankings} from '../public/player-rankings.mjs';
const now=Date.parse('2026-12-29T22:00:00Z');
const scope=(competition,reference=true)=>buildPlayerScope({year:2026,competition,reference,now});
const p=id=>historicalRosterFor(2026).players.find(p=>p.id===id);
test('2026 includes the single Chile 4 fixture without inflating the league table',()=>{
 const matches=resultsFor(historyData.calendar,'all',now);
 assert.equal(matches.length,55);assert.equal(matches[0].id,'2026-chile-4');
 assert.deepEqual(resultSummary(matches),{played:55,wins:30,draws:11,losses:14,goalsFor:103,goalsAgainst:71,recent:['D','V','V','D','V']});
 const s=scope('chile-4');
 assert.equal(playerStatsFor(p('giani'),s).metrics.goals.value,1);
 assert.equal(playerStatsFor(p('melo'),s).metrics.goalsConceded.value,3);
 assert.equal(playerStatsFor(p('zampedri'),s).metrics.assists.value,null);
 assert.equal(resultsFor(historyData.calendar,'liga-primera',now).length,30);
});
test('secondary totals complete eligible coverage but never replace official totals or enter match timeline',()=>{
 const s=scope('liga-primera'),z=playerStatsFor(p('zampedri'),s);
 assert.equal(metricText(z.metrics.goals),'30');
 assert.equal(metricText(z.metrics.minutes),'2405†');
 assert.equal(metricText(z.metrics.assists),'4†');
 assert.equal(rateMetricText(z,'goals90'),'1,12†');
 assert.equal(playerStatsFor(p('cuevas'),s).metrics.assists.value,6);
 const original=playerStatsFor(p('zampedri'),scope('liga-primera',false));
 assert.equal(original.metrics.minutes.status,'partial');
 assert.equal(original.rates.goals90,null);
 assert.equal(playerMatchMetrics(p('zampedri'),s,'2026-liga-primera-f03').metrics.goals,null);
 assert.equal(referenceTotal(s,'zampedri','minutes','liga-primera',2500,10,s.fixtures),null);
 assert.equal(referenceTotal({...s,now:Date.parse('2026-12-27T20:00Z')},'zampedri','minutes','liga-primera',0,0,s.fixtures),null);
 assert.equal(referenceTotal(s,'zampedri','minutes','liga-primera',0,0,s.fixtures.slice(1)),null);
});
test('cup goals reconcile and Libertadores assists are available without invented per-match events',()=>{
 const players=historicalRosterFor(2026).players;
 for(const [comp,goals] of [['copa-chile',15],['supercopa',4]]){
  const s=scope(comp);let total=0;
  for(const player of players){const m=playerStatsFor(player,s).metrics.goals;assert.equal(m.status,'complete');total+=m.value}
  assert.equal(total,goals);
 }
 const s=scope('libertadores'),rows=players.map(player=>({player,stats:playerStatsFor(player,s)}));
 assert.equal(rows.reduce((n,r)=>n+r.stats.metrics.assists.value,0),8);
 assert.ok(rows.every(r=>r.stats.metrics.assists.status==='complete'));
 const rankings=buildRankings(rows,s);
 assert.ok(rankings.find(r=>r.key==='assists').rows.some(r=>r.reference));
 assert.ok(rankings.find(r=>r.key==='assists90').rows.length);
 assert.equal(data.notes.length,5);
});
