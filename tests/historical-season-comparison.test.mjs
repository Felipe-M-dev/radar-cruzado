import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compareHistoricalSeasons,recordedStreaks,historicalHonours} from '../public/historical-season-comparison.mjs';
const game=(id,extra={})=>({id,season:2024,home:2994,away:1,competition:265,round:'Regular Season - '+id,date:'2024-01-'+String(id).padStart(2,'0')+'T12:00:00Z',played:true,status:{short:'FT'},goals:{home:2,away:1},...extra});
const season=(fixtures,extra={})=>({season:2024,fixtures,standingsState:'unavailable',standings:[],...extra});
test('regular league excludes finals and other competitions, all scope includes them, unknowns are not zero',()=>{
 const fixtures=[game(1),game(2,{home:1,away:2994,goals:{home:2,away:2},status:{short:'PEN'},score:{penalty:{home:3,away:5}}}),game(3,{round:'Final'}),game(4,{competition:527,round:'Final'}),game(5,{played:false,status:{short:'CANC'},goals:{home:null,away:null}})];
 const [r,missing]=compareHistoricalSeasons([season(fixtures)],[2024,2023]).rows;
 assert.equal(r.played,2);assert.equal(r.wins,1);assert.equal(r.draws,1);assert.equal(r.gf,4);assert.equal(r.ga,3);assert.equal(r.winRate,50);assert.equal(r.unscored,1);assert.equal(r.otherLeague,1);assert.equal(r.home.played,1);assert.equal(r.away.played,1);assert.equal(missing.available,false);
 assert.equal(compareHistoricalSeasons([season(fixtures)],[2024],'all').rows[0].played,4);
 assert.equal(compareHistoricalSeasons([season(fixtures)],[2024],'527').rows[0].played,1);
 const empty=compareHistoricalSeasons([season(fixtures)],[2024],'13').rows[0];assert.equal(empty.winRate,null);assert.equal(empty.gfRate,null);assert.equal(empty.streaks,null);
});
test('streaks respect chronology, losses, cancellations, unresolved matches and missing dates',()=>{
 const games=[game(1),game(2,{played:false,status:{short:'CANC'}}),game(3),game(4,{played:false,status:{short:'PST'}}),game(5),game(6,{goals:{home:0,away:0}}),game(7),game(8,{goals:{home:0,away:1}}),game(9,{goals:{home:0,away:1}})];
 assert.deepEqual(recordedStreaks(games.reverse()),{wins:2,unbeaten:3,losses:2});
 assert.equal(recordedStreaks([game(1,{date:null})]),null);
 assert.equal(recordedStreaks([game(1),game(2,{date:game(1).date})]),null);
});
test('conflicting fixture scores, phases or seasons never silently enter comparison',()=>{
 const m=game(1),r=compareHistoricalSeasons([season([m,m,game(2),game(2,{goals:{home:0,away:1}}),game(3),game(3,{round:'Final'})])],[2024]).rows[0];
 assert.equal(r.played,1);assert.equal(r.conflictCount,2);assert.equal(r.streaks,null);
 const other=season([{...m,season:2023}],{season:2023});
 assert.equal(compareHistoricalSeasons([season([m]),other],[2024,2023]).rows[0].played,0);
});
test('partial or inconsistent tables cannot provide final rank and points',()=>{
 const table={rank:1,points:3,team:{id:2994},all:{played:1,win:1,draw:0,lose:0,goals:{for:2,against:1}}};
 const mk=(state,t=table)=>season([game(1)],{standings:[[t]],standingsState:state});
 assert.deepEqual(compareHistoricalSeasons([mk('reconciled')],[2024]).rows[0].table,{state:'reconciled',rank:1,points:3});
 assert.deepEqual(compareHistoricalSeasons([mk('partial-snapshot')],[2024]).rows[0].table,{state:'partial-snapshot'});
 assert.deepEqual(compareHistoricalSeasons([mk('reconciled',{...table,all:{...table.all,played:2}})],[2024]).rows[0].table,{state:'review'});
});
test('officially documented titles are independent of provider ranks',()=>{
 assert.equal(historicalHonours.length,7);
 assert.deepEqual(historicalHonours.filter(t=>t.competition===265).map(t=>t.year),[2018,2019,2020,2021]);
 assert.deepEqual(historicalHonours.filter(t=>t.competition===527).map(t=>t.year),[2019,2020,2021]);
 assert.ok(historicalHonours.every(t=>t.source.startsWith('https://cruzados.cl/')));
});
test('real archive: 2018 partial, 2021 reconciled, 2026 regular round distinct from final',()=>{
 const years=[2018,2021,2024,2026];
 const seasons=years.map(y=>JSON.parse(readFileSync(new URL('../public/historical-data/seasons/'+y+'.json',import.meta.url),'utf8')));
 const rows=compareHistoricalSeasons(seasons,years).rows;
 assert.equal(rows.find(r=>r.year===2018).played,30);assert.equal(rows.find(r=>r.year===2018).table.state,'partial-snapshot');
 assert.deepEqual(rows.find(r=>r.year===2021).table,{state:'reconciled',rank:1,points:68});
 assert.equal(rows.find(r=>r.year===2024).played,30);assert.equal(rows.find(r=>r.year===2026).played,30);assert.equal(rows.find(r=>r.year===2026).otherLeague,1);
});
