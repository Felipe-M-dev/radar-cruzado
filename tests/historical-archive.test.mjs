import test from 'node:test';
import assert from 'node:assert/strict';
import {archivePath,createArchiveLoader,adaptHistoricalDetail,selectFixtures,standingsMessages,historicalFixtures,historyBalance,scoredFixture,historicalRosterRows} from '../public/historical-archive.mjs';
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
 assert.equal(archivePath('records'),'historical-records/index.json');
 const records={schemaVersion:1,years:[2024],conflicts:[],records:[],exclusions:[]};
 const recordsLoader=createArchiveLoader(async url=>{assert.equal(url,'historical-records/index.json');return {ok:true,json:async()=>records}});
 assert.equal(await recordsLoader('records'),records);
 assert.equal(archivePath('search'),'historical-search/index.json');
 const search={schemaVersion:1,years:[2024],matches:[],players:[],coverage:{conflicts:[],missingDetails:0}};
 const searchCalls=[],searchLoader=createArchiveLoader(async url=>{searchCalls.push(url);return {ok:true,json:async()=>search}});
 assert.equal(await searchLoader('search'),search);assert.equal(await searchLoader('search'),search);
 assert.deepEqual(searchCalls,['historical-search/index.json']);
 assert.equal(archivePath('playerComparison'),'historical-player-comparison/index.json');
 const comparison={schemaVersion:1,years:[2024],players:[],coverage:{calendarYears:[2024]}};
 const comparisonCalls=[],comparisonLoader=createArchiveLoader(async url=>{comparisonCalls.push(url);return {ok:true,json:async()=>comparison}});
 assert.equal(await comparisonLoader('playerComparison'),comparison);assert.equal(await comparisonLoader('playerComparison'),comparison);
 assert.deepEqual(comparisonCalls,['historical-player-comparison/index.json']);
 const coachData={schemaVersion:1,years:[2024],coaches:[],matches:[],coverage:{assignedTeamMatches:0}};
 const coachCalls=[],coachLoader=createArchiveLoader(async url=>{coachCalls.push(url);return {ok:true,json:async()=>coachData}});
 assert.equal(await coachLoader('coaches'),coachData);assert.equal(await coachLoader('coaches'),coachData);assert.deepEqual(coachCalls,['historical-coaches/index.json']);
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
 const {comparisonMetrics}=await import('../public/historical-player-comparison.mjs');
 class E{
  constructor(tag){this.tag=tag;this.children=[];this.listeners={};this.attrs={};this.style={};this.value='';this._text='';}
  set textContent(v){this._text=String(v);this.children=[]}get textContent(){return this._text+this.children.map(c=>c.textContent).join('')}
  append(...c){this.children.push(...c)}replaceChildren(...c){this._text='';this.children=c}
  setAttribute(k,v){this.attrs[k]=v}addEventListener(k,v){this.listeners[k]=v}
  showModal(){this.open=true}close(){this.open=false;this.listeners.close?.()}focus(){}
 }
 const old=globalThis.document;globalThis.document={createElement:t=>new E(t)};
 const walk=(n,p)=>[...(p(n)?[n]:[]),...n.children.flatMap(c=>walk(c,p))];
 const tick=()=>new Promise(r=>setImmediate(r));
 const calls=[],m={id:10,home:2994,away:2315,competition:265,round:'Regular Season - 1',season:2018,date:'2018-05-01T18:00:00Z',status:{short:'FT'},played:true,goals:{home:1,away:0},venue:{name:'Estadio de prueba'},detail:'details/2018/10.json'};
 let fail2019=true;
 const m2={...m,id:20,season:2019,date:'2019-06-01T18:00:00Z',home:2315,away:2994,goals:{home:2,away:2},detail:'details/2019/20.json'};
 const otherSeason={season:2019,fixtures:[m2],standings:[],standingsState:'reconciled',standingsReview:[],rankings:{}};
 const sampleRow=(season,team,goals)=>({season,team,competition:265,kind:'stats',position:'Attacker',values:Object.fromEntries(Object.keys(comparisonMetrics).map(k=>[k,{played:1,starts:1,minutes:90,goals,assists:0}[k]??null])),review:null,issues:[]});
 const load=async(type,y,id)=>{calls.push([type,y,id]);if(type==='season'&&y===2019){if(fail2019){fail2019=false;throw Error('offline')}return otherSeason}return ({
  index:{seasons:[{season:2018},{season:2019}]},catalog:{teams:[{id:2994,names:['UC']},{id:2315,names:['Colo-Colo']}],leagues:[{id:265,names:['Primera División']}],players:[{id:10,names:['Jugador'],seasons:[2018,2019]}]},
  season:{season:2018,fixtures:[m],standings:[],standingsState:'partial-snapshot',standingsReview:[],rankings:{}},
  players:{season:y,rows:[{player:10,team:y===2019?2315:2994,competition:265,variants:[{metrics:{games:{minutes:90,appearences:1,lineups:1},goals:{total:1,assists:0}}}]}]},
  detail:{match:m,lineups:[{team:2994,coach:{id:1,name:'DT'},formation:null,startXI:[{id:10,name:'Jugador',number:9,pos:'F',grid:null},{id:0,name:'Desconocido',number:20,pos:'M',grid:null}],substitutes:[]}],events:[],teamStatistics:[],playerStatistics:[]},
  records:{schemaVersion:1,years:[2019,2018],conflicts:[],exclusions:[],records:[{...m,coach:{id:1,name:'DT prueba'},players:[{id:10,pj:1,g:1,a:0},{id:11,pj:1,g:0,a:1}],goalEvents:true,appearanceEvidence:true,detailMatched:true,unattributed:0,ownGoalsFor:0},{...m2,players:[{id:10,pj:1,g:0,a:0}],unattributed:2}]},
  search:{schemaVersion:1,years:[2019,2018],coverage:{conflicts:[],missingDetails:0},players:[{id:10,name:'Jugador',aliases:['Jugador','J. Prueba'],years:[2019,2018],affiliations:[[2018,2994,265,3],[2019,2315,265,1]]}],matches:[{...m,lineups:[[2994,[10]]],detail:true},{...m2,lineups:[],detail:false}]},
  playerComparison:{schemaVersion:1,years:[2019,2018],coverage:{calendarYears:[2019,2018]},players:[{id:10,name:'Jugador',aliases:['J. Prueba'],years:[2019,2018],rows:[sampleRow(2019,2994,2),sampleRow(2018,2994,1)]},{id:20,name:'Otro jugador',aliases:['Otro'],years:[2018],rows:[sampleRow(2018,2315,0)]}]},
  coaches:{schemaVersion:1,years:[2019,2018],coverage:{assignedTeamMatches:2},coaches:[{id:1,sourceIds:[1],name:'DT prueba',aliases:[],career:[],birth:{},nationality:'Chile',photo:null},{id:2,sourceIds:[2],name:'Otro DT',aliases:[],career:[],birth:{},nationality:'Argentina',photo:null}],matches:[{...m,assignments:[{team:2994,coach:1,formation:'4-4-2',sourceId:1}]},{...m2,assignments:[{team:2994,coach:2,formation:'4-3-3',sourceId:2}]}]},
  profile:{players:[{id:10,profile:{name:'Jugador',nationality:'Chile',birth:{}}}]}
 })[type]};
 try{
  const root=new E('section');const controller=mountHistoricalArchive(root,load);assert.equal(mountHistoricalArchive(root,load),controller);
  await tick();assert.deepEqual(calls.map(c=>c[0]),['index','catalog','season']);
  const fixture=walk(root,n=>n.tag==='button'&&n.textContent==='Ver ficha del partido')[0];await fixture.listeners.click();assert.ok(calls.some(c=>c[0]==='detail'));assert.match(root.textContent,/Alineación no informada/);
  const dialogs=walk(root,n=>n.tag==='dialog');assert.equal(dialogs[0].open,true);
  const matchProfile=walk(dialogs[0],n=>n.attrs['aria-label']==='Ver perfil histórico de Jugador')[0];assert.ok(matchProfile);
  assert.equal(walk(dialogs[0],n=>n.attrs['aria-label']==='Ver perfil histórico de Desconocido').length,0);
  await matchProfile.listeners.click();assert.equal(dialogs[1].open,true);assert.equal(dialogs[0].open,true);
  assert.match(dialogs[1].textContent,/Trayectoria por temporada/);dialogs[1].close();assert.equal(dialogs[0].open,true);dialogs[0].close();
  const clickTab=label=>walk(root,n=>n.tag==='button'&&n.textContent===label)[0].listeners.click();
  assert.match(root.textContent,/Últimos partidos/);
  await clickTab('Clasificación');assert.match(root.textContent,/Tabla parcial/);
  await clickTab('Estadísticas');await tick();assert.equal(calls.at(-1)[0],'players');
  const p=walk(root,n=>n.tag==='button'&&n.textContent==='Jugador')[0];await p.listeners.click();assert.ok(calls.some(c=>c[0]==='profile'&&c[2]===10));assert.equal(dialogs[1].open,true);assert.match(dialogs[1].textContent,/Chile/);
  assert.match(dialogs[1].textContent,/Acumulado en Universidad Católica/);assert.match(dialogs[1].textContent,/Trayectoria por temporada/);
  assert.equal(walk(dialogs[1],n=>n.className==='dc-career-chart-row').length,2);
  const teamFilter=walk(dialogs[1],n=>n.attrs['aria-label']==='Equipo de trayectoria')[0];teamFilter.value='2315';teamFilter.listeners.change();
  const detailTable=walk(dialogs[1],n=>n.tag==='table'&&n.attrs['aria-label']==='Trayectoria por equipo y competición')[0];
  assert.match(detailTable.textContent,/Colo-Colo/);assert.doesNotMatch(detailTable.textContent,/Universidad Católica/);
  dialogs[1].close();
  await clickTab('Plantel');assert.match(root.textContent,/1 jugadores registrados/);
  fail2019=true;await controller.showView('h2h','colo-colo');assert.match(root.textContent,/Universidad Católica vs Colo-Colo/);assert.match(root.textContent,/1 partidos con marcador final/);
  assert.match(root.textContent,/Temporadas consultadas: 2018/);assert.match(root.textContent,/Cobertura incompleta/);
  await walk(root,n=>n.tag==='button'&&n.textContent==='Reintentar')[0].listeners.click();
  assert.match(root.textContent,/Temporadas consultadas: 2018, 2019/);assert.match(root.textContent,/2 partidos con marcador final/);
  const scope=walk(root,n=>n.attrs['aria-label']==='Período de enfrentamientos')[0];scope.value='year';scope.listeners.change();await tick();
  assert.match(root.textContent,/1 partidos con marcador final/);
  fail2019=true;await clickTab('Comparar temporadas');
  assert.match(root.textContent,/Comparación histórica/);assert.match(root.textContent,/Temporadas no disponibles: 2019/);
  assert.equal(walk(root,n=>n.className==='dc-history-filters')[0].hidden,true);
  await walk(root,n=>n.tag==='button'&&n.textContent==='Reintentar')[0].listeners.click();
  assert.doesNotMatch(root.textContent,/Temporadas no disponibles/);
  assert.equal(walk(root,n=>n.className==='dc-compare-chart-row').length,2);
  const before=calls.length,metric=walk(root,n=>n.attrs['aria-label']==='Gráfico de evolución')[0];
  metric.value='gfRate';metric.listeners.change();assert.match(root.textContent,/Goles a favor por partido/);assert.equal(calls.length,before);
  const pair=walk(root,n=>n.attrs['aria-label']==='Temporada B')[0];pair.value='2018';pair.listeners.change();assert.equal(calls.length,before);
  await clickTab('Resumen');assert.equal(walk(root,n=>n.className==='dc-history-filters')[0].hidden,false);
  assert.match(root.textContent,/Últimos partidos/);
  assert.equal(calls.filter(c=>c[0]==='detail').length,1);
  assert.equal(calls.filter(c=>c[0]==='records').length,0);
  await clickTab('Récords');assert.match(root.textContent,/Récords históricos/);
  assert.equal(walk(root,n=>n.className==='dc-history-filters')[0].hidden,true);
  assert.match(root.textContent,/Mayores victorias/);await walk(root,n=>n.tag==='button'&&n.textContent==='Ver ficha del partido')[0].listeners.click();assert.equal(dialogs[0].open,true);dialogs[0].close();
  const beforeRecords=calls.length;await clickTab('Jugadores');assert.match(root.textContent,/Ranking acumulado en UC/);assert.match(root.textContent,/Comparar dos jugadores/);
  const ranking=walk(root,n=>n.attrs['aria-label']==='Ranking de jugadores')[0];ranking.value='a';ranking.listeners.change();assert.equal(calls.length,beforeRecords);
  await clickTab('Entrenadores y estadios');assert.match(root.textContent,/DT prueba/);
  const recordYear=walk(root,n=>n.attrs['aria-label']==='Período de récords')[0];recordYear.value='2019';recordYear.listeners.change();assert.doesNotMatch(root.textContent,/DT prueba/);
  await clickTab('Resumen');assert.equal(walk(root,n=>n.className==='dc-history-filters')[0].hidden,false);
  await clickTab('Récords');assert.equal(walk(root,n=>n.attrs['aria-label']==='Período de récords')[0].value,'2019');
  assert.equal(calls.filter(c=>c[0]==='search').length,0);
  await clickTab('Buscar');assert.match(root.textContent,/Buscador histórico/);assert.match(root.textContent,/1 jugador encontrado/);
  assert.equal(walk(root,n=>n.className==='dc-history-filters')[0].hidden,true);
  const q=walk(root,n=>n.attrs['aria-label']==='Nombre del jugador')[0],beforeSearch=calls.length;
  q.value='Prueba';q.listeners.input();assert.match(root.textContent,/1 jugador encontrado/);
  q.value='No existe';q.listeners.input();assert.match(root.textContent,/No hay coincidencias/);assert.equal(calls.length,beforeSearch);
  q.value='Jugador';q.listeners.input();await walk(root,n=>n.tag==='button'&&n.textContent==='Jugador')[0].listeners.click();assert.equal(dialogs[1].open,true);dialogs[1].close();
  await clickTab('Ver partidos en nómina');assert.match(root.textContent,/En nómina: Jugador/);assert.match(root.textContent,/1 partido encontrado/);
  await walk(root,n=>n.tag==='button'&&n.textContent==='Ver ficha del partido')[0].listeners.click();assert.equal(dialogs[0].open,true);dialogs[0].close();
  const beforeFilter=calls.length;await clickTab('Quitar jugador');const qMatch=walk(root,n=>n.attrs['aria-label']==='Equipo, fecha, marcador o estadio')[0];qMatch.value='Colo Colo';qMatch.listeners.input();assert.equal(calls.length,beforeFilter);
  assert.match(root.textContent,/1 partido encontrado/); // only the match with ficha remains
  await clickTab('Buscar jugadores');assert.equal(walk(root,n=>n.attrs['aria-label']==='Nombre del jugador')[0].value,'Jugador');
  await clickTab('Resumen');assert.equal(walk(root,n=>n.className==='dc-history-filters')[0].hidden,false);
  await clickTab('Buscar');assert.equal(walk(root,n=>n.attrs['aria-label']==='Nombre del jugador')[0].value,'Jugador');
  assert.equal(calls.filter(c=>c[0]==='playerComparison').length,0);
  await clickTab('Comparar jugadores');assert.match(root.textContent,/Comparación de jugadores/);assert.match(root.textContent,/Evolución por temporada/);
  assert.equal(walk(root,n=>n.className==='dc-history-filters')[0].hidden,true);
  const compBefore=calls.length,role=walk(root,n=>n.attrs['aria-label']==='Grupo de indicadores')[0];role.value='general';role.listeners.change();
  assert.match(root.textContent,/Titularidades/);await clickTab('Por 90 minutos');assert.match(root.textContent,/General · por 90 minutos/);
  const yearB=walk(root,n=>n.attrs['aria-label']==='Temporada jugador B')[0];yearB.value='2019';yearB.listeners.change();
  const qB=walk(root,n=>n.attrs['aria-label']==='Buscar jugador B')[0];qB.value='Otro';qB.listeners.input();
  const choice=walk(root,n=>n.attrs['aria-label']==='Seleccionar jugador B')[0];choice.value='20';choice.listeners.change();
  assert.match(root.textContent,/Otro jugador/);assert.equal(calls.length,compBefore);
  const trends=walk(root,n=>n.attrs['aria-label']==='Indicador de evolución')[0];trends.value='assists';trends.listeners.change();assert.equal(calls.length,compBefore);
  await clickTab('Resumen');assert.equal(walk(root,n=>n.className==='dc-history-filters')[0].hidden,false);
  await clickTab('Comparar jugadores');assert.equal(walk(root,n=>n.attrs['aria-label']==='Seleccionar jugador B')[0].value,'20');
  assert.equal(walk(root,n=>n.attrs['aria-pressed']==='true').filter(n=>n.className==='dc-history-tab').length,1);
  assert.equal(calls.filter(c=>c[0]==='coaches').length,0);
  await clickTab('Entrenadores');assert.match(root.textContent,/Entrenadores históricos/);assert.match(root.textContent,/2 entrenadores/);
  assert.equal(walk(root,n=>n.className==='dc-history-filters')[0].hidden,true);
  const coachBefore=calls.length,coachSearch=walk(root,n=>n.attrs['aria-label']==='Buscar entrenador')[0];
  coachSearch.value='prueba';coachSearch.listeners.input();assert.match(root.textContent,/1 entrenador/);assert.equal(calls.length,coachBefore);
  const coachLink=walk(root,n=>n.tag==='button'&&n.textContent==='DT prueba')[0];await coachLink.listeners.click();
  assert.equal(dialogs[2].open,true);assert.match(dialogs[2].textContent,/Rendimiento por temporada/);
  await walk(dialogs[2],n=>n.tag==='button'&&n.textContent==='Ver ficha del partido')[0].listeners.click();assert.equal(dialogs[2].open,false);assert.equal(dialogs[0].open,true);
  const pitchDT=walk(dialogs[0],n=>n.attrs['aria-label']==='Ver perfil del entrenador DT')[0];assert.ok(pitchDT);
  await pitchDT.listeners.click();assert.equal(dialogs[0].open,true);assert.equal(dialogs[2].open,true);dialogs[2].close();dialogs[0].close();
  await clickTab('Comparar entrenadores');assert.match(root.textContent,/Comparación directa/);assert.match(root.textContent,/Otro DT/);
  await clickTab('Récords');
  const yearFilter=walk(root,n=>n.attrs['aria-label']==='Período de récords')[0];yearFilter.value='all';yearFilter.listeners.change();
  const recordsCoach=walk(root,n=>n.tag==='button'&&n.textContent==='DT prueba · ID 1')[0];assert.ok(recordsCoach);
  await recordsCoach.listeners.click();assert.equal(dialogs[2].open,true);dialogs[2].close();

  await clickTab('Resumen');assert.equal(walk(root,n=>n.className==='dc-history-filters')[0].hidden,false);

 }finally{globalThis.document=old}
});

