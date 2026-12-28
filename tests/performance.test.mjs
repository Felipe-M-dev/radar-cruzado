import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {historyData} from '../public/history-data.mjs';
import {calendarData} from '../public/calendar-data.mjs';
import {buildPlayerScope,combinedPlayerStatsData,playerMatchMetrics,playerStatsFor} from '../public/player-stats.mjs';
import {matchTimeline,timelineCoverage,venuePerformance,positionalComparison,continuityEvidence} from '../public/performance.mjs';
import {analyzeSquad} from '../public/squad-analysis.mjs';
import {playedDay} from '../public/competition.mjs';

const now=Date.parse('2026-12-27T23:00:00-03:00');
const scope=(competition='all',data=combinedPlayerStatsData)=>buildPlayerScope({year:2026,competition,data,now});
const zampedri={id:'zampedri',name:'Fernando Zampedri',roles:['DEL'],status:'vigente'};
const rossel={id:'rossel',name:'Juan Francisco Rossel',roles:['DEL'],status:'vigente'};
const reyes={id:'reyes',name:'Vicente Reyes',roles:['POR'],status:'acuerdo'};
test('historical venue splits reconcile with official results and distinguish nominal home/away',()=>{
 const all=venuePerformance(historyData.calendar,'all',now);
 assert.deepEqual([all.local.played,all.local.wins,all.local.draws,all.local.losses,all.local.goalsFor,all.local.goalsAgainst],[26,15,6,5,55,30]);
 assert.deepEqual([all.away.played,all.away.wins,all.away.draws,all.away.losses,all.away.goalsFor,all.away.goalsAgainst],[28,15,5,8,47,38]);
 assert.equal(all.total,54);assert.equal(all.coverageComplete,true);
 const league=venuePerformance(historyData.calendar,'liga-primera',now);
 assert.equal(league.local.winRate,60);assert.equal(league.away.winRate,53.3);
 assert.equal(league.local.goalsForRate,2.4);assert.equal(league.away.goalsAgainstRate,1.53);
 const supercopa=venuePerformance(historyData.calendar,'supercopa',now);
 assert.equal(supercopa.local.played,0);assert.equal(supercopa.local.winRate,null);
 assert.equal(supercopa.away.draws,1);assert.equal(supercopa.away.played,2); // shootout not an extra win
});
test('venue rates are unknown without results, and missing/invalid results reduce coverage',()=>{
 const empty=venuePerformance(calendarData,'all',now);
 assert.equal(empty.total,0);assert.equal(empty.away.winRate,null);assert.equal(empty.coverageComplete,false);
 const modified=structuredClone(historyData.calendar),f=modified.fixtures.find(f=>f.competitionId==='liga-primera');
 f.result.source='https://example.com/not-official';
 const split=venuePerformance(modified,'liga-primera',now);
 assert.equal(split.total,29);assert.equal(split.missing,1);assert.equal(split.coverageComplete,false);
});
test('player timeline is chronological, uses match-level values only and does not distribute final totals',()=>{
 const league=scope('liga-primera'),timeline=matchTimeline(zampedri,league);
 assert.equal(timeline.points.length,30);
 assert.deepEqual(timeline.points.map(p=>playedDay(p.fixture)),timeline.points.map(p=>playedDay(p.fixture)).sort());
 assert.deepEqual(timelineCoverage(timeline,'goals'),{known:15,expected:30,missing:0});
 assert.equal(timeline.points.reduce((n,p)=>n+(p.metrics.goals??0),0),16);
 assert.equal(playerStatsFor(zampedri,league).metrics.goals.value,30);
 assert.ok(timeline.points.some(p=>p.metrics.goals===null));
 assert.ok(timeline.points.filter(p=>p.metrics.goals!==null).every(p=>p.sources.length));
 assert.equal(timelineCoverage(timeline,'minutes').known,18);
});
test('timeline distinguishes absent, unknown and participating athletes; unregistered players never acquire zeros',()=>{
 const continental=scope('libertadores'),timeline=matchTimeline(zampedri,continental);
 assert.equal(timeline.points.length,8);
 const absent=timeline.points.find(p=>p.appearance==='absent');
 assert.ok(absent);assert.equal(absent.metrics.matches,0);assert.equal(absent.metrics.minutes,0);assert.equal(absent.metrics.goals,0);
 assert.ok(timeline.points.some(p=>p.appearance==='starter'&&p.metrics.minutes===null));
 assert.ok(matchTimeline(reyes,continental).points.every(p=>p.appearance==='unknown'&&p.metrics.matches===null&&p.sources.length===0));
 assert.equal(playerMatchMetrics(zampedri,continental,'not-a-fixture').metrics.matches,null);
 const live=buildPlayerScope({year:2027,now});assert.equal(matchTimeline(zampedri,live).points.length,0);
});
test('graph comparison requires distinct players in the same selected position and keeps partial evidence separate',()=>{
 const league=scope('liga-primera');
 const c=positionalComparison(zampedri,rossel,league,'DEL','goals');
 assert.equal(c.rows[0].item.value,30);assert.equal(c.rows[0].item.status,'complete');
 assert.equal(c.rows[1].item.status,'partial');assert.equal(c.bothComplete,false);
 assert.equal(positionalComparison(zampedri,zampedri,league,'DEL','goals'),null);
 assert.equal(positionalComparison(zampedri,reyes,league,'DEL','goals'),null);
 assert.equal(positionalComparison(zampedri,rossel,league,'all','goals'),null);
 assert.equal(positionalComparison(zampedri,rossel,league,'DEL','saves'),null);
});
test('real historical evidence is insufficient to modify 2027 squad priorities or scores',()=>{
 const players=JSON.parse(readFileSync(new URL('../data/editorial.json',import.meta.url),'utf8')).players;
 for(const mode of ['confirmed','projected','rumors'])for(const system of ['4-3-3','4-2-3-1']){
  const plain=analyzeSquad(players,mode,system),augmented=analyzeSquad(players,mode,system,{historyScope:scope('liga-primera')});
  assert.deepEqual(augmented.map(r=>[r.role,r.score,r.priority,r.assigned]),plain.map(r=>[r.role,r.score,r.priority,r.assigned]));
  assert.ok(augmented.every(r=>r.continuity.adjustment===0));
 }
});
test('full comparable prior league totals can add at most ten secondary points, never change assignment or priority',()=>{
 // Synthetic final totals test the completed-evidence gate, not actual 2026 statistics.
 const data=structuredClone(combinedPlayerStatsData),archive=data.seasons[2026];
 archive.matches=[];
 archive.officialTotals=[{playerId:'zampedri',competitionId:'liga-primera',metric:'matches',value:12,checkedOn:'2026-12-27',source:'https://www.campeonatochileno.cl/noticias/test/'},{playerId:'rossel',competitionId:'liga-primera',metric:'matches',value:3,checkedOn:'2026-12-27',source:'https://www.campeonatochileno.cl/noticias/test/'}];
 const league=scope('liga-primera',data),evidence=continuityEvidence([zampedri,rossel],league);
 assert.equal(evidence.ready,true);assert.equal(evidence.average,.25);assert.equal(evidence.adjustment,5);
 const one={...zampedri,roles:['DC']},plain=analyzeSquad([one],'confirmed','4-2-3-1').find(r=>r.role==='DC'),adjusted=analyzeSquad([one],'confirmed','4-2-3-1',{historyScope:league}).find(r=>r.role==='DC');
 assert.equal(adjusted.score,plain.score+2);assert.equal(adjusted.priority,plain.priority);assert.deepEqual(adjusted.assigned,plain.assigned);
 const pending={...rossel,status:'acuerdo'},newPlayer={id:'new-player',name:'Nuevo',status:'oficial',roles:['DEL']};
 for(const incomplete of [[zampedri,pending],[zampedri,newPlayer],[]]){
  const e=continuityEvidence(incomplete,league);assert.equal(e.ready,false);assert.equal(e.adjustment,0);
 }
 assert.equal(continuityEvidence([zampedri],{...league,missing:1}).adjustment,0);
 assert.equal(continuityEvidence([zampedri],{...league,calendar:{...league.calendar,coverage:{'liga-primera':'partial'}}}).adjustment,0);
 assert.equal(continuityEvidence([zampedri],scope('libertadores',data)).adjustment,0);
});
