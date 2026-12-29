import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {calendarData} from '../public/calendar-data.mjs';
import {validResult,validStandingTable} from '../public/competition.mjs';
import {futureFixtures,undatedFixtures,fixtureDateLabel,validDay,validKickoff,coverageNote,chileDay} from '../public/calendar.mjs';
const officialHosts=['cruzados.cl','www.cruzados.cl','campeonatochileno.cl','www.campeonatochileno.cl','conmebol.com','www.conmebol.com','gol.conmebol.com','anfp.cl','www.anfp.cl'];
const officialSource=s=>{
 try{const u=new URL(s);return u.protocol==='https:'&&officialHosts.includes(u.hostname)&&!u.port&&!u.username&&!u.password&&u.pathname.length>1}catch{return false}
};
const keyPattern=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const coverageIds=['liga-primera','copa-chile','copa-liga','sudamericana','supercopa'];
const baseline=JSON.parse(readFileSync(new URL('./fixtures/calendar_baseline.json',import.meta.url),'utf8'));
test('calendar data is a pure JSON literal with official sources and stable identities',()=>{
 const raw=readFileSync(new URL('../public/calendar-data.mjs',import.meta.url),'utf8').trim();
 assert.ok(raw.startsWith('export const calendarData = ')&&raw.endsWith(';'));
 assert.deepEqual(JSON.parse(raw.slice('export const calendarData = '.length,-1)),calendarData);
 const d=calendarData;
 assert.equal(d.season,2027);assert.ok(validDay(d.checkedOn));
 assert.deepEqual(Object.keys(d.coverage).sort(),coverageIds.slice().sort());
 for(const v of Object.values(d.coverage))assert.ok(['pending','partial','complete'].includes(v));
 assert.ok(Object.hasOwn(d.teams,'uc'));
 for(const [id,t] of Object.entries(d.teams)){
  assert.ok(keyPattern.test(id)&&typeof t.name==='string'&&t.name.trim()&&typeof t.short==='string'&&t.short.trim()&&t.short.length<=8);
  if(t.crest!==null){
   assert.ok(/^crests\/[a-z0-9-]+\.png$/.test(t.crest)&&existsSync(new URL('../public/'+t.crest,import.meta.url)));
   assert.ok(officialSource(t.source)||typeof t.source==='string'&&t.source.startsWith('https://commons.wikimedia.org/wiki/File:'));
  }else assert.equal(t.source,null);
 }
 const ids=new Set(),matches=new Set();
 for(const f of d.fixtures){
  assert.ok(keyPattern.test(f.id)&&f.id.startsWith(d.season+'-')&&!ids.has(f.id));ids.add(f.id);
  assert.ok(Object.hasOwn(d.teams,f.home)&&Object.hasOwn(d.teams,f.away)&&f.home!==f.away&&[f.home,f.away].includes('uc'));
  assert.ok(coverageIds.includes(f.competitionId)&&d.coverage[f.competitionId]!=='pending');
  assert.ok(typeof f.competition==='string'&&f.competition.trim()&&typeof f.phase==='string'&&f.phase.trim());
  const key=[f.competitionId,f.phase,f.home,f.away].join('|');assert.ok(!matches.has(key));matches.add(key);
  assert.ok(officialSource(f.source));
  assert.ok(f.venue===null||typeof f.venue==='string'&&f.venue.trim());
  assert.ok(['scheduled','date_only','weekend','undated','postponed','cancelled','played'].includes(f.status));
  if(f.status==='scheduled'){
   assert.ok(validKickoff(f.kickoff)&&chileDay(Date.parse(f.kickoff)).startsWith(String(d.season)));assert.equal(f.date,null);
  }else if(f.status==='played'){
   assert.ok(validResult(f,d,Date.parse(d.checkedOn+'T23:59:59Z')+4*3600000),'played must have a verified score and exact date or UTC kickoff');
  }else if(f.status==='date_only'||f.status==='weekend'){
   assert.ok(validDay(f.date)&&f.date.startsWith(String(d.season)));assert.equal(f.kickoff,null);
  }else{assert.equal(f.date,null);assert.equal(f.kickoff,null)}
  if(f.status!=='played')assert.ok(f.result===null||f.result===undefined,'unplayed match cannot have a final result');
 }
 assert.deepEqual(Object.keys(d.standings).sort(),coverageIds.slice().sort());
 for(const entry of Object.values(d.standings)){
  assert.ok(['pending','not_applicable','published'].includes(entry.status)&&Array.isArray(entry.tables));
  if(entry.status==='pending')assert.equal(entry.tables.length,0);
  if(entry.status==='published')assert.ok(entry.tables.length>0);
  if(entry.status==='not_applicable')assert.ok(typeof entry.phase==='string'&&entry.phase.trim()&&officialSource(entry.source));
  const tableIds=new Set();
  for(const table of entry.tables){assert.ok(validStandingTable(table,d,Date.parse(d.checkedOn+'T23:59:59Z')+4*3600000));assert.ok(!tableIds.has(table.id));tableIds.add(table.id)}
 }
});
test('future calendar reorders when earlier national dates are added and excludes elapsed or cancelled fixtures',()=>{
 const d=structuredClone(baseline),original=d.fixtures[0];
 d.fixtures.push({...original,id:'test-national',competition:'Liga de Primera',status:'date_only',date:'2027-02-01',kickoff:null});
 d.fixtures.push({...original,id:'cancelled',status:'cancelled',kickoff:null});
 d.fixtures.push({...original,id:'postponed',status:'postponed',kickoff:null});
 d.fixtures.push({...original,id:'played',status:'played',kickoff:'2027-01-01T00:00:00Z'});
 const before=Date.parse('2027-01-01T00:00:00Z');
 assert.equal(futureFixtures(d,before)[0].id,'test-national');
 assert.equal(futureFixtures(d,before).length,3);
 assert.deepEqual(undatedFixtures(d).map(f=>f.id),['postponed']);
 assert.match(fixtureDateLabel(futureFixtures(d,before)[0]),/hora por confirmar/);
 assert.equal(futureFixtures(d,Date.parse(original.kickoff))[0].id,d.fixtures[1].id);
});
test('date-only is interpreted in Chile and weekend dates are never represented as scheduled kickoffs',()=>{
 const d=structuredClone(baseline);d.fixtures=[{...d.fixtures[0],status:'weekend',date:'2027-02-07',kickoff:null}];
 assert.equal(futureFixtures(d,Date.parse('2027-02-08T02:00:00Z')).length,1);
 assert.equal(futureFixtures(d,Date.parse('2027-02-08T04:00:00Z')).length,0);
 assert.match(fixtureDateLabel(d.fixtures[0]),/día y horario por confirmar/);
 assert.equal(validDay('2027-02-30'),false);assert.equal(validKickoff('2027-02-30T00:00:00Z'),false);
 assert.equal(validKickoff('2027-02-25T19:00:00-03:00'),false);assert.match(fixtureDateLabel(baseline.fixtures[0]),/19:00/);
});
test('coverage labels preserve incomplete competition coverage without confusing review with live updates',()=>{
 assert.match(coverageNote(baseline.coverage),/aún no está incorporada/);
 assert.match(coverageNote({...baseline.coverage,'liga-primera':'partial'}),/Calendario parcial/);
 assert.match(coverageNote(Object.fromEntries(coverageIds.map(k=>[k,'complete']))),/sujeto a reprogramaciones/);
});
test('local UC crest has its correct non-distorted width-to-height ratio',()=>{
 const bytes=readFileSync(new URL('../public/crests/uc.png',import.meta.url));
 assert.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a');
 const ratio=bytes.readUInt32BE(16)/bytes.readUInt32BE(20);
 assert.ok(ratio>.70&&ratio<.86);
});

