import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {apiMatchDetails as d} from '../public/api-match-details-data.mjs';
import {apiFootballArchive as a} from '../public/api-football-data.mjs';
import {detailedFixtures,detailedPlayers,metricText,collectiveSummary,referenceDiscrepancies,tacticalRows} from '../public/api-match-details.mjs';
import {renderApiFootballArchive} from '../public/api-football-ui.mjs';
test('34 fixture details independently reconcile goals and lineup appearances with the archive',()=>{
 const src=readFileSync(new URL('../public/api-match-details-data.mjs',import.meta.url),'utf8');
 assert.deepEqual(JSON.parse(src.slice(src.indexOf('{'),src.lastIndexOf('}')+1)),d);
 assert.equal(d.players.length,35);assert.equal(d.matches.length,34);
 assert.equal(new Set(d.matches.map(m=>m.id)).size,34);
 for(const m of detailedFixtures()){
   assert.equal(m.players.filter(p=>p.started).length,11);
   assert.equal(new Set(m.players.map(p=>p.id)).size,m.players.length);
   assert.equal(m.players.reduce((n,p)=>n+p.goals,0),m.fixture.home===a.team?m.fixture.hg:m.fixture.ag);
   assert.equal(m.players.filter(p=>p.played).length,11+m.events.filter(e=>e.team===a.team&&e.type==='subst').length);
   assert.match(m.sha256,/^[a-f0-9]{64}$/);
 }
 const rows=detailedPlayers(detailedFixtures());
 assert.equal(rows.filter(p=>p.metrics.played.value>0).length,31);
 assert.equal(rows.reduce((n,p)=>n+p.metrics.played.value,0),528);
 assert.equal(rows.reduce((n,p)=>n+(p.metrics.assists.value??0),0),32);
 assert.equal(rows.reduce((n,p)=>n+p.metrics.minutes.known,0),482);
 assert.equal(rows.reduce((n,p)=>n+p.metrics.goals.value,0),48);
 assert.equal(rows.reduce((n,p)=>n+p.metrics.starts.value,0),374);
 assert.ok(!src.includes('media.api-sports.io'));
});
test('sparse cup metrics stay unknown and partial totals never qualify for an incomplete per-90 rate',()=>{
 const cup=detailedFixtures('267');assert.equal(cup.length,3);
 assert.ok(cup.every(m=>Object.keys(m.teamStats).length===0));
 const players=detailedPlayers(cup).filter(p=>p.metrics.played.value>0);
 assert.ok(players.every(p=>p.metrics.minutes.value===null&&p.metrics.goals.complete));
 const z=detailedPlayers(detailedFixtures()).find(p=>p.id===6529);
 assert.equal(z.metrics.goals.value,19);assert.equal(z.metrics.minutes.complete,false);
 assert.match(metricText(z.metrics.minutes,'minutes'),/^≥ /);
 assert.equal(z.metrics.goals90.value,null);
 const league=detailedPlayers(detailedFixtures('265')).find(p=>p.id===6529);
 assert.equal(league.metrics.minutes.complete,true);assert.equal(league.metrics.goals90.complete,true);
 assert.equal(collectiveSummary(detailedFixtures()).possession.known,31);
 assert.equal(collectiveSummary(cup).shots.value,null);
});
test('Gillier has one lineup identity with preserved source IDs; unresolved ID is never a player',()=>{
 const rows=d.matches.flatMap(m=>m.players.filter(p=>p.id===311291&&p.sourceStatsId!==null));
 assert.equal(rows.length,31);assert.ok(rows.every(p=>p.sourceStatsId===352295&&p.number===13&&p.position==='G'));
 assert.ok(!d.players.some(p=>[0,352295].includes(p.id)));
 assert.equal(d.issues.length,1);assert.equal(d.issues[0].sourceId,0);
});
test('same-league differences are exposed without modifying original totals',()=>{
 const rows=referenceDiscrepancies();assert.equal(rows.length,18);
 assert.deepEqual(rows.find(p=>p.id===6529).differences.find(x=>x.key==='goals'),{key:'goals',season:18,matches:19});
 assert.equal(a.players.find(p=>p.id===6529).metrics.goals,18);
});
test('both lineups retain 22 starters and 62 usable tactical grids without changing UC aggregates',()=>{
 let grids=0;
 for(const m of detailedFixtures()){
   assert.deepEqual(m.lineups.map(l=>l.team),[m.fixture.home,m.fixture.away]);
   for(const l of m.lineups){
     assert.equal(l.players.filter(p=>p.started).length,11);
     assert.equal(new Set(l.players.map(p=>p.id)).size,l.players.length);
     assert.equal(l.players.filter(p=>p.played).length,11+m.events.filter(e=>e.team===l.team&&e.type==='subst').length);
     const rows=tacticalRows(l);
     if(rows){grids++;assert.equal(rows.flat().length,11);assert.equal(rows[0].length,1)}
     else assert.equal(m.fixture.competition,267);
   }
 }
 assert.equal(grids,62);
 const l=structuredClone(detailedFixtures('265')[0].lineups[0]);
 l.players.filter(p=>p.started)[1].grid=l.players.filter(p=>p.started)[0].grid;
 assert.equal(tacticalRows(l),null);
});
test('UC match cards open a modal without changing scope; missing tactical information remains explicit',()=>{
 class E{
  constructor(tag){this.tag=tag;this.children=[];this.listeners={};this.attrs={};this.value='';this._text='';}
  set textContent(v){this._text=String(v);this.children=[]}
  get textContent(){return this._text+this.children.map(c=>c.textContent).join('')}
  append(...c){this.children.push(...c)} replaceChildren(...c){this._text='';this.children=c}
  setAttribute(k,v){this.attrs[k]=v} addEventListener(k,v){this.listeners[k]=v}
  showModal(){this.open=true} close(){this.open=false;this.listeners.close?.()} focus(){this.focused=true}
 }
 const walk=(n,p)=>[...(p(n)?[n]:[]),...n.children.flatMap(c=>walk(c,p))];
 const old=globalThis.document;globalThis.document={createElement:t=>new E(t)};
 try{
  const root=new E('section');renderApiFootballArchive(root);
  assert.match(root.textContent,/482\/528 participaciones/);
  assert.match(root.textContent,/Contraste de endpoints · 18 jugadores/);
  const button=walk(root,n=>n.tag==='button'&&n.textContent==='Ver ficha del partido')[0];
  const dialog=walk(root,n=>n.tag==='dialog')[0];
  const scope=walk(root,n=>n.attrs['aria-label']==='Competición de estadísticas por partido')[0];
  const select=walk(root,n=>n.attrs['aria-label']==='Partido de referencia 2024')[0];
  assert.equal(dialog.children[1].children.length,0);
  button.listeners.click();
  assert.equal(dialog.open,true);assert.match(dialog.textContent,/Once inicial/);assert.match(dialog.textContent,/Eventos del encuentro/);
  assert.equal(walk(dialog,n=>n.className==='api-pitch').length,2);
  assert.equal(walk(dialog,n=>n.className?.startsWith('api-pitch-player ')).length,22);
  assert.equal(scope.value,'all');
  walk(dialog,n=>n.attrs['aria-label']==='Cerrar ficha del partido')[0].listeners.click();
  assert.equal(dialog.open,false);assert.equal(button.focused,true);
  scope.value='267';scope.listeners.change();
  assert.match(root.textContent,/0\/\d+ participaciones con dato/);
  assert.ok(select.value);
  walk(root,n=>n.textContent==='Abrir ficha del partido')[0].listeners.click();
  assert.equal(dialog.open,true);
  assert.equal(walk(dialog,n=>n.className==='api-pitch-unavailable').length,2);
  assert.equal(walk(dialog,n=>n.className==='api-pitch').length,0);
  assert.match(dialog.textContent,/Sin bloque colectivo informado/);
  assert.match(dialog.textContent,/sin ubicación táctica verificable/);
  dialog.close();

 }finally{globalThis.document=old}
});
