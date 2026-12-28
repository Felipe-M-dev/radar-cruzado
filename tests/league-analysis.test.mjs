import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {leagueHistoryData} from '../public/league-history-data.mjs';
import {historyData} from '../public/history-data.mjs';
import {validateLeagueArchive,verifiedLeagueArchive,teamResults,teamProfile,leagueSnapshot,modelsForMatch,forecastWithLeague,ucOrientation,backtestLeague} from '../public/league-analysis.mjs';
import {buildMatchPreview} from '../public/match-preview.mjs';

const now=Date.parse('2026-12-27T15:00:00Z'),archive=historyData.calendar;
const dataset=leagueHistoryData;
const baseline=JSON.parse(readFileSync(new URL('./fixtures/calendar_baseline.json',import.meta.url),'utf8'));
const next={...baseline.fixtures[0],homeTeam:baseline.teams.uc,awayTeam:baseline.teams['la-serena']};

test('official 2026 league archive is pure JSON with 240 distinct fixtures, stable UC IDs and fully reconciled table',()=>{
 const raw=readFileSync(new URL('../public/league-history-data.mjs',import.meta.url),'utf8');
 const json=raw.match(/^export const leagueHistoryData = (\{[\s\S]*\});\s*$/);
 assert.ok(json);assert.deepEqual(JSON.parse(json[1]),dataset);assert.equal(dataset.fixtures.length,240);
 assert.equal(dataset.teams.length,16);assert.equal(new Set(dataset.fixtures.map(m=>m.id)).size,240);
 assert.ok(validateLeagueArchive(dataset,archive,now));assert.equal(verifiedLeagueArchive(now),dataset);
 assert.equal(dataset.fixtures.reduce((n,m)=>n+m.homeGoals+m.awayGoals,0),676);
 const ids=new Set(archive.fixtures.filter(m=>m.competitionId==='liga-primera').map(m=>m.id));
 for(const m of dataset.fixtures.filter(m=>[m.home,m.away].includes('uc')))assert.ok(ids.has(m.id));
 for(const t of dataset.teams){const p=teamProfile(dataset.fixtures,t);assert.equal(p.home.played,15);assert.equal(p.away.played,15);assert.equal(p.all.played,30)}
});
test('incomplete archive, invalid dates, unknown identities, duplicate pairs and conflicting scores all reject atomically',()=>{
 for(const mutate of [
  d=>d.fixtures.pop(),
  d=>d.fixtures[0].date='2027-01-01',
  d=>d.fixtures[0].date='2026-02-30',
  d=>d.fixtures[0].home='wrong-id',
  d=>{d.fixtures[0]={...d.fixtures[1]}},
  d=>d.fixtures[0].id='new-id',
  d=>d.fixtures[0].homeGoals++,
  d=>d.fixtures[0].homeGoals=-1,
  d=>d.source='https://example.com/fixture',
  d=>d.checkedOn='2027-01-01',
  d=>d.teams.pop(),
  d=>d.fixtures.find(m=>m.id==='2026-liga-primera-f01').date='2026-02-02'
 ]){
  const d=structuredClone(dataset);mutate(d);assert.equal(validateLeagueArchive(d,archive,now),false);
 }
 assert.equal(validateLeagueArchive(dataset,archive,Date.parse('2026-07-01T15:00:00Z')),false);
 const damaged=structuredClone(archive);damaged.fixtures.pop();
 // Removing a UC league result, not a non-league fixture, must prevent publication.
 damaged.fixtures=damaged.fixtures.filter(m=>m.id!=='2026-liga-primera-f01');
 assert.equal(validateLeagueArchive(dataset,damaged,now),false);
});
test('exact venue splits and recent rival form are derived from independent league results',()=>{
 const p=teamProfile(dataset.fixtures,'la-serena');
 assert.equal(p.all.goalsFor,44);assert.equal(p.all.goalsAgainst,45);
 assert.deepEqual([p.away.played,p.away.wins,p.away.draws,p.away.losses,p.away.goalsFor,p.away.goalsAgainst],[15,4,7,4,21,26]);
 assert.deepEqual(p.recent.map(m=>m.outcome),['E','E','V','V','E']);
 assert.equal(p.recent[0].date,'2026-12-05');
 assert.equal(teamResults(dataset.fixtures,'la-serena').length,30);
});
test('both model scenarios use true previous results only, never same-day or future fixtures',()=>{
 const day='2026-10-25',prefix=leagueSnapshot(dataset,day);
 assert.ok(prefix.length>0&&prefix.every(m=>m.date<day));
 assert.ok(!prefix.some(m=>m.date===day));assert.ok(dataset.fixtures.some(m=>m.date===day));
 const target=dataset.fixtures.find(m=>m.date===day&&[m.home,m.away].includes('uc'));
 assert.ok(target);
 const predict=modelsForMatch(prefix,target.home,target.away,'uc');
 assert.ok(predict);
 const changed=structuredClone(dataset);
 for(const m of changed.fixtures.filter(m=>m.date>=day)){m.homeGoals+=20;m.awayGoals+=100}
 assert.deepEqual(modelsForMatch(leagueSnapshot(changed,day),target.home,target.away,'uc'),predict);
 assert.equal(modelsForMatch(prefix.slice(0,5),target.home,target.away,'uc'),null);
 assert.equal(forecastWithLeague(dataset,{home:'uc',away:'not-league'},'2027-02-25'),null);
 assert.equal(forecastWithLeague(dataset,next,'2028-02-25'),null);
});
test('the unchanged V7.8 reference and V7.9 alternative are oriented to UC and sum to 100',()=>{
 const preview=buildMatchPreview([baseline,archive],next,{now});
 assert.deepEqual(preview.forecast.rounded,{win:66,draw:17,loss:17});
 assert.deepEqual(preview.alternative.rounded,{win:55,draw:21,loss:24});
 assert.deepEqual(preview.league.rival.recent.map(m=>m.outcome),['E','E','V','V','E']);
 const f=forecastWithLeague(dataset,next,'2027-02-25');
 assert.deepEqual(ucOrientation(f.base,next).rounded,preview.forecast.rounded);
 const away={...next,home:'la-serena',away:'uc'};
 const a=forecastWithLeague(dataset,away,'2027-03-04');
 assert.deepEqual(ucOrientation(a.enhanced,away).lambda,{uc:a.enhanced.lambda.away,rival:a.enhanced.lambda.home});
 assert.equal(Object.values(ucOrientation(a.enhanced,away).rounded).reduce((n,v)=>n+v,0),100);
});
test('walk-forward evaluates identical eligible fixtures with baseline and frequency benchmark; no retrospective tuning',()=>{
 const snapshot=JSON.stringify(dataset),e=backtestLeague(dataset);
 assert.equal(e.count,75);assert.equal(e.total,240);assert.equal(e.uc.count,10);assert.equal(e.start,'2026-08-31');assert.equal(e.end,'2026-12-06');
 for(const r of e.rows){
  assert.equal(r.trainingMatches,leagueSnapshot(dataset,r.match.date).length);
  for(const model of ['base','enhanced','frequencies'])assert.ok(Math.abs(Object.values(r[model]).reduce((a,b)=>a+b,0)-1)<1e-12);
 }
 assert.ok(Math.abs(e.summary.base.accuracy-41/75)<1e-12);
 assert.ok(Math.abs(e.summary.enhanced.accuracy-37/75)<1e-12);
 assert.ok(e.summary.enhanced.brier>e.summary.base.brier);
 assert.ok(e.summary.frequencies.logLoss<e.summary.base.logLoss);
 assert.equal(JSON.stringify(dataset),snapshot);
});
