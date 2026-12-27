import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import worker from '../src/worker.mjs';
if(!globalThis.crypto)globalThis.crypto=webcrypto;

const date='2026-12-27T00:00:00Z';
const token='test-only-token';
const story={
  id:'feed-test',title:'Titular de prueba',source:'Cruzados',url:'https://cruzados.cl/prueba',
  published_at:date,summary:'Caso sintético',player_ids:['reyes'],signal:'',origin:'feed',
  assessment:{version:1,claim:'oficial',priority:'official_review',source_type:'club_direct',
    baseline_status:'acuerdo',baseline_at:'2026-12-26T23:00:00Z'}
};
function mock(){
  const calls=[];
  const env={INGEST_TOKEN:token,EDITOR_TOKEN:'different-editor-token',DB:{
    prepare(query){return {bind(...args){return {query,args}}}},
    async batch(statements){calls.push(...statements);return []}
  }};
  return {env,calls};
}
function send(env,news,authorization=token,path='/api/ingest'){
  return worker.fetch(new Request('https://example.test'+path,{
    method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+authorization},
    body:JSON.stringify({news})
  }),env);
}
test('ingestion stores review assessment in news only; never changes a player or event',async()=>{
  const {env,calls}=mock();
  const res=await send(env,[story]);
  assert.equal(res.status,200);
  assert.deepEqual(await res.json(),{accepted:1});
  assert.equal(calls.length,1);
  assert(calls[0].query.startsWith('INSERT INTO news '));
  assert.deepEqual(JSON.parse(calls[0].args[3]).assessment,story.assessment);
});
test('legacy stories without assessment remain valid',async()=>{
  const {env,calls}=mock();
  const {assessment,...legacy}=story;
  assert.equal((await send(env,[legacy])).status,200);
  assert.equal(calls.length,1);
});
test('invalid or falsely attributed assessment is rejected before database write',async()=>{
  for(const invalid of [
    {...story,assessment:{...story.assessment,priority:'confirmed'}},
    {...story,assessment:{...story.assessment,baseline_at:null}},
    {...story,url:'https://cruzados.cl.example.test/prueba'},
    {...story,player_ids:[]},
    {...story,assessment:{...story.assessment,version:99}}
  ]){
    const {env,calls}=mock();
    assert.equal((await send(env,[invalid])).status,400);
    assert.equal(calls.length,0);
  }
});
test('ingest token does not authorize editorial writes',async()=>{
  const {env,calls}=mock();
  assert.equal((await send(env,[story],token,'/api/editorial')).status,401);
  assert.equal(calls.length,0);
});
