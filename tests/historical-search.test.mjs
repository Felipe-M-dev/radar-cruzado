import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildHistoricalSearch,createHistoricalSearch,normalizeSearch} from '../public/historical-search.mjs';
import {UC,historicalFixtures} from '../public/historical-archive.mjs';
const catalog={players:[{id:1,names:['F. Tést'],seasons:[2024,2025]},{id:2,names:['F. Tést'],seasons:[2024]},{id:6,names:['Solo perfil'],seasons:[2025]}],
 teams:[{id:UC,names:['U. Catolica']},{id:2323,names:['Universidad de Chile']},{id:2315,names:['Colo Colo']}],
 leagues:[{id:265,names:['Primera División']},{id:267,names:['Copa Chile']}]};
const opts={teamName:id=>catalog.teams.find(v=>v.id===id)?.names[0]??String(id),competitionName:id=>catalog.leagues.find(v=>v.id===id)?.names[0]??String(id)};
const fixture=(id,extra={})=>({id,season:2024,home:UC,away:2315,competition:265,date:'2024-05-13T18:00:00Z',round:'Regular Season - 7',goals:{home:3,away:1},status:{short:'FT'},played:true,score:{penalty:null},venue:{name:'San Carlos de Apoquindo',city:'Santiago'},detail:true,...extra});
const m=fixture(10),m2=fixture(11,{season:2025,home:2323,away:UC,competition:267,date:'2025-05-14T18:00:00Z',goals:{home:1,away:1},status:{short:'PEN'},score:{penalty:{home:5,away:4}}}),m3=fixture(12,{season:2025,competition:267,detail:null,played:false,status:{short:'PST'},goals:{home:0,away:0},date:'2025-06-14T18:00:00Z'});
const seasons=[{season:2024,fixtures:[m]},{season:2025,fixtures:[m2,m3]}];
const seasonPlayers=[{season:2024,rows:[{player:1,team:UC,competition:265},{player:2,team:2315,competition:265},{player:4,team:UC,competition:265}]},{season:2025,rows:[{player:1,team:2323,competition:267}]}];
const profile=[{id:1,profile:{firstname:'Fernando Andrés',lastname:'Tést Pérez',name:'F. Tést'}},{id:2,profile:{firstname:'Felipe',lastname:'Tést',name:'F. Tést'}}];
const squad=(team,starters,subs=[])=>({team,startXI:starters.map(id=>({id,name:'P '+id})),substitutes:subs.map(id=>({id,name:'P '+id}))});
const detail=m=>({match:m,lineups:m.id===10?[squad(UC,[1,0],[3]),squad(2315,[2])]:[squad(2323,[1]),squad(UC,[7])]});
const build=()=>buildHistoricalSearch(seasons,seasonPlayers,catalog,profile,detail);

