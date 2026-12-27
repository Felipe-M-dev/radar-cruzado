import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {historyData} from '../public/history-data.mjs';
import {calendarData} from '../public/calendar-data.mjs';
import {playerStatsData} from '../public/player-stats-data.mjs';
import {resultsFor,resultSummary,standingsFor,validResult,officialSportSource,playedDay} from '../public/competition.mjs';
import {buildPlayerScope,playerStatsFor,validPlayerMatch,combinedPlayerStatsData,competitionsForSeason,seasonsFor,seasonCalendar,metricText} from '../public/player-stats.mjs';
const now=Date.parse('2026-12-27T23:00:00-03:00'),calendar=historyData.calendar;
const player={id:'zampedri',roles:['DC']};
const scope=(competition,data=combinedPlayerStatsData)=>buildPlayerScope({year:2026,competition,data,now});
test('2026 archive is pure JSON, independent of the live calendar, and has stable official fixtures',()=>{
 const raw=readFileSync(new URL('../public/history-data.mjs',import.meta.url),'utf8').trim();
 assert.ok(raw.startsWith('export const historyData = ')&&raw.endsWith(';'));
 assert.deepEqual(JSON.parse(raw.slice('export const historyData = '.length,-1)),historyData);
 assert.equal(calendar.season,2026);assert.equal(calendar.fixtures.length,54);
 assert.equal(new Set(calendar.fixtures.map(f=>f.id)).size,54);
 for(const m of calendar.fixtures){assert.ok(m.id.startsWith('2026-'));assert.ok(validResult(m,calendar,now),m.id);assert.ok(officialSportSource(m.source))}
 assert.deepEqual(seasonsFor(),['2027','2026']);assert.equal(seasonCalendar(2027),calendarData);
 assert.ok(!Object.hasOwn(playerStatsData.seasons,'2026'));
 assert.ok(!competitionsForSeason(2027).some(([id])=>['supercopa','libertadores'].includes(id)));
 assert.ok(!competitionsForSeason(2026).some(([id])=>id==='sudamericana'));
 assert.equal(buildPlayerScope({year:2026,competition:'sudamericana',now}).available,false);
});
test('all historical competition results reconcile with the published league and group tables',()=>{
 const expected={'liga-primera':[30,17,4,9,61,41],'copa-liga':[6,3,2,1,13,7],'copa-chile':[8,5,2,1,15,10],libertadores:[8,4,2,2,9,8],supercopa:[2,1,1,0,4,2]};
 for(const [id,values] of Object.entries(expected)){
  const matches=resultsFor(calendar,id,now),r=resultSummary(matches);
  assert.deepEqual([r.played,r.wins,r.draws,r.losses,r.goalsFor,r.goalsAgainst],values,id);
  const standings=standingsFor(calendar,id,now);
  if(id==='supercopa'){assert.equal(standings.status,'not_applicable');continue}
  assert.equal(standings.status,'published');
  const group=id==='liga-primera'?matches:matches.filter(m=>m.phase.startsWith('Fase de grupos'));
  const summary=resultSummary(group),uc=standings.tables[0].rows.find(r=>r.team==='uc');
  assert.equal(uc.played,summary.played);
  assert.equal(uc.points,3*summary.wins+summary.draws);
  if(uc.goalsFor!==null)assert.equal(uc.goalsFor,summary.goalsFor);
  if(uc.goalsAgainst!==null)assert.equal(uc.goalsAgainst,summary.goalsAgainst);
  if(uc.goalDifference!==null)assert.equal(uc.goalDifference,summary.goalsFor-summary.goalsAgainst);
 }
 assert.equal(standingsFor(calendar,'liga-primera',now).tables[0].rows.find(r=>r.team==='uc').rank,3);
 const all=resultsFor(calendar,'all',now);
 assert.equal(playedDay(all[0]),'2026-12-06');
 assert.ok(resultsFor(calendar,'libertadores',now).every(f=>f.kickoff===null&&['boca-juniors','cruzeiro','barcelona-sc','estudiantes'].includes(f.home==='uc'?f.away:f.home)));
 assert.deepEqual(all.filter(m=>m.result.homePenalties!==null).map(m=>[m.result.homePenalties,m.result.awayPenalties]),[[2,4],[8,7]]);
});
test('historical individual records use explicit measurements and player-specific official sources',()=>{
 const editorial=JSON.parse(readFileSync(new URL('../data/editorial.json',import.meta.url),'utf8'));
 const ids=new Set(editorial.players.map(p=>p.id)),fixtures=new Map(calendar.fixtures.map(f=>[f.id,f]));
 assert.equal(new Set(historyData.matches.map(r=>r.fixtureId)).size,historyData.matches.length);
 assert.ok(historyData.matches.length>30);
 for(const r of historyData.matches){
  assert.ok(validPlayerMatch(r,fixtures.get(r.fixtureId),combinedPlayerStatsData,calendar,now),r.fixtureId);
  assert.equal(r.appearanceCoverage,'partial');
  for(const p of r.players){assert.ok(ids.has(p.playerId));assert.ok(p.sources.every(officialSportSource));assert.ok(p.sources.every(s=>r.sources.includes(s)))}
 }
 const unknown=playerStatsFor({id:'reyes',roles:['POR']},scope('all'));
 assert.equal(metricText(unknown.metrics.matches),'—');
 assert.equal(unknown.metrics.saves.value,null);
 assert.equal(metricText(playerStatsFor({id:'corral',roles:['MD']},scope('liga-primera')).metrics.minutes),'844*');
});
test('published final totals replace incomplete match sums; season totals and rates remain partial',()=>{
 let s=playerStatsFor(player,scope('liga-primera'));
 assert.equal(metricText(s.metrics.matches),'28');assert.equal(metricText(s.metrics.goals),'30');
 assert.match(metricText(s.metrics.minutes),/\*$/);assert.equal(s.rates.goals90,null);assert.equal(s.totalSources.length,2);
 const continental=playerStatsFor(player,scope('libertadores'));
 assert.equal(metricText(continental.metrics.goals),'4');assert.equal(metricText(continental.metrics.matches),'7');
 assert.equal(metricText(continental.metrics.starts),'7');
 const keeper=playerStatsFor({id:'bernedo',roles:['POR']},scope('libertadores'));
 assert.equal(metricText(keeper.metrics.matches),'8');assert.equal(metricText(keeper.metrics.cleanSheets),'3');assert.equal(metricText(keeper.metrics.goalsConceded),'8');assert.equal(keeper.metrics.saves.value,null);
 s=playerStatsFor(player,scope('all'));assert.equal(metricText(s.metrics.goals),'37*');assert.equal(s.rates.goals90,null);
 const data=structuredClone(combinedPlayerStatsData);data.seasons[2026].officialTotals[0].source='https://example.com/not-official';
 assert.notEqual(metricText(playerStatsFor(player,scope('liga-primera',data)).metrics.goals),'30');
 const before=playerStatsFor(player,buildPlayerScope({year:2027,now}));assert.equal(before.metrics.goals.status,'preseason');assert.equal(before.metrics.goals.value,0);
});
