import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {slots,lineup,official} from '../public/engine.mjs';
import {formationRows,positionNames,filterPlayers,pageInfo,projectedSummary,connectionLabel} from '../public/ui.mjs';
const {players}=JSON.parse(readFileSync(new URL('./fixtures/editorial_baseline.json',import.meta.url),'utf8'));

test('visual rows contain every engine position exactly once',()=>{
  const roles=formationRows.flatMap(r=>r.roles);
  assert.equal(roles.length,11);
  assert.deepEqual(roles,slots.map(s=>s.role));
  assert.equal(new Set(roles).size,11);
  assert.ok(roles.every(role=>positionNames[role]));
});
test('market summary filters match confirmed and rumor counts',()=>{
  assert.deepEqual(filterPlayers(players,'','group-confirmed'),players.filter(official));
  assert.deepEqual(filterPlayers(players,'','group-rumors'),players.filter(p=>['negociacion','rumor'].includes(p.status)));
  assert.ok(filterPlayers(players,'gonzalez').some(p=>p.name.includes('González')));
  assert.ok(filterPlayers(players,'','all','POR').every(p=>p.roles.includes('POR')));
});
test('pagination preserves rows and never creates duplicates',()=>{
  const first=pageInfo(players,12),second=pageInfo(players,24),all=pageInfo(players,100);
  assert.equal(first.visible.length,12);assert.equal(first.more,true);
  assert.deepEqual(second.visible.slice(0,12),first.visible);
  assert.equal(all.more,false);assert.equal(all.count,players.length);
  assert.deepEqual(pageInfo([],12),{count:0,visible:[],more:false});
});
test('formation summary distinguishes official, pending and vacant',()=>{
  for(const mode of ['confirmed','projected','rumors']){
    const c=projectedSummary(lineup(players,mode).starters);
    assert.equal(c.confirmed+c.pending+c.vacant,11);
    if(mode==='confirmed')assert.equal(c.pending,0);
  }
  assert.equal(projectedSummary(lineup([]).starters).vacant,11);
});
test('offline view never calls cached live data a demo',()=>{
  assert.equal(connectionLabel(null,false).label,'Demostración');
  assert.equal(connectionLabel(null,false,true).label,'API sin conexión');
  assert.equal(connectionLabel({last_checked_at:'2026-12-27T00:00:00Z',status:'partial'},true).className,'partial');
  assert.equal(connectionLabel({last_checked_at:'2026-12-27T00:00:00Z',status:'error'},true).className,'error');
});
