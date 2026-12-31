import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {apiMatchDetails as d} from '../public/api-match-details-data.mjs';
import {apiFootballArchive as a} from '../public/api-football-data.mjs';
import {detailedFixtures,detailedPlayers,metricText,collectiveSummary,referenceDiscrepancies,tacticalRows} from '../public/api-match-details.mjs';
import {matchPortraitFor,lineupAnnotations,eventBadgeGroups,eventMinute} from '../public/match-lineup-reference.mjs';
import {inventory as historicalInventory,approvalPlan as historicalApproval,gallery as historicalGallery} from '../scripts/historical-portraits.mjs';
import {renderApiFootballArchive} from '../public/api-football-ui.mjs';
import {matchTeamComparison} from '../public/match-team-comparison.mjs';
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
   assert.ok(Number.isInteger(m.venue.id)&&m.venue.name&&m.venue.city);
 }
 assert.equal(new Set(d.matches.map(m=>m.venue.id)).size,17);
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
  assert.equal(walk(dialog,n=>n.className==='api-match-pitches api-pitches-paired').length,1);
  assert.equal(walk(dialog,n=>n.className==='api-pitch-header').length,2);
  assert.equal(walk(dialog,n=>n.className?.startsWith('api-pitch-player ')).length,22);
  const faces=walk(dialog,n=>n.className==='api-pitch-face');
  assert.equal(faces.length,22);
  assert.ok(faces.every(n=>n.children.some(c=>c.tag==='img')&&n.children.some(c=>c.className==='api-pitch-dorsal')));
  const portrait=faces[0].children[0]; assert.equal(typeof portrait.onerror,'function'); portrait.onerror(); assert.equal(portrait.src,'players/default.svg'); assert.equal(portrait.onerror,null);
  assert.ok(faces.some(n=>n.children[0].src!=='players/default.svg'));
  assert.ok(walk(dialog,n=>n.className?.startsWith('api-lineup-badge event-')).length>0);
  assert.match(dialog.textContent,/Créditos de fotografías/);
  assert.equal(scope.value,'all');
  walk(dialog,n=>n.attrs['aria-label']==='Cerrar ficha del partido')[0].listeners.click();
  assert.equal(dialog.open,false);assert.equal(button.focused,true);
  const mixed=detailedFixtures().find(m=>m.lineups.some(l=>l.formation==='4-2-3-1')&&m.lineups.some(l=>l.formation==='3-4-3'));
  select.value=String(mixed.id);walk(root,n=>n.textContent==='Abrir ficha del partido')[0].listeners.click();
  assert.equal(walk(dialog,n=>n.className==='api-match-pitches api-pitches-paired').length,1);
  assert.deepEqual(walk(dialog,n=>n.className?.startsWith('api-pitch-rows ')).map(n=>n.children.length).sort(),[4,5]);
  dialog.close();
  // Exercise all usable historical pitches, including multiple goals, own
  // goals, assists and substitutions. Every annotation appears exactly once.
  let goals=0,ownGoals=0,assists=0,multi=0,cards=0,changes=0;
  for(const m of detailedFixtures()){
   select.value=String(m.id);
   walk(root,n=>n.textContent==='Abrir ficha del partido')[0].listeners.click();
   const expected=m.lineups.flatMap(l=>(tacticalRows(l)||[]).slice().reverse().flat().map(p=>({team:l.team,p})));
   const markers=walk(dialog,n=>n.className?.startsWith('api-pitch-player ')),index=lineupAnnotations(m);
   const comparison=matchTeamComparison(m);
   const section=walk(dialog,n=>n.className==='api-team-comparison')[0];assert.ok(section);
   if(comparison.available){
    const rows=walk(section,n=>n.className?.startsWith('api-comparison-row'));
    assert.equal(rows.length,17);
    assert.equal(walk(section,n=>n.className==='api-comparison-bars').length,comparison.complete);
    const header=walk(section,n=>n.className==='api-comparison-header')[0];
    assert.deepEqual(header.children.map(x=>x.className),[m.fixture.home,m.fixture.away].map(id=>'api-comparison-team '+(id===a.team?'uc':'rival')));
    assert.ok(walk(header,n=>n.className==='club-crest').length>=1);
    for(const row of rows.filter(r=>r.className.endsWith(' incomplete')))assert.equal(row.children.length,1);
    assert.match(section.textContent,/— = sin dato informado/);
   }else assert.match(section.textContent,/Sin bloque colectivo informado/);
   const venue=walk(dialog,n=>n.className==='api-match-venue')[0];
   assert.equal(venue.textContent,'Estadio: '+m.venue.name+' · '+m.venue.city);
   const individual=walk(dialog,n=>n.className==='api-player-performance')[0];assert.ok(individual);
   const team=walk(individual,n=>n.attrs['aria-label']==='Equipo de estadísticas individuales')[0];
   const category=walk(individual,n=>n.attrs['aria-label']==='Categoría de estadísticas individuales')[0];
   const statsTable=()=>walk(individual,n=>n.tag==='table')[0];
   assert.equal(team.value,'2994');
   assert.match(statsTable().textContent,/Nota API/);
   assert.equal(walk(statsTable(),n=>n.className==='api-performance-player').length,m.players.filter(p=>p.played).length);
   team.value=String(m.lineups.find(l=>l.team!==a.team).team);team.listeners.change();
   category.value='passing';category.listeners.change();
   assert.match(statsTable().textContent,/Precisos/);
   assert.equal(walk(statsTable(),n=>n.className==='api-performance-player').length,m.lineups.find(l=>l.team===Number(team.value)).players.filter(p=>p.played).length);
   if(!comparison.available)assert.match(individual.textContent,/Sin bloque individual informado/);
   assert.equal(markers.length,expected.length);
   for(const [i,{team,p}] of expected.entries()){
    const marker=markers[i],face=marker.children[0],below=marker.children[2];
    const annotations=index.get(team+':'+p.id)||[];
    const scoring=annotations.filter(e=>['goal','ownGoal','assist'].includes(e.kind));
    const rest=annotations.filter(e=>!['goal','ownGoal','assist'].includes(e.kind));
    const scoreIcons=face.children[2].children;
    assert.equal(scoreIcons.length,scoring.length);
    assert.equal(below.children.length,rest.length);
    const labels=xs=>xs.map(x=>x.attrs['aria-label']).sort();
    const name={goal:'Gol',ownGoal:'Autogol',assist:'Asistencia',yellow:'Tarjeta amarilla',red:'Tarjeta roja',out:'Sale',in:'Entra'};
    const expectedLabels=xs=>xs.map(e=>name[e.kind]+' · '+e.minute).sort();
    assert.deepEqual(labels(scoreIcons),expectedLabels(scoring));
    assert.deepEqual(labels(below.children),expectedLabels(rest));
    for(const symbol of scoreIcons){
     assert.equal(symbol.textContent,'');
     const src=symbol.children[0].src;
     assert.ok(['match-icons/goal.svg','match-icons/own-goal.svg','match-icons/assist.svg'].includes(src));
     if(src.endsWith('/goal.svg'))goals++;
     if(src.endsWith('/own-goal.svg'))ownGoals++;
     if(src.endsWith('/assist.svg'))assists++;
    }
    if(scoring.filter(e=>e.kind==='goal').length>1)multi++;
    for(const symbol of below.children){
     if(/event-(yellow|red) /.test(symbol.className)){assert.equal(symbol.textContent,'');cards++}
     if(/event-(out|in) /.test(symbol.className)){assert.match(symbol.textContent,/^[↓↑](?: .+)?$/);changes++}
    }
   }
   dialog.close();
  }
  assert.ok(goals>0&&ownGoals>0&&assists>0&&multi>0&&cards>0&&changes>0);
  scope.value='267';scope.listeners.change();
  assert.match(root.textContent,/0\/\d+ participaciones con dato/);
  assert.ok(select.value);
  walk(root,n=>n.textContent==='Abrir ficha del partido')[0].listeners.click();
  assert.equal(dialog.open,true);
  assert.equal(walk(dialog,n=>n.className==='api-pitch-unavailable').length,2);
  assert.equal(walk(dialog,n=>n.className==='api-match-pitches api-pitches-paired').length,0);
  assert.equal(walk(dialog,n=>n.className==='api-pitch').length,0);
  assert.ok(walk(dialog,n=>n.className==='api-lineup-portrait').length>=22);
  assert.match(dialog.textContent,/Sin bloque colectivo informado/);
  assert.match(dialog.textContent,/sin ubicación táctica verificable/);
  dialog.close();

 }finally{globalThis.document=old}
});


