import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calendarData} from '../public/calendar-data.mjs';
import {playerStatsData} from '../public/player-stats-data.mjs';
import {validPlayerMatch,buildPlayerScope,playerStatsFor,metricText,samePosition,seasonsFor} from '../public/player-stats.mjs';
import {validDay} from '../public/calendar.mjs';
const baseline=JSON.parse(readFileSync(new URL('./fixtures/calendar_baseline.json',import.meta.url),'utf8'));
const editorial=JSON.parse(readFileSync(new URL('../data/editorial.json',import.meta.url),'utf8'));
const now=Date.parse('2027-04-06T15:00:00Z');
const source='https://www.campeonatochileno.cl/match/example/';
// Synthetic test records only; never part of published data.
function game(id,day,extra={}){
 return {id,home:'uc',away:'la-serena',competitionId:'liga-primera',competition:'Liga de Primera',phase:'Prueba',status:'played',kickoff:day+'T22:00:00Z',date:null,venue:null,source,result:{homeGoals:2,awayGoals:1,homePenalties:null,awayPenalties:null,confirmedOn:day,source},...extra};
}
const a=game('a','2027-03-01'),b=game('b','2027-03-02',{competitionId:'copa-chile',competition:'Copa Chile'});
const row=(playerId,extra={})=>({playerId,matches:1,starts:1,minutes:90,goals:1,assists:null,yellow:0,red:0,cleanSheets:null,saves:null,goalsConceded:null,...extra});
const record=(fixtureId,players,extra={})=>({fixtureId,checkedOn:'2027-04-05',sources:[source],appearanceCoverage:'partial',disciplineComplete:false,players,...extra});
const player={id:'zampedri',name:'Fernando Zampedri',status:'vigente',roles:['DC']};
const keeper={id:'bernedo',name:'Vicente Bernedo',status:'vigente',roles:['POR']};
const setup=(matches,fixtures=[a,b])=>({year:2027,now,calendar:{...structuredClone(baseline),checkedOn:'2027-04-06',fixtures},data:{schemaVersion:1,checkedOn:'2027-04-06',seasons:{2027:{matches}}}});
test('player statistics data is pure JSON, traceable to official results and known player identities',()=>{
 const raw=readFileSync(new URL('../public/player-stats-data.mjs',import.meta.url),'utf8').trim();
 assert.ok(raw.startsWith('export const playerStatsData = ')&&raw.endsWith(';'));
 assert.deepEqual(JSON.parse(raw.slice('export const playerStatsData = '.length,-1)),playerStatsData);
 assert.equal(playerStatsData.schemaVersion,1);assert.ok(validDay(playerStatsData.checkedOn));assert.ok(seasonsFor().includes('2027'));
 const ids=new Set(editorial.players.map(p=>p.id));const seen=new Set();
 for(const r of playerStatsData.seasons['2027'].matches){
  const fixture=calendarData.fixtures.find(f=>f.id===r.fixtureId);
  assert.ok(!seen.has(r.fixtureId));seen.add(r.fixtureId);
  assert.ok(validPlayerMatch(r,fixture,playerStatsData,calendarData,Date.parse(playerStatsData.checkedOn+'T23:59:59-03:00')));
  for(const p of r.players)assert.ok(ids.has(p.playerId),'unknown player '+p.playerId);
 }
});
test('before the season starts zeros are shown; no verified data during the season is unknown',()=>{
 const empty=setup([],[]);
 let s=playerStatsFor(player,buildPlayerScope({...empty,now:Date.parse('2026-12-27T12:00:00Z')}));
 assert.equal(s.metrics.goals.status,'preseason');assert.equal(s.metrics.goals.value,0);assert.equal(s.rates.goals90,null);
 s=playerStatsFor(player,buildPlayerScope(empty));assert.equal(metricText(s.metrics.goals),'—');
});
test('partial totals never appear complete and rates require known minutes and metrics for all known fixtures',()=>{
 const options=setup([record('a',[row('zampedri')])]);let stats=playerStatsFor(player,buildPlayerScope(options));
 assert.equal(metricText(stats.metrics.goals),'1*');assert.equal(metricText(stats.metrics.assists),'—');assert.equal(stats.rates.goals90,null);
 stats=playerStatsFor(player,buildPlayerScope({...options,competition:'liga-primera'}));
 assert.equal(metricText(stats.metrics.goals),'1');assert.equal(stats.rates.goals90,1);assert.equal(stats.rates.assists90,null);
 const withMissing={...a,id:'missing',status:'scheduled',result:null};
 stats=playerStatsFor(player,buildPlayerScope(setup([record('a',[row('zampedri')])],[a,withMissing])));
 assert.equal(metricText(stats.metrics.minutes),'90*');assert.equal(stats.rates.goals90,null);
});
test('complete appearance evidence distinguishes unused players from unknown and separately tracks cards',()=>{
 const others=Array.from({length:11},(_,i)=>row('other-'+i,{goals:0}));
 let opts=setup([record('a',others,{appearanceCoverage:'complete'})],[a]);
 let stats=playerStatsFor(player,buildPlayerScope(opts));
 assert.equal(stats.metrics.matches.value,0);assert.equal(stats.metrics.goals.value,0);assert.equal(stats.metrics.yellow.value,null);
 opts=setup([record('a',others,{appearanceCoverage:'complete',disciplineComplete:true})],[a]);
 assert.equal(playerStatsFor(player,buildPlayerScope(opts)).metrics.yellow.value,0);
 assert.equal(playerStatsFor(player,buildPlayerScope(setup([record('a',others)],[a]))).metrics.matches.value,null);
});
test('invalid player data is rejected before aggregation',()=>{
 const o=setup([],[a]);
 const good=record('a',[row('zampedri')]);
 assert.ok(validPlayerMatch(good,a,o.data,o.calendar,now));
 for(const bad of [
  {...good,fixtureId:'wrong'}, {...good,sources:['https://example.com/report']},{...good,checkedOn:'2027-05-01'},
  {...good,players:[row('zampedri'),row('zampedri')]},{...good,players:[row('zampedri',{goals:3})]},
  {...good,players:[row(undefined)]},{...good,players:[row('zampedri',{matches:0,starts:0,minutes:90})]},
  {...good,players:[row('zampedri',{minutes:undefined})]},{...good,appearanceCoverage:'complete'}
 ])assert.equal(validPlayerMatch(bad,a,o.data,o.calendar,now),false);
 assert.equal(validPlayerMatch(good,{...a,status:'scheduled',result:null},o.data,o.calendar,now),false);
});
test('goalkeepers have separate metrics and only official same-position players enter the comparison',()=>{
 const opts=setup([record('a',[row('bernedo',{goals:0,saves:3,goalsConceded:1,cleanSheets:0})])],[a]);
 const s=playerStatsFor(keeper,buildPlayerScope(opts));assert.equal(s.metrics.saves.value,3);assert.equal(s.metrics.goalsConceded.value,1);
 assert.equal(Object.hasOwn(playerStatsFor(player,buildPlayerScope(opts)).metrics,'saves'),false);
 assert.deepEqual(samePosition([player,keeper,{...keeper,id:'pending',status:'acuerdo'},{...keeper,id:'academy',status:'cantera'},{...keeper,id:'exit',status:'salida_oficial'}],'POR').map(p=>p.id),['bernedo']);
});