test('identity and player affiliation scope use one exact year/team/competition tuple; homonyms remain distinct',()=>{
 const data=build(),engine=createHistoricalSearch(data,catalog,opts);
 assert.equal(normalizeSearch('TÉst-PÉrez'),'test perez');
 assert.deepEqual(engine.searchPlayers({query:'test'}).map(p=>p.id),[2,1]);
 assert.deepEqual(engine.searchPlayers({query:'fernando perez',team:String(UC),year:2024,competition:265}).map(p=>p.id),[1]);
 assert.equal(engine.searchPlayers({query:'Fernando',team:String(UC),year:2025,competition:267}).length,0);
 assert.equal(engine.searchPlayers({query:'Solo perfil',year:2025,team:'all'}).length,1);
 assert.equal(engine.searchPlayers({query:'Solo perfil',year:2025,team:String(UC)}).length,0);
 const p=data.players.find(p=>p.id===1);assert.deepEqual(p.affiliations,[[2025,2323,267,3],[2024,UC,265,3]]);
 assert.deepEqual(data.players.find(p=>p.id===3).affiliations,[[2024,UC,265,2]]);
});
test('match search supports club aliases, exact local dates, scores, venue, opponent, status and locality',()=>{
 const e=createHistoricalSearch(build(),catalog,opts),ids=q=>e.searchMatches(q).map(x=>x.id);
 assert.deepEqual(ids({query:'UC Colo-Colo 13/05/2024 3-1'}),[10]);
 assert.deepEqual(ids({query:'2024-05-13 San Carlos'}),[10]);
 assert.deepEqual(ids({query:'13/05/2025'}),[]);
 assert.deepEqual(ids({query:'U de Chile'}),[11]);
 assert.deepEqual(ids({query:'0-0'}),[]); // postponed is NOT a 0-0 played match
 assert.deepEqual(ids({team:String(UC),result:'draw',locality:'away',rival:'2323'}),[11]);
 assert.deepEqual(ids({team:String(UC),result:'pending'}),[12]);
 assert.deepEqual(ids({team:String(UC),detailOnly:true}),[11,10]);
 assert.deepEqual(ids({team:String(UC),rival:String(UC)}),[]);
});
test('player match link retrieves only rosters for the selected club, not participation or season-only rows',()=>{
 const e=createHistoricalSearch(build(),catalog,opts);
 assert.deepEqual(e.searchMatches({player:1,team:String(UC)}).map(x=>x.id),[10]);
 assert.deepEqual(e.searchMatches({player:1,team:'all'}).map(x=>x.id),[11,10]);
 assert.equal(e.searchMatches({player:4}).length,0); // stats row without lineup evidence
 assert.deepEqual(e.searchMatches({player:3}).map(x=>x.id),[10]); // bench counts as roster only
});
test('invalid or duplicate roster identities and mismatched fixtures excluded; listed match remains searchable without detail',()=>{
 const data=buildHistoricalSearch(seasons,[],catalog,[],v=>{
   if(v.id===11)return {match:{...v,away:2315},lineups:[squad(2323,[8])]};
   return {match:v,lineups:[squad(UC,[1,2,2,3,0]),squad(2315,[1,5])]};
 });
 const d=data.matches.find(x=>x.id===10);
 assert.deepEqual(d.lineups,[[UC,[3]],[2315,[5]]]);
 assert.equal(data.matches.find(x=>x.id===11).detail,false);assert.equal(data.coverage.missingDetails,1);
 assert.equal(data.players.some(p=>p.id===0||p.id===8),false);
 const conflicted=buildHistoricalSearch([...seasons,{season:2024,fixtures:[{...m,goals:{home:9,away:0}}]}],[],catalog,[],detail);
 assert.deepEqual(conflicted.coverage.conflicts,[10]);assert.ok(!conflicted.matches.some(v=>v.id===10));
});
test('shipped search index is deterministic from all archive sources and preserves actual match coverage',()=>{
 const read=p=>JSON.parse(readFileSync(new URL('../public/historical-data/'+p,import.meta.url),'utf8'));
 const idx=read('index.json'),years=idx.seasons.map(s=>s.season),archives=years.map(y=>read('seasons/'+y+'.json')),catalog=read('catalog.json');
 const profiles=Array.from({length:idx.profileBuckets},(_,i)=>read('profiles/'+String(i).padStart(2,'0')+'.json').players).flat();
 const built=buildHistoricalSearch(archives,years.map(y=>read('seasons/'+y+'-players.json')),catalog,profiles,m=>read('details/'+m.season+'/'+m.id+'.json'));
 const stored=JSON.parse(readFileSync(new URL('../public/historical-search/index.json',import.meta.url),'utf8'));
 assert.deepEqual(stored,built);assert.equal(stored.matches.length,historicalFixtures(archives).rows.length);
 assert.equal(stored.players.length,2862);assert.equal(stored.matches.length,2359);assert.equal(stored.coverage.details,2309);assert.equal(stored.coverage.rosters,2308);
 const e=createHistoricalSearch(stored,catalog,{teamName:i=>catalog.teams.find(v=>v.id===i)?.names[0]||String(i),competitionName:i=>catalog.leagues.find(v=>v.id===i)?.names[0]||String(i)});
 assert.deepEqual(e.searchPlayers({query:'Fernando Zampedri',team:String(UC)}).map(v=>v.id),[6529]);
 assert.deepEqual(e.searchMatches({query:'UC 13-05-2018 1-1'}).map(v=>v.id),[81671]);
 assert.ok(e.searchMatches({query:'U de Chile 1-1',team:String(UC)}).every(v=>v.home===2323||v.away===2323));
});
