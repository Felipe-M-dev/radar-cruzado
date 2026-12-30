import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ISSUE_TITLE,ISSUE_MARKER,planAlerts,renderComment,deliveredKeys,deliver} from '../scripts/editorial-alerts.mjs';
const now=Date.parse('2026-12-30T16:00:00Z'),updated='2026-12-29T10:00:00Z';
const player={id:'sample',name:'Jugador de prueba',status:'negociacion',updated_at:updated};
const story=(id,over={})=>({id,origin:'feed',title:'UC alcanza acuerdo con Jugador de prueba',source:'Medio de prueba',url:'https://example.test/'+id,published_at:'2026-12-30T15:30:00Z',player_ids:['sample'],assessment:{scope:'player_market',priority:'possible_change',claim:'acuerdo',source_type:'press',possible_names:[],metadata_fields:[]},...over});
const state=(news=[story('a')])=>({editorial_at:updated,ingestion:{last_checked_at:'2026-12-30T15:55:00Z',status:'ok'},players:[{...player}],news,news_reviews:[]});
const pr=(number,over={})=>({number,state:'open',base:{ref:'main'},head:{ref:'editorial/sample'},...over});
const issue={state:'open',title:ISSUE_TITLE,body:ISSUE_MARKER};
const botComment=body=>({user:{login:'github-actions[bot]',type:'Bot'},body});

test('one per player revision and suggested state across stories, sources, unrelated cutoffs and reruns',()=>{
 const initial=planAlerts(state(),[],new Set(),now);
 assert.equal(initial.length,1);
 const comments=[botComment(renderComment(initial))],seen=deliveredKeys(comments);
 const next=state([story('b',{title:'CLMerlo: la UC cierra trato por Jugador de prueba',url:'https://x.com/CLMerlo/status/123'})]);next.editorial_at='2026-12-30T12:00:00Z';
 assert.equal(planAlerts(next,[],seen,now).length,0);
 next.players[0].updated_at='2026-12-30T13:00:00Z';
 assert.equal(planAlerts(next,[],seen,now).length,1);
 assert.equal(deliveredKeys([{user:{login:'someone',type:'User'},body:comments[0].body}]).size,0);
});

test('conflict and new proposal are distinct, closed/non-editorial PRs are ignored, stale ingestion still reports open PRs',()=>{
 const s=state([story('a'),story('b',{title:'No hay acuerdo',assessment:{...story('b').assessment,claim:'acuerdo_negado',priority:'possible_conflict'}})]);
 const previous=deliveredKeys([botComment(renderComment(planAlerts(state(),[],new Set(),now)))]);
 const p=[pr(4),pr(5,{state:'closed'}),pr(6,{head:{ref:'feature/test'}}),pr(7,{base:{ref:'dev'}})];
 const alerts=planAlerts(s,p,previous,now);
 assert.equal(alerts.length,2);assert.match(renderComment(alerts),/Versiones cruzadas/);assert.match(renderComment(alerts),/PR #4/);
 const seen=deliveredKeys([botComment(renderComment(alerts))]);
 assert.equal(planAlerts(s,p,seen,now).length,0);
 s.ingestion.status='partial';
 assert.equal(planAlerts(s,p,new Set(),now).length,1);
 s.ingestion={status:'ok',last_checked_at:'2026-12-30T12:00:00Z'};
 assert.equal(planAlerts(s,p,new Set(),now).length,1);
 assert.equal(planAlerts(null,p,new Set(),now).length,1);
});

test('reviewed, ambiguous, out of scope, old articles and same state do not notify',()=>{
 const s=state([story('a')]);s.news_reviews=[{id:'a'}];
 assert.equal(planAlerts(s,[],new Set(),now).length,0);
 for(const item of [story('old',{published_at:'2026-12-28T14:00:00Z'}),story('amb',{player_ids:['sample','other']}),story('staff',{assessment:{...story('a').assessment,scope:'staff'}}),story('same',{assessment:{...story('a').assessment,claim:'negociacion'}}),story('future',{published_at:'2026-12-31T15:00:00Z'})]){
  assert.equal(planAlerts(state([item]),[],new Set(),now).length,0);
 }
});

test('official and priority sources are distinctive, unsupported new names remain manual, no ping injection',()=>{
 const makeNew=over=>story('new',{player_ids:[],title:'CLMerlo informa de Nuevo Nombre',assessment:{...story('a').assessment,possible_names:['Nuevo Nombre'],priority:'new_name_review'},...over});
 assert.equal(planAlerts(state([makeNew({title:'Nuevo Nombre'})]),[],new Set(),now).length,0);
 assert.equal(planAlerts(state([makeNew({})]),[],new Set(),now).length,1);
 const official=story('off',{url:'https://cruzados.cl/news/detail/refuerzo/',assessment:{...story('a').assessment,source_type:'club_direct',priority:'official_review',claim:'oficial'}});
 const alerts=planAlerts(state([official]),[],new Set(),now);
 assert.match(renderComment(alerts),/Refuerzo oficial/);
 const s=state([story('a',{source:'@example [link](https://example.test) <img>'})]);s.players[0].name='Jugador @example';
 const body=renderComment(planAlerts(s,[],new Set(),now));
 assert.ok(!body.includes('@example'));assert.ok(!body.includes('<img>'));
});

test('authorized issue only, delivery idempotent, errors do not record markers, limits batch size',()=>{
 const comments=[];const input={issue,comments,prs:[pr(9)],state:state(),now,post:body=>comments.push(botComment(body))};
 assert.equal(deliver(input).sent,2);assert.equal(comments.length,1);
 assert.equal(deliver(input).sent,0);assert.equal(comments.length,1);
 assert.throws(()=>deliver({...input,issue:{...issue,body:'incorrect'}}),/autorizada/);
 assert.throws(()=>deliver({...input,comments:[],post:()=>{throw Error('unavailable')}}),/unavailable/);
 const many=Array.from({length:27},(_,i)=>pr(i+1));
 const rest=[];const input2={...input,comments:rest,prs:many,state:null,post:body=>rest.push(botComment(body))};
 assert.deepEqual(deliver(input2),{sent:25,pending:2,openProposals:27});
 assert.deepEqual(deliver(input2),{sent:2,pending:0,openProposals:27});
 assert.equal(deliver(input2).sent,0);
});
