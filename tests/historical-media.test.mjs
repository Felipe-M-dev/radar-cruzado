import test from 'node:test';
import assert from 'node:assert/strict';
import {historicalMediaPhoto,historicalMediaCrest} from '../public/historical-media.mjs';
import {matchPortraitFor} from '../public/match-lineup-reference.mjs';
import {providerMediaAliases,mergedPlayerPhotos} from '../public/players-data.mjs';
import {classifyMedia} from '../scripts/api-football-media-inventory.mjs';
const index={players:{123:'jpg',124:'png',125:'https://example.org/evil'},teams:{77:'jpg',78:'png'}};
test('local media by exact positive numeric ID; source metadata without license claims',()=>{
 assert.equal(historicalMediaPhoto(123,index).photo,'players/provider-history/123.jpg');
 assert.equal(historicalMediaPhoto(123,index).photoLicense,'Derechos de terceros no verificados');
 assert.equal(historicalMediaPhoto('123',index),null);
 assert.equal(historicalMediaPhoto(125,index),null);
 assert.equal(historicalMediaCrest(77,index),'crests/api-77.jpg');
 assert.equal(historicalMediaCrest(999,index),null);
});
test('existing portraits precede the automatically staged provider fallback',()=>{
 const old={photo:'players/historical-2024/123.webp'};
 assert.equal(matchPortraitFor(123,{}, {123:old},index).photo,old);
 assert.equal(matchPortraitFor(123,{}, {},index).photo.photo,'players/provider-history/123.jpg');
 assert.equal(matchPortraitFor(999,{}, {},index),null);
});
test('linked roster identities only; do not match by name or replace existing portraits',()=>{
 const records=[{id:123,link:{status:'linked',localId:'a'}},{id:124,link:{status:'linked',localId:'b'}},{id:123,link:{status:'linked',localId:'b'}},{id:124,link:{status:'review',localId:'c'}}];
 assert.deepEqual(Object.keys(providerMediaAliases(records,index)),['a']);
 const original={photo:'players/a.webp'};
 assert.equal(mergedPlayerPhotos({}, {},{a:original},records,index).a,original);
});
test('inventory recognizes freshly staged JPEG portraits and crests',()=>{
 const report={schemaVersion:1,provider:'API-Football',inventory:{players:[{id:123}],teams:[{id:77}],leagues:[]}};
 const result=classifyMedia(report,{portrait:id=>matchPortraitFor(id,{}, {},index),club:id=>({team:{crest:historicalMediaCrest(id,index)}}),exists:()=>true});
 assert.equal(result.inventory.players[0].state,'local-reference');
 assert.equal(result.inventory.teams[0].state,'local-reference');
});