test('Supercopa 2027 has two programmed semifinals and a conditional date-only final, but only UC counts in its calendar',()=>{
 const d=calendarData,t=d.tournaments.supercopa;
 const [first,reference,final]=t.fixtures;
 const second=d.fixtures.find(f=>f.id===reference.fixtureId);
 assert.ok(officialSource(t.source));
 assert.deepEqual([first.home,first.away,second.home,second.away],['coquimbo-unido','universidad-de-chile','colo-colo','uc']);
 assert.equal(first.kickoff,'2027-01-19T21:30:00Z');
 assert.equal(second.kickoff,'2027-01-20T21:30:00Z');
 assert.match(fixtureDateLabel(first),/18:30/);assert.match(fixtureDateLabel(second),/18:30/);
 assert.equal(final.date,'2027-01-24');assert.equal(final.kickoff,null);
 assert.equal(final.home,null);assert.equal(final.away,null);assert.match(fixtureDateLabel(final),/hora por confirmar/);
 const upcoming=futureFixtures(d,Date.parse('2026-12-29T00:00:00Z'));
 assert.equal(upcoming[0].id,second.id);
 assert.equal(upcoming.filter(m=>m.competitionId==='supercopa').length,1);
 assert.equal(d.standings.supercopa.status,'not_applicable');
 assert.match(coverageNote(d.coverage),/Calendario parcial/);
});
