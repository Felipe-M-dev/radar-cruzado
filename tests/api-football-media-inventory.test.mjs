import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyMedia} from '../scripts/api-football-media-inventory.mjs';
test('media inventory only reuses reviewed exact IDs with existing files',()=>{
 const report={schemaVersion:1,provider:'API-Football',inventory:{
 players:[{id:1,names:['Same']},{id:2,names:['Same']},{id:3,names:['Other'],candidate:'https://example.org/evil'}],
 teams:[{id:2994},{id:123}],leagues:[{id:265},{id:999}]}};
 const options={portrait:id=>id===1?{photo:{photo:'players/known.webp'}}:id===3?{photo:{photo:'players/missing.webp'}}:null,
 club:id=>id===2994?{team:{crest:'crests/uc.png'}}:null,
 exists:p=>['players/known.webp','crests/uc.png','competitions/liga-primera.png'].includes(p)};
 const data=classifyMedia(report,options).inventory;
 assert.deepEqual(data.players.map(r=>r.state),['local-reference','pending-review','pending-review']);
 assert.equal(data.players[2].candidate,'https://media.api-sports.io/football/players/3.png');
 assert.deepEqual(data.teams.map(r=>r.local),['crests/uc.png',null]);
 assert.deepEqual(data.leagues.map(r=>r.local),['competitions/liga-primera.png',null]);
 assert.throws(()=>classifyMedia({...report,inventory:{...report.inventory,players:[{id:1},{id:1}]}},options));
});
test('known historical crest and competition assets are reused by exact ID',()=>{
 const report={schemaVersion:1,provider:'API-Football',inventory:{players:[],teams:[{id:135},{id:5635},{id:16730}],leagues:[{id:527},{id:1220}]}};
 const result=classifyMedia(report,{club:()=>null,exists:p=>p!=='crests/deportes-limache.png'}).inventory;
 assert.deepEqual(result.teams.map(r=>r.local),['crests/cruzeiro.png','crests/deportes-concepcion.png',null]);
 assert.deepEqual(result.leagues.map(r=>r.local),['competitions/supercopa.png','competitions/copa-liga.png']);
});
