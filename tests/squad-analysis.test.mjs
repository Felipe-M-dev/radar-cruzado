import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recommend,analyzeSquad,systems} from '../public/squad-analysis.mjs';
import {enrichPlayers,positionEvidence} from '../public/positions-data.mjs';
import {slotsFor,tacticalRows} from '../public/tactics.mjs';
import {lineup,official} from '../public/engine.mjs';
import {readFileSync} from 'node:fs';
const players=JSON.parse(readFileSync(new URL('../data/editorial.json',import.meta.url))).players;
const modes=['confirmed','projected','rumors'];
test('recommendations use scenario and selected formation, not static needs',()=>{
 assert.notDeepEqual(recommend(players,'confirmed','4-2-3-1'),recommend(players,'rumors','4-2-3-1'));
 assert.notDeepEqual(recommend(players,'confirmed','4-2-3-1'),recommend(players,'confirmed','4-3-3'));
});
test('academy and exits do not fill senior slots',()=>{
 const p={id:'x',roles:['POR'],status:'cantera'};
 assert.equal(analyzeSquad([p]).find(r=>r.role==='POR').covered,0);
 assert.equal(analyzeSquad([{...p,status:'salida_reportada'}]).find(r=>r.role==='POR').covered,0);
});
test('mediapunta requires evidence; existing profiles supply documented options',()=>{
 assert.equal(analyzeSquad([{id:'unknown',roles:['MI'],status:'vigente'}],'confirmed','4-2-3-1').find(r=>r.role==='MO').covered,0);
 const p=enrichPlayers(players);
 for(const id of ['palavecino','metilli','giani','martinez'])assert.ok(p.find(x=>x.id===id).roles.includes('MO')&&positionEvidence[id].source.startsWith('https://'));
 assert.ok(analyzeSquad(players,'confirmed','4-2-3-1').find(r=>r.role==='MO').covered>0);
});
test('all systems allocate each player at most once across starters and reserves',()=>{
 for(const system of Object.keys(systems))for(const mode of modes){
  const rows=analyzeSquad(players,mode,system),ids=rows.flatMap(r=>r.assigned.map(x=>x.id));
  assert.equal(ids.length,new Set(ids).size);
  assert.equal(rows.reduce((a,r)=>a+r.target,0),23);
  assert.equal(rows.reduce((a,r)=>a+r.required,0),11);
  for(const r of rows){assert.ok(r.covered<=r.target&&r.starters<=r.required&&r.confirmed+r.pending===r.covered);assert.ok(r.score>=0&&r.score<=100);if(mode==='confirmed')assert.equal(r.pending,0);}
 }
});
test('allocation handles flexible players without sacrificing a specialist slot',()=>{
 const sample=[{id:'flex',roles:['POR','DC'],status:'vigente'},{id:'keeper',roles:['POR'],status:'vigente'}];
 const rows=analyzeSquad(sample);assert.equal(rows.find(r=>r.role==='POR').starters,1);assert.equal(rows.find(r=>r.role==='DC').starters,1);
});
test('central defenders are grouped but a single-sided pair cannot cover both starters',()=>{
 const rows=analyzeSquad([{id:'a',roles:['CI'],status:'vigente'},{id:'b',roles:['CI'],status:'vigente'}]);
 const r=rows.find(x=>x.role==='DFC');assert.equal(r.starters,1);assert.equal(r.priority,'Alta');
});
test('formation slots and lineup are unique, complete and compatible in both systems',()=>{
 for(const system of Object.keys(tacticalRows))for(const mode of modes){
  const slots=slotsFor(system),result=lineup(enrichPlayers(players),mode,slots);
  assert.equal(slots.length,11);assert.equal(new Set(slots.map(s=>s.role)).size,11);
  const ids=result.starters.map(s=>s.player?.id).filter(Boolean);
  assert.equal(ids.length,new Set(ids).size);
  for(const s of result.starters)if(s.player){assert.ok(s.positions.some(r=>s.player.roles.includes(r)));if(mode==='confirmed')assert.ok(official(s.player))}
  const altIds=Object.values(result.alternatives).flat().map(p=>p.id);
  assert.equal(altIds.length,new Set(altIds).size);assert.ok(altIds.every(id=>!ids.includes(id)));
 }
});
test('positional enrichment preserves the editorial records and is idempotent',()=>{
 const original=JSON.stringify(players), enriched=enrichPlayers(players);
 assert.equal(JSON.stringify(players),original);
 assert.deepEqual(enrichPlayers(enriched),enriched);
 assert.deepEqual(enriched.map(p=>[p.id,p.status,p.source_url]),players.map(p=>[p.id,p.status,p.source_url]));
});
test('a new official specialist improves coverage of a deficient position',()=>{
 const r=p=>analyzeSquad(p,'confirmed','4-2-3-1').find(x=>x.role==='MCD');
 const before=r(players),after=r([...players,{id:'new-pivot',roles:['MCD'],status:'oficial',ranks:{MCD:90}}]);
 assert.ok(after.covered>before.covered);
 assert.ok(after.score<before.score);
});