test('photo identity uses reviewed provider IDs for both teams, never names or unknown IDs',()=>{
 const photo=id=>({photo:'players/'+id+'.webp'});
 const known={bernedo:photo('bernedo'),'gonzalez-d':photo('gonzalez-d'),rossel:photo('rossel'),'perez-i':photo('perez-i'),reyes:photo('reyes')};
 assert.equal(matchPortraitFor(201905,known).localId,'bernedo');
 assert.equal(matchPortraitFor(309608,known).localId,'bernedo');
 assert.equal(matchPortraitFor(11850,known).localId,'gonzalez-d');
 assert.equal(matchPortraitFor(207792,known).localId,'reyes');
 assert.equal(matchPortraitFor(408941,known).localId,'rossel');
 assert.equal(matchPortraitFor(414502,known),null); // review-only identity
 assert.equal(matchPortraitFor(999999,known),null);
 assert.equal(matchPortraitFor('201905',known),null);
 assert.equal(matchPortraitFor(11850,{'gonzalez-d':{photo:'https://example.org/image.png'}}),null);
});
test('all 34 fixtures preserve UC goals and assists; own goals belong to actors, not benefiting team',()=>{
 let ownGoals=0,goals=0,assists=0;
 for(const m of detailedFixtures()){
  const index=lineupAnnotations(m);
  for(const p of m.players){
   const annotations=index.get(a.team+':'+p.id)||[];
   const g=annotations.filter(e=>e.kind==='goal').length,s=annotations.filter(e=>e.kind==='assist').length;
   assert.equal(g,p.goals);assert.equal(s,p.assistEvents);goals+=g;assists+=s;
  }
  for(const e of m.events.filter(e=>e.detail==='Own Goal')){
   const actor=m.lineups.find(l=>l.team!==e.team&&l.players.some(p=>p.id===e.playerId));
   assert.ok(actor);
   assert.ok(index.get(actor.team+':'+e.playerId).some(x=>x.kind==='ownGoal'));
   assert.ok(!index.get(e.team+':'+e.playerId)?.some(x=>x.kind==='goal'));ownGoals++;
  }
 }
 assert.equal(goals,48);assert.equal(assists,32);assert.equal(ownGoals,2);
});
test('badge minutes include added time, pre-match and changes, and exact duplicates are display-only',()=>{
 const m={lineups:[{team:1,players:[{id:10},{id:11}]},{team:2,players:[{id:20}]}],events:[
  {team:1,playerId:10,type:'Card',detail:'Yellow Card',minute:-5,extra:null},
  {team:1,playerId:10,type:'Card',detail:'Yellow Card',minute:-5,extra:null},
  {team:1,playerId:10,type:'Goal',detail:'Normal Goal',minute:45,extra:2,otherId:11},
  {team:1,playerId:10,type:'subst',detail:'Substitution 1',minute:65,extra:null,otherId:11},
  {team:1,playerId:10,type:'Var',detail:'Goal cancelled',minute:3,extra:null},
  {team:2,playerId:10,type:'Card',detail:'Red Card',minute:80,extra:null}
 ]};
 const original=structuredClone(m),index=lineupAnnotations(m);
 const groups=eventBadgeGroups(index.get('1:10'));
 assert.deepEqual(groups.map(g=>[g.kind,g.minutes]),[['goal',['45+2′']],['yellow',['Previo']],['out',['65′']]]);
 assert.equal(groups.find(g=>g.kind==='out').text,'↓ 65′');
 assert.deepEqual(eventBadgeGroups(index.get('1:11')).map(g=>g.kind),['assist','in']);
 assert.deepEqual(eventBadgeGroups(index.get('2:20')),[]);
 assert.equal(eventMinute({minute:null}),'Sin minuto');assert.deepEqual(m,original);
});


