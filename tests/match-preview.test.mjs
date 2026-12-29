import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {historyData} from '../public/history-data.mjs';
import {previewDay,leagueReference,forecastFor,poissonOutcomes,roundedProbabilities,buildMatchPreview,playerHighlights} from '../public/match-preview.mjs';
import {buildPlayerScope} from '../public/player-stats.mjs';

const live=JSON.parse(readFileSync(new URL('./fixtures/calendar_baseline.json',import.meta.url),'utf8'));
const archive=historyData.calendar,now=Date.parse('2026-12-27T15:00:00Z');
const match={...live.fixtures[0],homeTeam:live.teams.uc,awayTeam:live.teams['la-serena']};
const calendars=[live,archive];
const tableOf=cal=>cal.standings['liga-primera'].tables[0];

test('preview reconciles full official 2026 league table and UC venue totals; derived GC is exact and identified',()=>{
 const snapshot=JSON.stringify(calendars);
 const ref=leagueReference(calendars,match,now);
 assert.equal(ref.year,'2026');assert.equal(ref.uc.played,30);assert.equal(ref.rival.played,30);
 assert.equal(ref.uc.goalsFor,61);assert.equal(ref.uc.goalsAgainst,41);assert.equal(ref.rival.goalsFor,44);assert.equal(ref.rival.goalsAgainst,45);
 assert.equal(ref.rival.derivedGA,true);assert.equal(ref.leagueMean,676/480);
 const f=forecastFor(ref,match);
 assert.equal(f.available,true);assert.equal(f.split.played,15);assert.equal(f.split.goalsFor,36);assert.equal(f.split.goalsAgainst,18);
 assert.equal(f.lambda.uc,36/15*(45/30)/(676/480));assert.equal(f.lambda.rival,44/30*(18/15)/(676/480));
 assert.deepEqual(f.rounded,{win:66,draw:17,loss:17});
 assert.equal(JSON.stringify(calendars),snapshot);
 const away={...match,home:'la-serena',away:'uc'};
 const other=forecastFor(ref,away);
 assert.equal(other.venue,'away');assert.equal(other.split.played,15);assert.equal(other.split.goalsFor,25);assert.notDeepEqual(other.rounded,f.rounded);
});
test('probabilities are normalized, symmetric with equal means, and handle zero without fabrication',()=>{
 for(const [a,b] of [[0,0],[1.2,1.2],[2.5,1.1],[20,20],[0,1.3]]){
  const p=poissonOutcomes(a,b);assert.ok(p);
  assert.ok(Math.abs(p.win+p.draw+p.loss-1)<1e-12);
  for(const n of Object.values(p))assert.ok(n>=0&&n<=1);
  if(a===b)assert.ok(Math.abs(p.win-p.loss)<1e-12);
  assert.equal(Object.values(roundedProbabilities(p)).reduce((n,v)=>n+v,0),100);
 }
 assert.deepEqual(poissonOutcomes(0,0),{win:0,draw:1,loss:0});
 assert.deepEqual(roundedProbabilities({win:1/3,draw:1/3,loss:1/3}),{win:34,draw:33,loss:33});
 assert.equal(poissonOutcomes(-1,2),null);assert.equal(poissonOutcomes(1,Infinity),null);assert.equal(poissonOutcomes(21,1),null);
 assert.equal(roundedProbabilities({win:1,draw:1,loss:1}),null);
});
test('insufficient or inconsistent evidence never yields probabilities',()=>{
 for(const mutate of [
  d=>{tableOf(d).coverage='partial'},
  d=>{tableOf(d).rows.find(r=>r.team==='la-serena').goalsFor=null},
  d=>{tableOf(d).rows.find(r=>r.team==='la-serena').goalDifference=null},
  d=>{tableOf(d).rows.find(r=>r.team==='la-serena').goalDifference=100},
  d=>{tableOf(d).rows.find(r=>r.team==='la-serena').goalDifference=0},
  d=>{tableOf(d).rows=tableOf(d).rows.filter(r=>r.team!=='la-serena')},
  d=>{d.fixtures=d.fixtures.filter(m=>m.id!=='2026-liga-primera-f01')},
  d=>{tableOf(d).source='https://example.org/tabla'},
  d=>{tableOf(d).asOf='2026-12-28'},
  d=>{tableOf(d).rows[0].played=9}
 ]){
  const d=structuredClone(archive);mutate(d);
  const model=buildMatchPreview([live,d],match,{now});
  assert.equal(model.reference,null);assert.equal(model.forecast.available,false);assert.equal(model.forecast.rounded,undefined);
 }
 const ref=leagueReference(calendars,match,now);
 assert.equal(forecastFor({...ref,matches:ref.matches.slice(0,9)},match).available,false);
 const missing={...match,away:'unknown'};
 assert.equal(leagueReference(calendars,missing,now),null);
});
test('no preview for non-official, elapsed, cancelled or undated fixtures; no hindsight or stale league seasons',()=>{
 for(const m of [null,{...match,status:'cancelled'},{...match,status:'played'},{...match,status:'undated'},{...match,source:'https://example.org/fixture'}, {...match,kickoff:'2026-12-26T15:00:00Z'}]){
  assert.equal(previewDay(m,now),null);assert.equal(buildMatchPreview(calendars,m,{now}).match,null);
 }
 assert.equal(previewDay({...match,status:'weekend',kickoff:null,date:'2027-02-28'},now),'2027-02-28');
 assert.equal(leagueReference(calendars,{...match,kickoff:'2028-02-25T22:00:00Z'},now),null);
 const earlier=Date.parse('2026-12-05T20:00:00Z');
 assert.equal(leagueReference(calendars,match,earlier),null);
});
test('recent form is limited to verified UC results before the match; individual highlights use complete official metrics',()=>{
 const p={id:'zampedri',name:'Fernando Zampedri',roles:['DC'],status:'vigente'};
 const partial={id:'giani',name:'Justo Giani',roles:['EI'],status:'vigente'};
 const starters=[{role:'DC',player:p},{role:'EI',player:partial}];
 const preview=buildMatchPreview(calendars,match,{now,starters});
 assert.equal(preview.recent.length,5);assert.deepEqual(preview.recent.map(m=>m.outcome),['D','V','V','D','V']);
 assert.deepEqual(preview.highlights.map(h=>[h.player.id,h.key,h.value]),[['zampedri','goals',30]]);
 assert.ok(preview.highlights[0].sources[0].startsWith('https://www.campeonatochileno.cl/'));
 const scope=buildPlayerScope({year:2026,competition:'liga-primera',now});
 const pending={...p,status:'acuerdo'};
 assert.deepEqual(playerHighlights([{role:'DC',player:pending},{role:'EI',player:partial}],preview.reference,scope),[]);
 assert.deepEqual(playerHighlights(starters,preview.reference,{...scope,expected:31}),[]);
 assert.deepEqual(playerHighlights(starters,preview.reference,{...scope,competition:'all'}),[]);
});
