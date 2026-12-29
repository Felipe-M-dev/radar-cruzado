import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {apiFootballArchive as a} from '../public/api-football-data.mjs';
import {referenceMatches,referenceSummary,referencePlayers,renderApiFootballArchive,referenceClub,referencePhase,referenceOutcome} from '../public/api-football-ui.mjs';
import {seasonsFor} from '../public/player-stats.mjs';
import {availableCalendars} from '../public/head-to-head.mjs';

test('API reference archive is separate, has unique identities and reconciles the complete league table',()=>{
 const s=readFileSync(new URL('../public/api-football-data.mjs',import.meta.url),'utf8');
 assert.deepEqual(JSON.parse(s.slice(s.indexOf('{'),s.lastIndexOf('}')+1)),a);
 assert.equal(a.season,2024);
 assert.equal(a.matches.length,244);
 assert.equal(new Set(a.matches.map(m=>m.id)).size,244);
 assert.equal(a.standings.length,16);
 assert.equal(a.matches.filter(m=>m.competition===265).length,240);
 for(const r of a.standings){
   const m=referenceMatches(a,'265',r.team);
   assert.equal(m.length,30);
   assert.deepEqual(referenceSummary(m,r.team),{played:r.played,wins:r.wins,draws:r.draws,losses:r.losses,gf:r.gf,ga:r.ga});
 }
 assert.deepEqual(referenceSummary(referenceMatches(a,'265'),2994),{played:30,wins:13,draws:7,losses:10,gf:44,ga:34});
 assert.equal(referenceMatches(a,'267').length,3);
 assert.equal(referenceMatches(a,'11').length,1);
 assert.equal(referenceMatches(a,'all').length,34);
 assert.equal(referenceClub(2994).id,'uc');
 assert.equal(referenceClub(2319).id,'deportes-iquique');
 for(const id of Object.keys(a.teams)){
   const club=referenceClub(id);assert.ok(club.id,id);
   assert.equal(club.team.crest,'crests/'+club.id+'.png');
   const png=readFileSync(new URL('../public/'+club.team.crest,import.meta.url));
   assert.equal(png.subarray(1,4).toString(),'PNG');
   assert.ok(png.readUInt32BE(16)>0&&png.readUInt32BE(20)>0);
 }
 assert.equal(referenceClub(999999).id,null);
 assert.equal(referenceClub(999999).team.crest,undefined);
 assert.equal(referencePhase('Regular Season - 30'),'Fecha 30');
 assert.equal(referencePhase('Regional 8th finals'),'Octavos de final regionales');
 assert.equal(referenceOutcome(referenceMatches(a,'all')[0],2994),'D');
 assert.ok(!seasonsFor().map(String).includes('2024'));
 assert.ok(!availableCalendars().some(c=>Number(c.season)===2024));
});
test('blocked fourth page, nulls, and conflicting Bernedo ID remain separate',()=>{
 assert.deepEqual(a.coverage,{pages:[1,2,3],expectedPages:4,blockedPages:[4],records:60,positiveAppearances:18,zeroAppearances:18,unknownAppearances:24});
 assert.equal(new Set(a.players.map(p=>p.id)).size,60);
 const {participating,other}=referencePlayers(a,'goals');
 assert.equal(participating.length,18);assert.equal(other.length,42);
 assert.equal(participating[0].id,6529);assert.equal(participating[0].metrics.goals,18);
 assert.equal(other.find(p=>p.id===125840).metrics.played,null);
 assert.equal(other.find(p=>p.id===125840).metrics.assists,4);
 assert.equal(other.find(p=>p.id===201905).localCandidate,null);
 assert.equal(other.find(p=>p.id===201905).metrics.played,0);
 assert.equal(a.players.find(p=>p.id===6529).localCandidate,'zampedri');
 assert.ok(a.players.every(p=>!('photo' in p)));
});
test('reference UI switches scopes, preserves unknowns and never labels reference numbers official',()=>{
 class Element{
   constructor(tag){this.tag=tag;this.children=[];this.listeners={};this._text='';this.value='';this.attrs={};}
   set textContent(v){this._text=String(v);this.children=[]}
   get textContent(){return this._text+this.children.map(c=>c.textContent).join('')}
   append(...c){this.children.push(...c)}
   replaceChildren(...c){this._text='';this.children=c}
   setAttribute(k,v){this.attrs[k]=v}
   addEventListener(k,v){this.listeners[k]=v}
 }
 const walk=(n,p)=>[...(p(n)?[n]:[]),...n.children.flatMap(c=>walk(c,p))];
 const old=globalThis.document;
 globalThis.document={createElement:t=>new Element(t)};
 try{
  const root=new Element('section');renderApiFootballArchive(root);
  assert.match(root.textContent,/Temporada 2024/);assert.match(root.textContent,/60 registros recibidos/);
  assert.match(root.textContent,/bloqueó la página 4/);assert.match(root.textContent,/— = sin dato/);
  assert.match(root.textContent,/Zampedri/);
  assert.match(root.textContent,/Fecha 30/);
  assert.doesNotMatch(root.textContent,/Regular Season/);
  assert.ok(walk(root,n=>n.tag==='img'&&n.src==='crests/uc.png').length>0);
  assert.ok(walk(root,n=>n.tag==='img'&&n.src==='competitions/liga-primera.png').length>0);
  assert.ok(walk(root,n=>n.tag==='img'&&n.src==='players/zampedri.webp').length>0);
  assert.ok(walk(root,n=>n.tag==='img'&&n.src==='players/default.svg').length>0);
  const [comp,team,order]=walk(root,n=>n.tag==='select');
  assert.equal(team.disabled,true);
  comp.value='265';comp.listeners.change();assert.equal(team.disabled,false);
  team.value='2315';team.listeners.change();assert.match(root.textContent,/GF 49 · GC 21/);
  comp.value='267';comp.listeners.change();assert.equal(team.value,'2994');assert.equal(team.disabled,true);
  order.value='goals';order.listeners.change();
  const t=walk(root,n=>n.attrs['aria-label']==='Jugadores con apariciones positivas informadas'&&n.tag==='table')[0];
  assert.match(t.children[1].children[0].textContent,/Zampedri/);
  const length=root.children.length;renderApiFootballArchive(root);assert.equal(root.children.length,length);
 }finally{globalThis.document=old}
});