test('historical balance counts completed scored fixtures only and ignores penalty shootouts',()=>{
 const m={id:1,home:2994,away:2315,competition:265,date:'2024-05-01',played:true,status:{short:'PEN'},goals:{home:1,away:1}};
 const another={...m,id:2,date:'2025-05-01',home:2315,away:2994,status:{short:'FT'},goals:{home:0,away:2}};
 const unknown={...m,id:3,goals:{home:null,away:null}};
 const cancelled={...m,id:4,status:{short:'CANC'}};
 const conflict={...m,id:5};
 const {rows,conflicts}=historicalFixtures([{season:2024,fixtures:[m,unknown,cancelled,conflict]},{season:2025,fixtures:[m,another,{...conflict,goals:{home:3,away:2}}]}]);
 assert.deepEqual(conflicts,[5]);assert.equal(rows.length,4);assert.equal(rows[0].id,2);
 assert.equal(scoredFixture(unknown),false);assert.equal(scoredFixture(cancelled),false);
 assert.deepEqual(historyBalance(rows,2994),{played:2,wins:1,draws:1,losses:0,gf:3,ga:1});
});
test('historical plantel groups player by club and records competitions without summing metrics',()=>{
 const a={player:2,team:2994,competition:265,variants:[{metrics:{games:{position:'Defender'}}}]};
 const rows=historicalRosterRows([a,{...a,competition:11},{...a,team:2315},{...a,competition:267,variants:[{},{}]}]);
 assert.equal(rows.length,2);assert.deepEqual(rows[0].competitions,[265,11,267]);assert.deepEqual(rows[0].positions,['Defender']);
});
