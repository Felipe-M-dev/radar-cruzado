import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateFormation,formationSlots,normalizeRole} from '../public/historical-position-model.mjs';
import {tacticalPresentation} from '../public/tactical-lineups.mjs';
import {archivePath,createArchiveLoader} from '../public/historical-archive.mjs';

const rows=[
 [11346,'Dituro','G'],[11354,'Magnasco','D'],[11353,'Lanaro','D'],
 [11356,'Rebolledo','D'],[11359,'Aued','M'],[11360,'Buonanotte','M'],
 [11364,'Fuenzalida','M'],[11365,'Kuscevic','D'],[11366,'Lobos','M'],
 [11367,'Munder','M'],[11373,'Henríquez',null]
];
const uc={team:2994,formation:'4-3-3',players:rows.map(([id,name,position])=>({id,name,position,started:true,grid:null}))};
const ref={profiles:{11364:'D',11367:'M',11373:'F'},seasonTeams:{2018:{2994:{11367:{role:'F'}}}}};
const context={season:2018,reference:ref,individualStats:{2994:{players:{11364:{position:'M'},11367:{position:'F'},80787:{position:'D'}}}}};
const ids=r=>r.map(row=>row.map(p=>p.id));
test('reviewed UC-Huachipato starting XI takes precedence over habitual roles',()=>{
 const p=tacticalPresentation(uc,81679,context);
 assert.equal(p.kind,'reviewed');
 assert.deepEqual(ids(p.rows),[[11346],[11356,11353,11365,11354],[11366,11359,11364],[11373,11360,11367]]);
 assert.match(p.note,/referencia gráfica/);
 assert.equal(p.sources.length,1);
});
test('bad or missing grid yields a formation estimate from match, season and profile roles',()=>{
 const before=structuredClone([uc,context]);
 const p=tacticalPresentation(uc,123,context);
 assert.equal(p.kind,'estimated');assert.equal(p.roleCoverage,11);
 assert.deepEqual(p.rows.map(r=>r.length),[1,4,3,3]);
 assert.deepEqual(new Set(ids(p.rows)[1]),new Set([11354,11353,11356,11365]));
 assert.ok(ids(p.rows)[2].includes(11364)); // match midfielder despite defender profile
 assert.ok(ids(p.rows)[3].includes(11373)); // profile resolves unknown role by ID
 assert.ok(ids(p.rows)[3].includes(11367));
 assert.deepEqual([uc,context],before);
});
test('reject incomplete identity, unknown keeper, insufficient roles or malformed formation',()=>{
 for(const mutate of [
  l=>l.players[0].id=l.players[1].id,
  l=>l.players[0].id='unknown-0',
  l=>l.players[0].position=null,
  l=>l.players.slice(0,6).forEach(p=>p.position=null),
  l=>l.formation='4-4-4'
 ]){
  const l=structuredClone(uc);mutate(l);assert.equal(estimateFormation(l,context),null);
 }
 assert.equal(normalizeRole('toString'),null);
 assert.equal(formationSlots('4-2-3-1').length,11);
});
test('same-team and same-season zones guide orientation without using corrupt target grid',()=>{
 const l={team:1,formation:'4-4-2',players:Array.from({length:11},(_,i)=>({id:i+1,position:i===0?'G':i<5?'D':i<9?'M':'F',started:true,grid:'1:1'}))};
 const r={profiles:{},seasonTeams:{2018:{1:{2:{zones:{'D:100':3}},5:{zones:{'D:-100':3}}},2:{2:{zones:{'D:-100':99}}}}}};
 const p=estimateFormation(l,{season:2018,reference:r});
 assert.equal(p.rows[1][0].id,5);assert.equal(p.rows[1][3].id,2);
 const other=estimateFormation(l,{season:2019,reference:r});
 assert.equal(other.rows[1][0].id,2);assert.equal(other.rows[1][3].id,5);
});
test('modern compatible provider grid remains untouched; early grid is only estimated',()=>{
 const l=structuredClone(uc),reviewed=tacticalPresentation(uc,81679);
 reviewed.rows.forEach((r,i)=>r.forEach((p,j)=>{l.players.find(q=>q.id===p.id).grid=(i+1)+':'+(j+1)}));
 const result=tacticalPresentation(l,123,{...context,season:2024});
 assert.equal(result.kind,'provider');assert.deepEqual(ids(result.rows),ids(reviewed.rows));
 assert.equal(tacticalPresentation(l,123,context).kind,'estimated');
});
test('position reference is loaded once per requested season, never with the initial index',async()=>{
 const calls=[];
 const load=createArchiveLoader(async url=>{calls.push(url);return {ok:true,json:async()=>({schemaVersion:1,season:2018})}});
 await load('index');assert.deepEqual(calls,['historical-data/index.json']);
 assert.equal(archivePath('positionReference',2018),'historical-positions/2018.json');
 await Promise.all([load('positionReference',2018),load('positionReference',2018)]);
 assert.deepEqual(calls,['historical-data/index.json','historical-positions/2018.json']);
 await assert.rejects(load('positionReference',2027));
});
test('estimated lineup renders both pitches with a visible estimate label',async()=>{
 const {createMatchDetailRenderer}=await import('../public/api-match-details-ui.mjs');
 class E{
  constructor(tag){this.tag=tag;this.children=[];this.attrs={};this._text='';this.value=''}
  set textContent(v){this._text=String(v);this.children=[]}
  get textContent(){return this._text+this.children.map(c=>c.textContent).join('')}
  append(...c){this.children.push(...c)}replaceChildren(...c){this._text='';this.children=c}
  setAttribute(k,v){this.attrs[k]=v}addEventListener(){}
 }
 const walk=(n,cl)=>[...(n.className===cl?[n]:[]),...n.children.flatMap(c=>walk(c,cl))];
 const old=globalThis.document;globalThis.document={createElement:t=>new E(t)};
 try{
  const rival=structuredClone(uc);rival.team=2328;
  rival.players.at(-1).position='F';
  const root=new E('main'),render=createMatchDetailRenderer({table:()=>new E('table'),teamName:String,scoreCard:()=>new E('div'),phase:String,competitionName:String});
  const m={id:81679,fixture:{home:2994,away:2328,date:'2018-05-05T20:00:00Z',competition:265,round:'12'},lineups:[uc,rival],events:[],teamStats:{},individualStats:{},positionContext:context};
  render(m,root);
  assert.equal(walk(root,'api-pitch').length,2);
  const headers=walk(root,'api-pitch-header');
  assert.match(headers[0].textContent,/referencia gráfica/);
  assert.match(headers[1].textContent,/4-3-3 · estimada/);
  assert.match(headers[1].textContent,/orientativas, no verificadas/);
 }finally{globalThis.document=old}
});

