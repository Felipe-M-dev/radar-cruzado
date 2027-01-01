import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calendarData} from '../public/calendar-data.mjs';
import {leagueRounds,defaultLeagueRound,filterLeagueRounds} from '../public/league-fixture.mjs';
import {futureFixtures,validDay} from '../public/calendar.mjs';
import {validResult,resultsFor} from '../public/competition.mjs';
import {countdownFor} from '../public/home.mjs';
const d=calendarData,rounds=leagueRounds(d),now=Date.parse('2027-01-01T12:00:00Z');
test('complete 2027 league schedule: every club faces every other club exactly once at home and away',()=>{
 assert.equal(rounds.length,30);
 const ids=new Set(),pairs=new Set(),counts=new Map();
 for(const [i,r] of rounds.entries()){
  assert.equal(r.round,i+1);assert.equal(r.matches.length,8);
  const participating=new Set();
  for(const m of r.matches){
   assert.ok(!ids.has(m.id));ids.add(m.id);
   const pair=m.home+'|'+m.away;assert.ok(!pairs.has(pair));pairs.add(pair);
   assert.ok(!participating.has(m.home)&&!participating.has(m.away));participating.add(m.home);participating.add(m.away);
   for(const side of ['home','away']){const c=counts.get(m[side])||{home:0,away:0};c[side]++;counts.set(m[side],c)}
   assert.equal(m.round,r.round);assert.equal(m.phase,'Fecha '+r.round);assert.equal(m.status,'weekend');
   assert.ok(validDay(m.date));assert.equal(m.kickoff,null);assert.equal(m.venue,null);assert.equal(m.result,undefined);
   assert.equal(m.source,d.tournaments['liga-primera'].source);
  }
  assert.equal(participating.size,16);assert.equal(new Set(r.matches.map(m=>m.date)).size,1);
 }
 assert.equal(ids.size,240);assert.equal(counts.size,16);
 for(const c of counts.values())assert.deepEqual(c,{home:15,away:15});
 for(const a of counts.keys())for(const b of counts.keys())if(a!==b)assert.ok(pairs.has(a+'|'+b));
 assert.equal(d.coverage['liga-primera'],'complete');
});
test('UC fixtures retain all official dates and orientation and are shared with the league schedule',()=>{
 const uc=rounds.map(r=>r.matches.find(m=>[m.home,m.away].includes('uc')));
 const expected=[
 ['2027-01-31','deportes-concepcion','away'],['2027-02-07','ohiggins','home'],
 ['2027-02-14','deportes-limache','away'],['2027-02-21','everton','home'],
 ['2027-02-28','palestino','away'],['2027-03-07','audax-italiano','home'],
 ['2027-03-14','nublense','home'],['2027-03-21','san-luis','away'],
 ['2027-04-04','huachipato','home'],['2027-04-11','cobresal','away'],
 ['2027-04-18','universidad-de-chile','away'],['2027-04-25','la-serena','home'],
 ['2027-05-09','colo-colo','home'],['2027-05-16','coquimbo-unido','away'],
 ['2027-05-23','cobreloa','home'],['2027-08-01','deportes-concepcion','home'],
 ['2027-08-08','ohiggins','away'],['2027-08-15','deportes-limache','home'],
 ['2027-08-22','everton','away'],['2027-08-29','palestino','home'],
 ['2027-09-05','audax-italiano','away'],['2027-09-12','nublense','away'],
 ['2027-10-10','san-luis','home'],['2027-10-17','huachipato','away'],
 ['2027-10-24','cobresal','home'],['2027-10-31','universidad-de-chile','home'],
 ['2027-11-07','la-serena','away'],['2027-11-21','colo-colo','away'],
 ['2027-11-28','coquimbo-unido','home'],['2027-12-05','cobreloa','away']
 ];
 assert.deepEqual(uc.map(m=>[m.date,m.home==='uc'?m.away:m.home,m.home==='uc'?'home':'away']),expected);
 const entries=d.tournaments['liga-primera'].fixtures;
 assert.equal(entries.filter(m=>m.fixtureId).length,30);
 assert.equal(entries.filter(m=>!m.fixtureId).length,210);
 for(const m of uc){assert.equal(entries.filter(e=>e.fixtureId===m.id).length,1);assert.equal(d.fixtures.filter(f=>f.id===m.id).length,1)}
 assert.ok(uc.every(m=>countdownFor(m,now)===null&&!validResult(m,d,now)));
 assert.equal(resultsFor(d,'all',now).length,0);
 assert.equal(d.standings['liga-primera'].status,'pending');
 assert.equal(futureFixtures(d,now)[0].competitionId,'supercopa');
 assert.equal(futureFixtures(d,now).find(m=>m.competitionId==='liga-primera').id,uc[0].id);
 assert.equal(futureFixtures(d,now).length,33);
 const clone=structuredClone(d),next=clone.fixtures.find(m=>m.id===uc[0].id);next.status='scheduled';next.kickoff='2027-01-30T23:00:00Z';next.date=null;
 assert.equal(leagueRounds(clone)[0].matches.find(m=>m.id===next.id).kickoff,next.kickoff);
});
test('fixture filters keep matchweek and team independent and select the upcoming round',()=>{
 assert.equal(defaultLeagueRound(rounds,now),1);
 assert.equal(defaultLeagueRound(rounds,Date.parse('2027-02-01T12:00:00Z')),2);
 assert.equal(defaultLeagueRound(rounds,Date.parse('2028-01-01T12:00:00Z')),30);
 assert.equal(filterLeagueRounds(rounds,'11','all')[0].matches.length,8);
 assert.equal(filterLeagueRounds(rounds,'11','uc')[0].matches.length,1);
 assert.equal(filterLeagueRounds(rounds,'all','uc').length,30);
 assert.equal(filterLeagueRounds(rounds,'all','all').flatMap(r=>r.matches).length,240);
});
