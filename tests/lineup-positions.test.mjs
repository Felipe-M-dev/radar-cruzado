import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createInitialPositionMap} from '../public/lineup-positions-ui.mjs';
import {readFileSync,existsSync} from 'node:fs';
import {lineupPositionsData as evidence} from '../public/lineup-positions-data.mjs';
import {verifiedInitialPositions} from '../public/lineup-positions.mjs';
import {buildPlayerScope} from '../public/player-stats.mjs';
import {playerPhotos,photoLicenseUrl} from '../public/players-data.mjs';
const now=Date.parse('2026-12-29T12:00:00-03:00');
const scope=(competition='libertadores',year=2026,asOf=now)=>buildPlayerScope({competition,year,now:asOf});
test('official initial positions reconcile exactly 88 starters, with consistent directions and formation counts',()=>{
 const s=scope();let count=0;
 for(const id of s.rosterIds){const p=verifiedInitialPositions(s,id);assert.ok(p);count+=p.starts;}
 assert.equal(count,88);
 const mena=verifiedInitialPositions(s,'mena');assert.equal(mena.starts,8);
 assert.deepEqual(mena.zones,[{row:3,col:0,label:'Defensa · izquierda',count:8}]);
 assert.deepEqual(mena.formations,[['4-1-4-1',6],['4-2-3-1',2]]);
 assert.deepEqual(verifiedInitialPositions(s,'bernedo').zones,[{row:4,col:1,label:'Portería · centro',count:8}]);
 assert.equal(verifiedInitialPositions(s,'zampedri').starts,7);
 assert.equal(verifiedInitialPositions(s,'valdes').starts,0);
 assert.deepEqual(verifiedInitialPositions(scope('all'),'mena'),mena);
});
test('unreviewed, other competition and invalid diagrams never create positional evidence',()=>{
 assert.equal(verifiedInitialPositions(scope('all',2026,Date.parse('2026-12-28T12:00:00-03:00')),'mena'),null);
 assert.equal(verifiedInitialPositions(scope('all',2027),'mena'),null);
 assert.equal(verifiedInitialPositions(scope('liga'),'mena'),null);
 for(const mutate of [
  e=>delete e.matches['2026-libertadores-f01'],
  e=>e.matches['2026-libertadores-f01'].source='https://example.com/fake',
  e=>e.matches['2026-libertadores-f01'].side='away',
  e=>e.matches['2026-libertadores-f01'].players.mena.x=101,
  e=>e.matches['2026-libertadores-f01'].players.mena={...e.matches['2026-libertadores-f01'].players.bernedo},
  e=>e.matches['2026-libertadores-f01'].formation='4-2-2-1',
  e=>{const p=e.matches['2026-libertadores-f01'].players;p.unknown=p.mena;delete p.mena}
 ]){const e=structuredClone(evidence);mutate(e);assert.equal(verifiedInitialPositions(scope(),'mena',e),null)}
});
test('four additional portraits are local WebP with source, author, license and transformation credit',()=>{
 for(const id of ['medel','mena','zuqui','farias']){
  const p=playerPhotos[id],file=new URL('../public/'+p.photo,import.meta.url);
  assert.ok(existsSync(file));assert.equal(readFileSync(file).subarray(8,12).toString(),'WEBP');
  assert.match(p.photoSource,/^https:\/\/commons\.wikimedia\.org\//);
  assert.ok(p.photoAuthor);assert.match(p.photoChanges,/recortada/);
  assert.match(photoLicenseUrl(p.photoLicense),/^https:\/\/creativecommons\.org\/licenses\/by-sa\/(2|3|4)\.0\/$/);
 }
 assert.equal(photoLicenseUrl('unknown'),null);
});

test('positional map renders labelled counts and official links, not a heatmap or inferred substitute zones',()=>{
 const previous=globalThis.document;
 class Element{
  constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.textContent=''}
  append(...nodes){this.children.push(...nodes)}
  setAttribute(k,v){this.attrs[k]=v}
 }
 const walk=(n,p)=>[...(p(n)?[n]:[]),...n.children.flatMap(x=>walk(x,p))];
 globalThis.document={createElement:tag=>new Element(tag)};
 try{
  const map=createInitialPositionMap({id:'mena'},scope());
  assert.equal(walk(map,n=>n.className==='initial-position-mark')[0].textContent,'8');
  assert.match(walk(map,n=>n.attrs.role==='img')[0].attrs['aria-label'],/Defensa · izquierda: 8/);
  assert.equal(walk(map,n=>n.tag==='a').length,8);
  assert.ok(walk(map,n=>n.textContent.includes('no un mapa de calor')).length);
  const unused=createInitialPositionMap({id:'valdes'},scope());
  assert.equal(walk(unused,n=>n.className==='initial-position-mark').length,0);
  assert.equal(createInitialPositionMap({id:'mena'},scope('all',2027)),null);
 }finally{globalThis.document=previous}
});
