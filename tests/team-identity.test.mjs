import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {historyData} from '../public/history-data.mjs';
import {leagueHistoryData} from '../public/league-history-data.mjs';
import {teamIdentity,matchIdentity} from '../public/team-identity.mjs';
test('all sixteen historical league clubs have local PNGs and provenance',()=>{
 assert.equal(leagueHistoryData.teams.length,16);
 for(const id of leagueHistoryData.teams){
  const t=historyData.calendar.teams[id];
  assert.equal(t.crest,'crests/'+id+'.png');
  assert.equal(new URL(t.source).hostname,'www.campeonatochileno.cl');
  const bytes=readFileSync(new URL('../public/'+t.crest,import.meta.url));
  assert.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a');
  if(!['uc','la-serena'].includes(id)){
   assert.ok(bytes.readUInt32BE(16)<=192&&bytes.readUInt32BE(20)<=192);
   assert.ok(bytes.length<40000);
  }
 }
});
class Element{
 constructor(tag){this.tag=tag;this.children=[];this.textContent=''}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes}
}
test('crest reuse uses exact IDs; absent and broken images retain readable names',()=>{
 const old=globalThis.document;
 globalThis.document={createElement:tag=>new Element(tag)};
 try{
  const team={name:'Colo-Colo',short:'CC',crest:null};
  let node=teamIdentity(team,{id:'colo-colo'});
  const mark=node.children[0],img=mark.children[0];
  assert.equal(img.src,'crests/colo-colo.png');assert.equal(img.alt,'');
  img.onerror();assert.equal(mark.children[0].textContent,'CC');assert.equal(node.children[1].textContent,'Colo-Colo');
  node=teamIdentity(team,{id:'unknown'});assert.equal(node.children[0].children[0].textContent,'CC');
  node=teamIdentity({...team,crest:'https://example.org/crest.png'});assert.equal(node.children[0].children[0].textContent,'CC');
  const m=matchIdentity({home:'uc',away:'colo-colo',homeTeam:{name:'Universidad Católica'},awayTeam:team},'2 – 1');
  assert.equal(m.children[1].textContent,'2 – 1');assert.equal(m.children[0].children[0].children[0].src,'crests/uc.png');
 }finally{globalThis.document=old}
});
test('Three market sources are linked with separate priorities and RSS remains an aggregator',()=>{
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 assert.match(html,/href="https:\/\/x\.com\/CLMerlo"[^>]*><strong>César Luis Merlo · @CLMerlo<\/strong><small>Fuente prioritaria · reportes no oficiales/);
 const feeds=JSON.parse(readFileSync(new URL('../data/feeds.json',import.meta.url),'utf8'));
 const merlo=feeds.find(f=>f.name.includes('Merlo'));
 assert.equal(merlo.kind,'aggregator');assert.equal(new URL(merlo.url).hostname,'news.google.com');
 assert.match(new URL(merlo.url).searchParams.get('q'),/CLMerlo/);
 assert.match(html,/href="https:\/\/x\.com\/M_EscobarAlvear"[^>]*><strong>@M_EscobarAlvear<\/strong><small>Fuente prioritaria · reportes no oficiales/);
 assert.match(html,/href="https:\/\/x\.com\/BSampieri"[^>]*><strong>@BSampieri<\/strong><small>Fuente complementaria · reportes no oficiales/);
 for(const handle of ['CLMerlo','M_EscobarAlvear','BSampieri']){
   const feed=feeds.find(f=>new URL(f.url).searchParams.get('q')?.includes(handle));
   assert.ok(feed,handle);
   assert.equal(feed.kind,'aggregator');
   assert.equal(new URL(feed.url).hostname,'news.google.com');
   assert.match(new URL(feed.url).searchParams.get('q'),/Universidad Católica/);
 }

});

test('all four international Libertadores 2026 rivals have local official-source crests and reuse them by ID',()=>{
 const data=historyData.calendar;
 const rivals=new Set(data.fixtures.filter(m=>m.competitionId==='libertadores').flatMap(m=>[m.home,m.away]).filter(id=>id!=='uc'));
 assert.deepEqual([...rivals].sort(),['barcelona-sc','boca-juniors','cruzeiro','estudiantes']);
 const old=globalThis.document;
 globalThis.document={createElement:tag=>new Element(tag)};
 try{
  for(const id of rivals){
   const t=data.teams[id];
   assert.equal(t.crest,'crests/'+id+'.png');
   const src=new URL(t.source);
   assert.equal(src.hostname,'gol.conmebol.com');assert.match(src.pathname,/^\/assets\/teams\/[0-9a-f-]+\.webp$/);
   const bytes=readFileSync(new URL('../public/'+t.crest,import.meta.url));
   assert.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a');
   assert.ok(bytes.readUInt32BE(16)<=192&&bytes.readUInt32BE(20)<=192);
   assert.ok(bytes.length<75000);
   assert.equal(teamIdentity({...t,crest:null},{id,layout:'stack'}).children[0].children[0].src,t.crest);
  }
 }finally{globalThis.document=old}
});
