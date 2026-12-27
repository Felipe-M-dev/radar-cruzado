import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lineup,official,eligible,slots} from '../public/engine.mjs';
const {players}=JSON.parse(readFileSync(new URL('./fixtures/editorial_baseline.json',import.meta.url),'utf8'));
test('11 unique roles and no duplicated starters',()=>{for(const mode of ['confirmed','projected','rumors']){const {starters,bench}=lineup(players,mode);assert.equal(starters.length,11);let ids=starters.map(x=>x.player?.id).filter(Boolean);assert.equal(new Set(ids).size,ids.length);assert(bench.every(p=>!ids.includes(p.id)));for(const s of starters){if(s.player)assert(s.player.roles.includes(s.role))}}});
test('confirmed excludes pending, cantera, and exits',()=>{assert(lineup(players,'confirmed').starters.every(x=>!x.player||official(x.player)));assert(!eligible(players.find(x=>x.id==='reyes'),'confirmed'));assert(!eligible(players.find(x=>x.id==='cuevas'),'rumors'))});
test('projection selects agreed keeper and midfielder',()=>{const l=lineup(players,'projected').starters;assert.equal(l.find(x=>x.role==='POR').player.id,'reyes');assert.equal(l.find(x=>x.role==='MD').player.id,'metilli')});
test('missing role becomes vacant; flexible players not duplicated',()=>{const l=lineup([{id:'a',status:'vigente',roles:['CI','CD'],ranks:{CI:95,CD:90}}],'confirmed').starters;assert.equal(l.filter(s=>s.player).length,1);assert.equal(l.find(x=>x.role==='CI').player.id,'a')});
test('bench remains official in every mode; pending and youth stay separate',()=>{
  for(const mode of ['confirmed','projected','rumors']){
    const l=lineup(players,mode), picked=new Set(l.starters.map(s=>s.player?.id));
    assert.deepEqual(l.bench.map(p=>p.id).sort(),players.filter(p=>official(p)&&!picked.has(p.id)).map(p=>p.id).sort());
    assert(l.pending.every(p=>['acuerdo','negociacion','rumor','renovacion_pendiente'].includes(p.status)&&!picked.has(p.id)));
    assert(l.cantera.every(p=>p.status==='cantera'));
    assert(!l.pending.some(p=>p.id==='cuevas'));
  }
});
test('alternatives use best role once, no starter duplicates, no unconfirmed in official view',()=>{
  for(const mode of ['confirmed','projected','rumors']){
    const l=lineup(players,mode), picked=new Set(l.starters.map(s=>s.player?.id));
    const alternatives=Object.entries(l.alternatives).flatMap(([role,ps])=>{
      assert(ps.length<=2);
      for(const p of ps){assert(p.roles.includes(role));assert(!picked.has(p.id));if(mode==='confirmed')assert(official(p))}
      return ps.map(p=>p.id);
    });
    assert.equal(new Set(alternatives).size,alternatives.length);
  }
});
test('Pablo Ruiz stays below Valencia in projection and rumor view, not official',()=>{
  for(const mode of ['projected','rumors']){
    const l=lineup(players,mode);
    assert.equal(l.starters.find(s=>s.role==='MCD').player.id,'valencia');
    const ruiz=l.alternatives.MCD.find(p=>p.id==='ruiz');
    assert(ruiz);assert(!official(ruiz));assert(ruiz.contradiction);
  }
  assert(!Object.values(lineup(players,'confirmed').alternatives).flat().some(p=>p.id==='ruiz'));
});

test('current editorial snapshot still yields unique and valid confirmed selections',()=>{
  const current=JSON.parse(readFileSync(new URL('../data/editorial.json',import.meta.url),'utf8')).players;
  for(const mode of ['confirmed','projected','rumors']){
    const l=lineup(current,mode), ids=l.starters.map(s=>s.player?.id).filter(Boolean);
    assert.equal(l.starters.length,11);assert.equal(ids.length,new Set(ids).size);
    assert(l.bench.every(p=>official(p)&&!ids.includes(p.id)));
    if(mode==='confirmed')assert(l.starters.every(s=>!s.player||official(s.player)));
  }
});
