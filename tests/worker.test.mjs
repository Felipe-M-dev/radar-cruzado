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
    prepare(query){return {async first(){return null},bind(...args){return {query,args}}}},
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

test('v2 supports unresolved names without a roster id and retains v1 compatibility',async()=>{
  const {env,calls}=mock();
  const v2={...story,player_ids:[],assessment:{
    version:2,claim:'negociacion',priority:'new_name_review',source_type:'press',
    baseline_status:null,baseline_at:null,editorial_at:'2026-12-26T23:00:00Z',
    scope:'player_market',possible_names:['Persona de Prueba'],match_methods:{}
  }};
  assert.equal((await send(env,[v2])).status,200);
  assert.deepEqual(JSON.parse(calls[0].args[3]).assessment,v2.assessment);
  assert(calls.every(s=>s.query.startsWith('INSERT INTO news ')));
});
test('v2 rejects mismatch between alias evidence and actual player id',async()=>{
  const {env,calls}=mock();
  const v2={...story,assessment:{...story.assessment,version:2,editorial_at:'2026-12-26T23:00:00Z',
    scope:'player_market',possible_names:[],match_methods:{ruiz:'full'}
  }};
  assert.equal((await send(env,[v2])).status,400);
  assert.equal(calls.length,0);
});

test('v3 accepts official metadata association as review only',async()=>{
  const {env,calls}=mock();
  const v3={...story,assessment:{...story.assessment,version:3,priority:'metadata_review',
    editorial_at:'2026-12-26T23:00:00Z',scope:'player_market',possible_names:[],
    match_methods:{reyes:'official_excerpt'},metadata_available:['excerpt','slug'],metadata_fields:['excerpt']}};
  assert.equal((await send(env,[v3])).status,200);
  assert.equal(JSON.parse(calls[0].args[3]).assessment.priority,'metadata_review');
  assert(calls.every(s=>s.query.startsWith('INSERT INTO news ')));
});
test('v3 rejects metadata claimed by a press source or with inconsistent provenance',async()=>{
  const v3={...story,assessment:{...story.assessment,version:3,priority:'metadata_review',
    editorial_at:'2026-12-26T23:00:00Z',scope:'player_market',possible_names:[],
    match_methods:{reyes:'official_excerpt'},metadata_available:['excerpt'],metadata_fields:['excerpt']}};
  for(const invalid of [
    {...v3,assessment:{...v3.assessment,source_type:'press'}},
    {...v3,assessment:{...v3.assessment,metadata_available:[]}},
    {...v3,assessment:{...v3.assessment,match_methods:{reyes:'official_slug'}}}
  ]){
    const {env,calls}=mock();
    assert.equal((await send(env,[invalid])).status,400);
    assert.equal(calls.length,0);
  }
});
test('ingestion metadata stores historical classification counters compatibly',async()=>{
  const {env,calls}=mock();
  const ingestion={last_checked_at:date,status:'ok',count:20,reclassified:5,
    assessment_version:3,enriched:2,backlog_status:'ok'};
  const res=await worker.fetch(new Request('https://example.test/api/ingest',{
    method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},
    body:JSON.stringify({news:[],ingestion})
  }),env);
  assert.equal(res.status,200);
  assert.equal(calls.length,1);
  assert.equal(calls[0].args[0],'ingestion');
  assert.deepEqual(JSON.parse(calls[0].args[1]),ingestion);
});

test('review ledger is editor-only, independently stored and validated',async()=>{
  const review={id:'feed-'+'a'.repeat(32),title:'Review example',source:'Test source',published_at:date,reviewed_at:date,decision:'sin_cambio',url:'https://example.test/article',note:'No player change'};
  const body={editorial_at:date,players:[],events:[],news:[],needs:[],news_reviews:[review]};
  const attempt=(env,auth,value)=>worker.fetch(new Request('https://example.test/api/editorial',{method:'POST',headers:{Authorization:'Bearer '+auth},body:JSON.stringify(value)}),env);
  const {env,calls}=mock();
  assert.equal((await attempt(env,token,body)).status,401);
  assert.equal(calls.length,0);
  for(const invalid of [[{...review,decision:'oficial'}],[review,review],[{...review,url:'https://news.google.com/rss/articles/abc'}],[{...review,url:'https://x.com/CLMerlo'}]]){
    assert.equal((await attempt(env,env.EDITOR_TOKEN,{...body,news_reviews:invalid})).status,400);
  }
  assert.equal(calls.length,0);
  assert.equal((await attempt(env,env.EDITOR_TOKEN,body)).status,200);
  assert.equal(JSON.parse(calls.find(x=>x.args[0]==='news_reviews').args[1])[0].decision,'sin_cambio');
  assert(calls.every(x=>x.query.includes('metadata')));
});
