import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lineup,official,eligible,slots} from '../public/engine.mjs';
const {players}=JSON.parse(readFileSync(new URL('../data/editorial.json',import.meta.url),'utf8'));
test('11 unique roles and no duplicated starters',()=>{for(const mode of ['confirmed','projected','rumors']){const {starters,bench}=lineup(players,mode);assert.equal(starters.length,11);let ids=starters.map(x=>x.player?.id).filter(Boolean);assert.equal(new Set(ids).size,ids.length);assert(bench.every(p=>!ids.includes(p.id)));for(const s of starters){if(s.player)assert(s.player.roles.includes(s.role))}}});
test('confirmed excludes pending, cantera, and exits',()=>{assert(lineup(players,'confirmed').starters.every(x=>!x.player||official(x.player)));assert(!eligible(players.find(x=>x.id==='reyes'),'confirmed'));assert(!eligible(players.find(x=>x.id==='cuevas'),'rumors'))});
test('projection selects agreed keeper and midfielder',()=>{const l=lineup(players,'projected').starters;assert.equal(l.find(x=>x.role==='POR').player.id,'reyes');assert.equal(l.find(x=>x.role==='MD').player.id,'metilli')});
test('missing role becomes vacant; flexible players not duplicated',()=>{const l=lineup([{id:'a',status:'vigente',roles:['CI','CD'],ranks:{CI:95,CD:90}}],'confirmed').starters;assert.equal(l.filter(s=>s.player).length,1);assert.equal(l.find(x=>x.role==='CI').player.id,'a')});