const classicHome={team:2994,formation:'4-3-3',players:[
 [11346,'Dituro','G','1:1'],[11732,'Voboril','D','2:4'],[11353,'Lanaro','D','2:3'],[11356,'Rebolledo','D','2:2'],[11359,'Aued','M','2:1'],[11360,'Buonanotte','M','3:3'],[11364,'Fuenzalida','M','3:2'],[11365,'Kuscevic','D','3:1'],[11366,'Lobos','M','4:3'],[11367,'Munder','M','4:2'],[11435,'Vilches','F','4:1']
].map(([id,name,position,grid])=>({id,name,position,grid,started:true}))};
const classicAway={team:2323,formation:'4-4-2',players:[
 [11818,'De Paul','G','1:1'],[11763,'Schultz','D','2:4'],[10344,'Vaz','D','2:3'],[11473,'Contreras','D','2:2'],[51578,'Lorenzetti','M','2:1'],[11456,'Seymour','M','3:4'],[11825,'Beausejour','M','3:3'],[35854,'Reyes',null,'3:2'],[10239,'Araos','M','3:1'],[11651,'Díaz','F','4:2'],[11839,'Guerra','F','4:1']
].map(([id,name,position,grid])=>({id,name,position,grid,started:true}))};
test('2018 classic: both starting elevens and lines are corroborated; lateral order stays explicitly estimated',()=>{
 const before=structuredClone([classicHome,classicAway]);
 const home=tacticalPresentation(classicHome,81671),away=tacticalPresentation(classicAway,81671);
 assert.equal(home.kind,'estimated');assert.equal(away.kind,'estimated');
 assert.deepEqual(ids(home.rows),[[11346],[11732,11353,11365,11356],[11366,11359,11364],[11360,11435,11367]]);
 assert.deepEqual(ids(away.rows),[[11818],[11825,10344,11473,11763],[51578,35854,11456,10239],[11651,11839]]);
 assert.ok(home.sources.length&&away.sources.length);assert.match(home.note,/orientativo/);
 assert.deepEqual([classicHome,classicAway],before);
});
test('specific roles improve estimates in other fixtures and detect a superficially compatible wrong grid',()=>{
 const home=estimateFormation(classicHome,{season:2018});
 assert.equal(home.rows[1][0].id,11732);
 assert.equal(home.rows[1][3].id,11356);
 assert.equal(home.rows[3][1].id,11435);
 assert.ok(home.specificCoverage>=9);
 const away=tacticalPresentation(classicAway,123,{season:2018});
 assert.equal(away.kind,'estimated');
 assert.equal(away.rows[1][0].id,11825);
 assert.equal(away.rows[1][3].id,11763);
 assert.ok(away.rows[2].some(p=>p.id===51578));
 assert.equal(tacticalPresentation(classicAway,123,{season:2024}).kind,'provider');
 const changed=structuredClone(classicHome);changed.players[10].id=99999;
 assert.notEqual(tacticalPresentation(changed,81671,{season:2018}).note,'Once y líneas contrastados; orden dentro de cada línea orientativo.');
});
