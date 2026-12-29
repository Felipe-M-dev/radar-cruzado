import {test} from 'node:test';
import assert from 'node:assert/strict';
import {marketQueue,sourceEvidence} from '../public/market-monitor.mjs';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const player={id:'p',name:'Jugador de prueba',status:'negociacion',updated_at:'2026-12-27T00:00:00Z'};
const story=(id,over={})=>({id,origin:'feed',title:'UC alcanza acuerdo con Jugador de prueba',source:'Medio '+id,url:'https://example.test/'+id,published_at:'2026-12-29T13:00:00Z',player_ids:['p'],assessment:{scope:'player_market',priority:'possible_change',claim:'acuerdo',source_type:'press',possible_names:[],metadata_fields:[]},...over});
const state=news=>({editorial_at:player.updated_at,players:[player],news,news_reviews:[]});
test('priority attribution distinguishes an exact X post from mentions and spoofed hosts',()=>{
 assert.equal(sourceEvidence(story('a',{url:'https://x.com/CLMerlo/status/123'})).kind,'direct');
 assert.equal(sourceEvidence(story('a',{url:'https://twitter.com/M_EscobarAlvear/status/123'})).rank,1);
 assert.equal(sourceEvidence(story('a',{url:'https://x.com/BSampieri/status/123'})).rank,3);
 assert.equal(sourceEvidence(story('a',{title:'UC: acuerdo según César Luis Merlo'})).kind,'mention');
 assert.equal(sourceEvidence(story('a',{url:'https://x.com.example.test/CLMerlo/status/123'})).kind,'press');
 assert.equal(sourceEvidence(story('a',{url:'https://x.com/CLMerlo'})).kind,'press');
});
test('groups exact player identities and removes same URL or normalized title without claiming independent corroboration',()=>{
 const original=state([story('a'),story('b'),story('c',{title:'Nuevo acuerdo en la UC',url:'https://example.test/a?utm_source=rss'}),story('d',{title:'UC: acuerdo según CLMerlo'})]);
 const before=structuredClone(original),[g]=marketQueue(original);
 assert.equal(g.playerId,'p');assert.equal(g.headlineCount,4);assert.equal(g.duplicates,2);
 assert.equal(g.publisherCount,2);assert.equal(g.suggestedStatus,'acuerdo');assert.equal(g.items[0].source.kind,'mention');
 assert.deepEqual(original,before);
});
test('conflicts, official claims from press, and metadata never suggest an approved state',()=>{
 const a=story('a'), b=story('b',{title:'UC: no existe acuerdo',assessment:{...a.assessment,claim:'acuerdo_negado',priority:'possible_conflict'}});
 assert.equal(marketQueue(state([a,b]))[0].conflicting,true);
 assert.equal(marketQueue(state([a,b]))[0].suggestedStatus,null);
 const official=story('c',{assessment:{...a.assessment,claim:'oficial',priority:'official_review'}});
 assert.equal(marketQueue(state([official]))[0].suggestedStatus,null);
 const direct={...official,url:'https://cruzados.cl/news/detail/nuevo-jugador/',assessment:{...official.assessment,source_type:'club_direct'}};
 assert.equal(marketQueue(state([direct]))[0].suggestedStatus,'oficial');
 const question=story('q',{title:'¿Se va a Colo Colo? UC busca permanencia de Jugador de prueba',assessment:{...a.assessment,claim:'salida_reportada'}});
 assert.equal(marketQueue(state([question]))[0].suggestedStatus,null);
 const metadata={...a,assessment:{...a.assessment,priority:'metadata_review',metadata_fields:['excerpt']}};
 assert.equal(marketQueue(state([metadata]))[0].suggestedStatus,null);
});
test('reviewed, stale and outside-market detections are excluded; new and ambiguous names are separate',()=>{
 const a=story('a'), n=story('b',{player_ids:[],assessment:{...a.assessment,possible_names:['Nuevo Nombre'],priority:'new_name_review'}}), ambiguous=story('c',{player_ids:['p','other'],assessment:{...a.assessment,priority:'ambiguous'}});
 const d=state([a,n,ambiguous,story('d',{published_at:player.updated_at}),story('e',{assessment:{...a.assessment,scope:'staff'}})]);
 d.news_reviews=[{id:'a'}];
 const groups=marketQueue(d);assert.equal(groups.length,2);
 assert.ok(groups.some(g=>g.name==='Nuevo Nombre'&&!g.playerId));assert.ok(groups.some(g=>g.name==='Identidad por verificar'));
 assert.ok(groups.every(g=>g.suggestedStatus===null));
});
test('hourly report is generated from the same queue and is read only',()=>{
 const dir=mkdtempSync(join(tmpdir(),'dc-market-'));
 try{const path=join(dir,'state.json');writeFileSync(path,JSON.stringify(state([story('a')])));
 const report=execFileSync(process.execPath,['scripts/market-report.mjs',path],{encoding:'utf8'});
 assert.match(report,/Jugador de prueba/);assert.match(report,/Posible estado a comprobar: acuerdo/);assert.match(report,/no mide confirmaciones independientes/);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