test('historical portrait inventory covers 35 exact UC IDs and never replaces active photos',()=>{
 const rows=historicalInventory(()=>null,()=>false);
 assert.equal(rows.length,35);
 assert.equal(new Set(rows.map(p=>p.id)).size,35);
 assert.ok(rows.every(p=>p.image==='https://media.api-sports.io/football/players/'+p.id+'.png'));
 const [r]=historicalApproval([201909],rows,{});
 assert.equal(r.record.photo,'players/historical-2024/201909.webp');
 assert.equal(r.record.photoLicense,'Derechos de terceros no verificados');
 assert.throws(()=>historicalApproval([201909,201909],rows,{}));
 assert.throws(()=>historicalApproval([999999],rows,{}));
 assert.throws(()=>historicalApproval([201909],rows.map(p=>({...p,covered:true})),{}));
 const historical={201909:r.record};
 assert.throws(()=>historicalApproval([201909],rows,historical));
 assert.equal(matchPortraitFor(201909,{},historical).photo,r.record);
 assert.equal(matchPortraitFor(999999,{},historical),null);
 assert.equal(matchPortraitFor(201909,{}, {201909:{photo:'https://example.org/a.png'}}),null);
 const existing={photo:'players/mena.webp'};
 assert.equal(matchPortraitFor(2554,{mena:existing},{2554:{photo:'players/historical-2024/2554.webp'}}).photo,existing);
 assert.match(historicalGallery(rows),/35 pendientes/);
 assert.match(historicalGallery(rows),/uc-2024-portraits-approved.json/);
});
test('paired tactical grid has shared header and pitch tracks on desktop and mobile',()=>{
 const css=readFileSync(new URL('../public/styles.css',import.meta.url),'utf8');
 assert.match(css,/\.api-pitches-paired\{grid-template-rows:auto 1fr;align-items:stretch\}/);
 assert.match(css,/\.api-pitches-paired \.api-pitch-panel\{display:grid;grid-row:span 2;grid-template-rows:subgrid/);
 assert.match(css,/\.api-pitches-paired\{grid-template-rows:auto 1fr auto 1fr/);
 assert.match(css,/\.api-pitches-paired \.api-pitch-rows\{display:grid;grid-auto-rows:1fr/);
});


test('goal and own-goal icons are local and share proportions; card symbols do not use text',()=>{
 for(const name of ['goal','own-goal','assist']){
  const svg=readFileSync(new URL('../public/match-icons/'+name+'.svg',import.meta.url),'utf8');
  assert.match(svg,/viewBox="0 0 24 24"/);
  assert.match(svg,/<circle cx="12" cy="12" r="10.6"/);
 }
 const normal=readFileSync(new URL('../public/match-icons/goal.svg',import.meta.url),'utf8');
 const own=readFileSync(new URL('../public/match-icons/own-goal.svg',import.meta.url),'utf8');
 assert.match(normal,/fill="#fff"/);assert.match(own,/fill="#e74b50"/);
 const css=readFileSync(new URL('../public/styles.css',import.meta.url),'utf8');
 assert.match(css,/\.api-pitch-score-icons\{position:absolute;right:-5px;bottom:-4px/);
 assert.match(css,/\.api-lineup-badge\.api-event-symbol\.event-yellow\{background:#f6d13b\}/);
 assert.match(css,/\.api-lineup-badge\.api-event-symbol\.event-red\{background:#d82b3e\}/);
});
