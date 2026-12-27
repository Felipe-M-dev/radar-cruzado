import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lineup,pendingStatus} from '../public/engine.mjs';
import {sportingData} from '../public/sports-data.mjs';
import {pendingOverview,ageAt,profileFor,statsFor,seasonStatStatus,fixtureFor,fixturesFor} from '../public/sports.mjs';
const {players}=JSON.parse(readFileSync(new URL('./fixtures/editorial_baseline.json',import.meta.url),'utf8'));
const player=id=>players.find(p=>p.id===id);
const baselineCalendar=JSON.parse(readFileSync(new URL('./fixtures/calendar_baseline.json',import.meta.url),'utf8'));

test('all pending players including projected starters are visible across modes',()=>{
  for (const mode of ['confirmed','projected','rumors']){
    const l=lineup(players,mode);
    const p=pendingOverview(players,l.starters);
    assert.equal(p.length,players.filter(pendingStatus).length);
    assert.equal(new Set(p.map(x=>x.id)).size,p.length);
    assert.equal(p.filter(x=>x.status==='acuerdo').length,3);
    assert.equal(p.some(x=>x.id==='cuevas'),false);
    assert.equal(p.find(x=>x.id==='reyes').inProjectedXI,mode!=='confirmed');
  }
});
test('verified numbers are references unless assigned for the current season',()=>{
  assert.equal(profileFor(player('zampedri')).dorsal,9);
  assert.equal(profileFor(player('zampedri')).dorsalStatus,'reference');
  assert.equal(profileFor(player('reyes')).dorsal,null);
  const data=structuredClone(sportingData);
  data.profiles.zampedri.number=10;data.profiles.zampedri.numberSeason=2027;
  assert.equal(profileFor(player('zampedri'),data).dorsal,10);
  assert.equal(profileFor(player('zampedri'),data).dorsalStatus,'confirmed');
  assert.equal(profileFor(player('zampedri')).age,38);
  assert.equal(ageAt('2000-12-28','2026-12-27'),25);
  assert.equal(ageAt('2000-12-27','2026-12-27'),26);
});
test('new players without profile do not acquire invented shirt or physical data',()=>{
  assert.equal(profileFor({id:'new'}).dorsal,null);
  assert.equal(profileFor({id:'new'}).age,null);
  assert.equal(profileFor({id:'new'}).heightCm,undefined);
});
test('season-zero statistics are initialized only before the season starts',()=>{
  assert.ok(statsFor(player('zampedri'),sportingData,Date.parse('2026-12-27')).every(s=>s.value===0));
  const baselineSports={...sportingData,fixtures:baselineCalendar.fixtures};
  assert.equal(seasonStatStatus(baselineSports,Date.parse('2027-01-10T12:00:00Z')),'unverified');
  assert.ok(statsFor(player('zampedri'),baselineSports,Date.parse('2027-01-10T12:00:00Z')).every(s=>s.value===null));
  assert.ok(statsFor(player('bernedo')).some(s=>s.key==='cleanSheets'));
  assert.ok(!statsFor(player('zampedri')).some(s=>s.key==='cleanSheets'));
  const data=structuredClone(sportingData);
  data.season.status='active';
  data.season.statistics.zampedri={matches:1,goals:1};
  assert.equal(statsFor(player('zampedri'),data).find(s=>s.key==='goals').value,1);
  assert.equal(statsFor(player('zampedri'),data).find(s=>s.key==='assists').value,null);
});
test('fixture pending is honest; future confirmed matches populate both teams',()=>{
  const data=structuredClone(sportingData);
  data.fixtures=[];
  assert.equal(fixtureFor(data),null);
  delete data.fixtures;
  data.teams.rival={name:'Equipo de prueba',crest:'crests/example.png'};
  data.nextMatch={home:'rival',away:'uc',kickoff:'2027-02-01T20:00:00Z',competition:'Prueba',source:'https://example.com/fixture'};
  const before=Date.parse('2027-01-01T00:00:00Z');
  assert.equal(fixtureFor(data,before).awayTeam.name,'Universidad Católica');
  assert.equal(fixtureFor(data,Date.parse('2027-02-02')),null);
  data.nextMatch.home='unknown';
  assert.equal(fixtureFor(data,before),null);
});

test('official international calendar selects the next valid future fixture in order',()=>{
  const before=Date.parse('2026-12-27T00:00:00Z');
  const data={...structuredClone(sportingData),...structuredClone(baselineCalendar)};
  data.fixtures.reverse();
  data.fixtures.push({...data.fixtures[0],home:'unknown',kickoff:'2027-01-01T00:00:00Z'});
  const matches=fixturesFor(data,before);
  assert.equal(matches.length,2);
  assert.equal(matches[0].home,'uc');
  assert.equal(matches[0].away,'la-serena');
  assert.equal(matches[0].kickoff,'2027-02-25T22:00:00Z');
  assert.equal(matches[0].venue,'Claro Arena');
  assert.equal(matches[1].kickoff,'2027-03-04T22:00:00Z');
  assert.equal(matches[1].venue,null);
  assert.equal(fixtureFor(data,Date.parse('2027-02-25T22:00:00Z')).home,'la-serena');
  assert.equal(fixtureFor(data,Date.parse('2027-03-05T00:00:00Z')),null);
  for(const team of Object.values(data.teams)){
    assert.ok(readFileSync(new URL('../public/'+team.crest,import.meta.url)).length>0);
  }
});
