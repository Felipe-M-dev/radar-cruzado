import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {historyData} from '../public/history-data.mjs';
import {calendarData} from '../public/calendar-data.mjs';
import {competitionLogos,competitionLabel,tableZones,zoneLabels} from '../public/competition-extras.mjs';
import {broadcastData} from '../public/broadcast-data.mjs';
import {broadcastFor,broadcastLabel} from '../public/broadcast.mjs';
const cal=historyData.calendar,table=cal.standings['liga-primera'].tables[0],last=cal.fixtures.find(m=>m.id==='2026-liga-primera-f30');
test('all competition logos including the separate 2027 edition are local PNGs with traceable source',()=>{
 assert.equal(Object.keys(competitionLogos).length,7);
 for(const [id,logo] of Object.entries(competitionLogos)){
  assert.equal(logo.path,'competitions/'+id+'.png');assert.match(logo.source,/^https:\/\//);
  const b=readFileSync(new URL('../public/'+logo.path,import.meta.url));
  assert.equal(b.toString('hex',0,8),'89504e470d0a1a0a');assert.ok(b.readUInt32BE(16)<=200&&b.readUInt32BE(20)<=100);
 }
});
test('actual final 2026 outcomes reflect cup pathways and not generic rank bands',()=>{
 const z=tableZones(cal,table,'liga-primera');
 assert.equal(z['colo-colo'],'champion');assert.equal(z.uc,'sudamericana');
 assert.equal(z.everton,'libertadores');assert.equal(z['coquimbo-unido'],'libertadores');
 assert.equal(z.nublense,'sudamericana');assert.equal(z['union-la-calera'],'relegation');assert.equal(z['universidad-de-concepcion'],'relegation');
 assert.equal(Object.keys(z).length,10);
 for(const v of Object.values(z))assert.ok(zoneLabels[v]);
 assert.equal(tableZones(calendarData,table,'liga-primera'),null);
 assert.equal(tableZones(cal,table,'copa-liga'),null);
 assert.equal(tableZones(cal,{...table,coverage:'partial'},'liga-primera'),null);
 assert.equal(tableZones(cal,{...table,rows:table.rows.map(r=>r.team==='uc'?{...r,rank:4}:r)},'liga-primera'),null);
});
test('broadcast metadata is pure JSON; fixture identity and Chile-specific scheduling required',()=>{
 const raw=readFileSync(new URL('../public/broadcast-data.mjs',import.meta.url),'utf8');
 const json=raw.slice(raw.indexOf('export const broadcastData = ')+'export const broadcastData = '.length).trim().slice(0,-1);
 assert.deepEqual(JSON.parse(json),broadcastData);
 assert.equal(broadcastFor(last).status,'listed');assert.deepEqual(broadcastFor(last).tv,['TNT Sports Premium']);
 assert.equal(broadcastFor({...last,kickoff:'2026-12-06T16:00:00Z'}).status,'pending');
 assert.equal(broadcastFor({...last,away:'la-serena'}).status,'pending');
 assert.equal(broadcastFor({...last,status:'cancelled'}).status,'pending');
 for(const f of calendarData.fixtures){const b=broadcastFor(f);assert.equal(b.status,'pending');if(f.competitionId==='sudamericana')assert.match(b.rights.label,/ESPN/);else assert.equal(b.rights,null);assert.equal(b.tv,undefined)}
});
test('competition label keeps its text without images, programme rights are not presented as confirmed',()=>{
 const old=globalThis.document;class E{constructor(tag){this.tag=tag;this.children=[];this.textContent=''}append(...n){this.children.push(...n)}}
 globalThis.document={createElement:tag=>new E(tag)};
 try{
  const e=competitionLabel(last,[last.phase]);assert.equal(e.children[0].src,'competitions/liga-primera.png');e.children[0].onerror();assert.equal(e.children[0].hidden,true);assert.match(e.children[1].textContent,/Liga de Primera · Fecha 30/);
  const current=competitionLabel(calendarData.fixtures.find(f=>f.competitionId==='supercopa'));assert.equal(current.children[0].src,'competitions/supercopa-2027.png');
  const historical=competitionLabel(cal.fixtures.find(f=>f.competitionId==='supercopa'));assert.equal(historical.children[0].src,'competitions/supercopa.png');
  const unknown=competitionLabel({competitionId:'unknown',competition:'Otro'});assert.equal(unknown.children.length,1);
  const b=broadcastLabel(calendarData.fixtures[0],{showRights:true});assert.match(b.children[0].textContent,/por confirmar/);assert.match(b.children[1].textContent,/aún no verificado/);
  const h=broadcastLabel(last,{historical:true});assert.match(h.children[1].textContent,/TNT Sports Premium/);
 }finally{globalThis.document=old}
});

test('crest is contained and final table renders zone styling, readable labels and UC highlight',async()=>{
 const css=readFileSync(new URL('../public/styles.css',import.meta.url),'utf8');
 assert.match(css,/\.club-mark\{position:relative;display:block;overflow:hidden/);
 assert.match(css,/\.club-mark>\.club-crest\{position:absolute;inset:0;[^}]*object-fit:contain/);
 const old=globalThis.document;class E{
  constructor(tag){this.tag=tag;this.children=[];this.className='';this._text=''}
  append(...n){this.children.push(...n)}
  replaceChildren(...n){this.children=n}
  setAttribute(){}
  set textContent(v){this._text=String(v)}
  get textContent(){return this._text+this.children.map(c=>c.textContent).join('')}
 }
 globalThis.document={createElement:tag=>new E(tag)};
 const walk=(n,p)=>[...(p(n)?[n]:[]),...n.children.flatMap(c=>walk(c,p))];
 try{
  const {renderStandings}=await import('../public/competition-ui.mjs');
  const root=new E('div');renderStandings(root,cal,'liga-primera',Date.parse('2026-12-28T22:00:00Z'));
  assert.equal(walk(root,n=>n.tag==='tr'&&n.className.includes('zone-relegation')).length,2);
  assert.equal(walk(root,n=>n.tag==='tr'&&n.className.includes('zone-champion')).length,1);
  const uc=walk(root,n=>n.tag==='tr'&&n.className.includes('standing-uc'))[0];
  assert.match(uc.className,/zone-sudamericana/);
  assert.match(uc.textContent,/Sudamericana 2027/);
  assert.match(root.textContent,/Destinos internacionales/);
 }finally{globalThis.document=old}
});
