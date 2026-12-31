import test from 'node:test';
import assert from 'node:assert/strict';
import {archivePath,createArchiveLoader,adaptHistoricalDetail,selectFixtures,standingsMessages} from '../public/historical-archive.mjs';
import {lineupAnnotations} from '../public/match-lineup-reference.mjs';
import {tacticalRows} from '../public/api-match-details.mjs';
test('archive loads only requested paths; cached requests retry after failure',async()=>{
 const calls=[];let fail=true;
 const load=createArchiveLoader(async url=>{calls.push(url);if(fail){fail=false;return {ok:false,status:404}}return {ok:true,json:async()=>({schemaVersion:1,season:2024})}});
 assert.deepEqual(calls,[]);
 await assert.rejects(load('season',2024));
 await Promise.all([load('season',2024),load('season',2024)]);
 assert.deepEqual(calls,['historical-data/seasons/2024.json','historical-data/seasons/2024.json']);
 assert.equal(archivePath('profile',null,34),'profiles/02.json');
 assert.throws(()=>archivePath('detail',2027,123));assert.throws(()=>archivePath('detail',2024,'../x'));
});
test('historical rows distinguish missing score and filters, partial snapshot explicit',()=>{
 const rows=[{home:2994,away:1,competition:265},{home:2,away:1,competition:265},{home:2994,away:3,competition:11}];
 assert.equal(selectFixtures(rows,'2994','all').length,2);
 assert.equal(selectFixtures(rows,'all','265').length,2);
 assert.match(standingsMessages['partial-snapshot'],/no corresponde/);
});
test('adapter preserves missing metrics and does not join unknown identities',()=>{
 const player=(id,name)=>({id,name,number:9,pos:'F',grid:'2:1'});
 const detail={match:{id:123,home:2994,away:2,goals:{home:1,away:0},score:{penalty:{home:null,away:null}},venue:{name:'Estadio'}},
  lineups:[{team:2994,coach:{name:'DT'},formation:'4-4-2',startXI:[player(10,'Uno')],substitutes:[player(0,'Sin ID'),player(20,'Dos')]}],
  events:[{team:{id:2994},time:{elapsed:25},type:'Goal',detail:'Normal Goal',player:{id:10,name:'Uno'},assist:{id:0}},{team:{id:2994},time:{elapsed:60},type:'subst',player:{id:10},assist:{id:20}}],
  teamStatistics:[{team:2994,statistics:[{type:'Ball Possession',value:'50%'},{type:'Total Shots',value:0}]}],
  playerStatistics:[{team:2994,players:[{player:{id:10,name:'Uno'},statistics:[{games:{minutes:60,rating:'7.2'}}]},{player:{id:0,name:'Unknown'},statistics:[{}]}]}]};
 const m=adaptHistoricalDetail(detail);assert.equal(m.venue.name,'Estadio');assert.equal(m.teamStats[2994].possession,50);assert.equal(m.teamStats[2994].shots,0);assert.equal(m.teamStats[2994].shotsOn,null);
 assert.equal(m.individualStats[2994].players[10].metrics.rating,7.2);assert.equal(m.individualStats[2994].unmatched.length,1);assert.equal(m.lineups[0].players[2].played,true);assert.equal(m.lineups[0].players[1].played,false);
 assert.equal(tacticalRows(m.lineups[0]),null);assert.equal(lineupAnnotations(m).get('2994:10')[0].kind,'goal');
});
test('historical UI fetches on demand; seasons, standings, profiles and match modal are independent',async()=>{
 const {mountHistoricalArchive}=await import('../public/historical-archive-ui.mjs');
 class E{
  constructor(tag){this.tag=tag;this.children=[];this.listeners={};this.attrs={};this.value='';this._text='';}
  set textContent(v){this._text=String(v);this.children=[]}get textContent(){return this._text+this.children.map(c=>c.textContent).join('')}
  append(...c){this.children.push(...c)}replaceChildren(...c){this._text='';this.children=c}
  setAttribute(k,v){this.attrs[k]=v}addEventListener(k,v){this.listeners[k]=v}
  showModal(){this.open=true}close(){this.open=false;this.listeners.close?.()}focus(){}
 }
 const old=globalThis.document;globalThis.document={createElement:t=>new E(t)};
 const walk=(n,p)=>[...(p(n)?[n]:[]),...n.children.flatMap(c=>walk(c,p))];
 const tick=()=>new Promise(r=>setImmediate(r));
 const calls=[],m={id:10,home:2994,away:2315,competition:265,season:2018,date:'2018-05-01T18:00:00Z',status:{short:'FT'},played:true,goals:{home:1,away:0},venue:{name:'Estadio de prueba'},detail:'details/2018/10.json'};
 const load=async(type,y,id)=>{calls.push([type,y,id]);return ({
  index:{seasons:[{season:2018}]},catalog:{teams:[{id:2994,names:['UC']},{id:2315,names:['Colo-Colo']}],leagues:[{id:265,names:['Primera División']}],players:[{id:10,names:['Jugador']}]},
  season:{season:2018,fixtures:[m],standings:[],standingsState:'partial-snapshot',standingsReview:[],rankings:{}},
  players:{rows:[{player:10,team:2994,competition:265,variants:[{metrics:{games:{minutes:90}}}]}]},
  detail:{match:m,lineups:[],events:[],teamStatistics:[],playerStatistics:[]},
  profile:{players:[{id:10,profile:{name:'Jugador',nationality:'Chile',birth:{}}}]}
 })[type]};
 try{
  const root=new E('section');mountHistoricalArchive(root,load);mountHistoricalArchive(root,load);assert.equal(calls.length,0);
  await walk(root,n=>n.tag==='button')[0].listeners.click();await tick();assert.deepEqual(calls.map(c=>c[0]),['index','catalog','season']);
  const fixture=walk(root,n=>n.tag==='button'&&n.textContent==='Ver ficha del partido')[0];await fixture.listeners.click();assert.equal(calls.at(-1)[0],'detail');assert.match(root.textContent,/Alineación no informada/);
  const dialogs=walk(root,n=>n.tag==='dialog');assert.equal(dialogs[0].open,true);dialogs[0].close();
  const view=walk(root,n=>n.attrs['aria-label']==='Vista histórica')[0];view.value='standings';view.listeners.change();assert.match(root.textContent,/Tabla parcial/);
  view.value='players';view.listeners.change();await tick();assert.equal(calls.at(-1)[0],'players');
  const p=walk(root,n=>n.tag==='button'&&n.textContent==='Jugador')[0];await p.listeners.click();assert.equal(calls.at(-1)[0],'profile');assert.equal(dialogs[1].open,true);assert.match(dialogs[1].textContent,/Chile/);
 }finally{globalThis.document=old}
});
