import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {UC,historyBalance,historicalFixtures} from '../public/historical-archive.mjs';
import {extractMatchRecords,buildRecordsArchive,historicalRecords} from '../public/historical-records.mjs';

const match=(id=1,extra={})=>({id,season:2024,home:UC,away:5,competition:265,round:'Regular Season - '+id,date:'2024-05-'+String(id).padStart(2,'0')+'T18:00:00Z',status:{short:'FT'},played:true,goals:{home:1,away:0},detail:true,venue:{id:1,name:'Estadio Uno',city:'Santiago'},...extra});
const event=(team,detail,id,assist=0,elapsed=80,extra=null)=>({team:{id:team},type:'Goal',detail,player:{id},assist:{id:assist},time:{elapsed,extra}});
const detail=(m,events=[],extra={})=>({match:m,events,lineups:[{team:UC,coach:{id:1,name:'DT Uno'},startXI:Array.from({length:11},(_,i)=>({id:i+1})),substitutes:[{id:12},{id:13},{id:14}]}],playerStatistics:[],...extra});
const player=(r,id)=>r.players.find(p=>p.id===id);

test('reconstructs appearances and reconciles goals, assists, own goals, penalties and duplicate events',()=>{
 const m=match(1,{goals:{home:3,away:0}});
 const a=event(UC,'Normal Goal',1,2,10),sub={team:{id:UC},type:'subst',player:{id:3},assist:{id:12},time:{elapsed:60}};
 const events=[a,{...a,player:{id:1,name:'variante'}},event(UC,'Penalty',12,2,85),event(UC,'Own Goal',99,0,89),event(UC,'Missed Penalty',2,0,90),sub,sub];
 const d=detail(m,events,{playerStatistics:[{team:UC,players:[{player:{id:13},statistics:[{games:{minutes:5}}]},{player:{id:99},statistics:[{games:{minutes:30}}]},{player:{id:14},statistics:[{games:{minutes:0}}]}]}]});
 const r=extractMatchRecords(m,d);
 assert.equal(r.goalEvents,true);assert.equal(r.appearanceEvidence,true);assert.equal(r.ownGoalsFor,1);assert.equal(r.unattributed,0);
 assert.deepEqual(player(r,1),{id:1,pj:1,g:1,a:0});assert.deepEqual(player(r,2),{id:2,pj:1,g:0,a:1});
 assert.deepEqual(player(r,12),{id:12,pj:1,g:1,a:0});assert.equal(player(r,13).pj,1);assert.equal(player(r,14),undefined);assert.equal(player(r,99),undefined);
});
test('shootouts are removed only when penalty score and play score reconcile',()=>{
 const m=match(1,{status:{short:'PEN'},goals:{home:1,away:1},score:{penalty:{home:2,away:1}}});
 const regulation=[event(UC,'Normal Goal',1,2,90),event(5,'Normal Goal',80,0,120)];
 const kicks=[event(UC,'Penalty',2,0,120,1),event(5,'Penalty',81,0,120,2),event(UC,'Penalty',3,0,120,3)];
 let r=extractMatchRecords(m,detail(m,[...regulation,...kicks]));
 assert.equal(r.goalEvents,true);assert.equal(player(r,1).g,1);assert.equal(player(r,2).g,0);assert.equal(player(r,3).g,0);
 r=extractMatchRecords(m,detail(m,[...regulation,...kicks.slice(1)]));assert.equal(r.goalEvents,false);assert.equal(r.unattributed,1);assert.equal(player(r,1).g,0);
 r=extractMatchRecords(m,detail(m,regulation));assert.equal(r.goalEvents,true);
});
test('does not attribute goals or appearances through mismatched identities or match detail',()=>{
 const m=match();
 let r=extractMatchRecords(m,detail(m,[event(UC,'Normal Goal',99,2)]));
 assert.equal(r.unattributed,1);assert.equal(player(r,2).a,0);assert.equal(player(r,99),undefined);
 r=extractMatchRecords(m,detail({...m,away:6},[event(UC,'Normal Goal',1,2)]));
 assert.equal(r.detailMatched,false);assert.equal(r.players.length,0);
 const d=detail(m,[event(UC,'Normal Goal',1,2)]);d.lineups[0].substitutes.push({id:1});
 r=extractMatchRecords(m,d);assert.equal(r.appearanceEvidence,false);assert.equal(r.unattributed,1);assert.equal(player(r,1),undefined);
});
test('scope, opponents, venue aliases, coach IDs, streak boundaries and fixture conflicts',()=>{
 const a=match(1),b=match(2,{venue:{name:'Uno',city:'Santiago de Chile'}}),c=match(3,{played:false,status:{short:'PST'},goals:{home:null,away:null}}),d=match(4),e=match(5,{competition:265,round:'Final',goals:{home:3,away:0}}),f=match(6,{season:2025,date:'2025-05-01T18:00:00Z',venue:{id:2,name:'Otro',city:'Santiago'}});
 const seasons=[{season:2024,fixtures:[a,b,c,d,e]},{season:2025,fixtures:[f]}];
 const source=buildRecordsArchive(seasons,m=>{const v=detail(m,Array.from({length:m.goals.home},(_,i)=>event(UC,'Normal Goal',1,2,10+i)));if(m.id===6)v.lineups[0].coach={id:2,name:'DT Uno'};return v});
 const r=historicalRecords(source,{competition:'league',minRival:3});
 assert.equal(r.balance.played,4);assert.equal(r.streaks.wins.count,2);assert.equal(r.coaches.length,2);assert.equal(r.venues.length,2);assert.equal(r.venues.find(v=>v.key==='id:1').played,3);assert.equal(r.favourable[0].played,4);
 assert.equal(historicalRecords(source,{competition:'all'}).balance.played,5);
 assert.equal(historicalRecords(source,{year:2025,minRival:2}).favourable.length,0);
 const inconsistent=buildRecordsArchive([...seasons,{season:2024,fixtures:[{...a,goals:{home:9,away:0}}]}],()=>null);
 assert.deepEqual(inconsistent.conflicts,[1]);assert.equal(historicalRecords(inconsistent).streaks.wins,null);
});
test('the shipped UC record index is deterministic and conserves all goals and fixture totals',()=>{
 const read=p=>JSON.parse(readFileSync(new URL('../public/historical-data/'+p,import.meta.url),'utf8'));
 const seasons=read('index.json').seasons.map(s=>read('seasons/'+s.season+'.json'));
 const stored=JSON.parse(readFileSync(new URL('../public/historical-records/index.json',import.meta.url),'utf8'));
 const rebuilt=buildRecordsArchive(seasons,m=>read('details/'+m.season+'/'+m.id+'.json'));
 assert.deepEqual(stored,rebuilt);
 const ids=new Set(stored.records.map(m=>m.id));assert.equal(ids.size,stored.records.length);
 for(const year of [...stored.years,'all']){
   const r=historicalRecords(stored,{year,competition:'all'});
   const rows=historicalFixtures(seasons.filter(s=>year==='all'||s.season===year)).rows;
   assert.deepEqual(r.balance,historyBalance(rows,UC));
   assert.equal(r.balance.gf,r.players.reduce((n,p)=>n+p.g,0)+r.metrics.unattributed+r.metrics.ownGoalsFor);
   assert.ok(r.players.every(p=>p.g>=0&&p.a>=0&&p.pj<=r.balance.played));
 }
 assert.equal(historicalRecords(stored,{competition:'all'}).balance.played,369);
});
