import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {rivalInventory,rivalTeams,rivalGallery} from '../scripts/historical-rival-gallery.mjs';
import {approvalPlan,inventory,resumablePlan,publishBatches} from '../scripts/historical-portraits.mjs';
import {historicalPhotoAliases,mergedPlayerPhotos} from '../public/players-data.mjs';
import {historicalRosterFor} from '../public/historical-roster.mjs';
import {matchPortraitFor} from '../public/match-lineup-reference.mjs';
import {apiMatchDetails as archive} from '../public/api-match-details-data.mjs';

const none=()=>null,absent=()=>false;
test('395 unique rival IDs, 17 clubs and every documented lineup occurrence preserved',()=>{
 const rows=rivalInventory(none,absent),clubs=rivalTeams(rows);
 assert.equal(rows.length,395);assert.equal(new Set(rows.map(p=>p.id)).size,395);
 assert.equal(clubs.length,17);assert.equal(clubs.reduce((n,t)=>n+t.total,0),401);
 assert.equal(rows.filter(p=>p.teams.length>1).length,6);
 assert.equal(rows.flatMap(p=>p.teams).reduce((n,t)=>n+t.starts,0),34*11);
 assert.equal(rows.flatMap(p=>p.teams).reduce((n,t)=>n+t.called,0),archive.matches.flatMap(m=>m.lineups.filter(l=>l.team!==archive.team)).reduce((n,l)=>n+l.players.length,0));
 assert.deepEqual(rows.filter(r=>inventory(none,absent).some(p=>p.id===r.id)).map(r=>r.id),[9362]);
 assert.ok(rows.every(r=>r.image==='https://media.api-sports.io/football/players/'+r.id+'.png'));
 assert.ok(rows.every(r=>r.teams.every(t=>t.id!==archive.team)));
});
test('existing historical or active portrait is reused and approval cannot overwrite it',()=>{
 const existing={photo:'players/historical-2024/9362.webp'};
 const rows=rivalInventory(id=>id===9362?{photo:existing}:null,()=>true);
 assert.equal(rows.filter(p=>p.covered).length,1);
 assert.equal(rivalTeams(rows).find(t=>t.id===2332).covered,1);
 assert.throws(()=>approvalPlan([9362],rows,{}));
 const id=rows.find(r=>!r.covered).id;
 const [plan]=approvalPlan([id],rows,{});
 assert.equal(plan.record.photo,'players/historical-2024/'+id+'.webp');
 assert.equal(matchPortraitFor(id,{}, {[id]:plan.record}).photo,plan.record);
 assert.throws(()=>approvalPlan([id],rows,{[id]:plan.record}));
 assert.throws(()=>approvalPlan([id,id],rows,{}));
 assert.throws(()=>approvalPlan([6529],rows,{})); // UC only, not a rival
});
test('local team gallery requests images only for the chosen club and preserves one selection across clubs',async()=>{
 const rows=rivalInventory(none,absent),html=rivalGallery(rows);
 const data=html.match(/<script id="inventory" type="application\/json">([\s\S]*?)<\/script>/)[1];
 const source=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 const elements=new Map(),requested=[];let exported;
 class E{
  constructor(tag){this.tag=tag;this.children=[];this.listeners={};this.value='';this.disabled=false;this.checked=false;}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children;}
  addEventListener(event,cb){this.listeners[event]=cb}
  click(){this.onclick?.()}
  set src(value){this._src=value;requested.push(value)}
  get src(){return this._src}
 }
 for(const id of ['inventory','team','starters','save','clear','gallery','status'])elements.set(id,new E(id));
 elements.get('inventory').textContent=data;
 const doc={getElementById:id=>elements.get(id),createElement:tag=>new E(tag),createTextNode:str=>str};
 runInNewContext(source,{document:doc,Blob,URL:{createObjectURL:blob=>{exported=blob;return 'blob:test'},revokeObjectURL(){}},setTimeout(){}});
 const team=elements.get('team'),grid=elements.get('gallery'),save=elements.get('save'),starters=elements.get('starters');
 assert.equal(team.value,'2323');assert.equal(requested.length,21);assert.ok(requested.every(src=>rows.some(r=>r.image===src&&r.teams.some(t=>t.id===2323))));
 assert.equal(save.disabled,true);
 const shared=rows.find(p=>p.teams.length>1);
 team.value=String(shared.teams[0].id);team.listeners.change();
 const card=()=>grid.children.find(c=>c.children[0]?.src===shared.image);
 const check=()=>card().children[4].children[0];
 assert.equal(check().disabled,true);
 card().children[0].listeners.load();assert.equal(check().disabled,false);
 check().checked=true;check().listeners.change();
 team.value=String(shared.teams[1].id);team.listeners.change();
 assert.equal(check().checked,true);card().children[0].listeners.load();
 assert.equal(save.disabled,false);save.click();
 assert.deepEqual(JSON.parse(await exported.text()),[shared.id]);
 card().children[0].listeners.error();assert.equal(save.disabled,true);
 starters.checked=true;starters.listeners.change();
 assert.ok(grid.children.every(c=>c.tag!=='article'||rows.some(r=>r.image===c.children[0].src&&r.teams.some(t=>t.id===Number(team.value)&&t.starts>0))));
 const escaped=rivalGallery([{...rows[0],name:'</script><script>alert(1)</script>'}]);
 assert.ok(!escaped.includes('</script><script>alert(1)'));
});


test('historical exact IDs feed UC 2026 photos without copies or overriding an existing image',()=>{
 const links={6397:'diaz-ji',11757:'asta-buruaga',11848:'cerezo',195804:'canales',362877:'gonzalez-b'};
 const records=Object.fromEntries(Object.keys(links).map(id=>[id,{photo:'players/historical-2024/'+id+'.webp'}]));
 const aliases=historicalPhotoAliases(records);
 for(const [id,local] of Object.entries(links)){
  assert.equal(aliases[local],records[id]);
  assert.ok(historicalRosterFor(2026).players.some(p=>p.id===local));
 }
 const existing={photo:'players/diaz-ji.webp'};
 assert.equal(mergedPlayerPhotos(records,{ 'diaz-ji':existing },{})['diaz-ji'],existing);
 assert.equal(mergedPlayerPhotos(records,{},{}).canales,records[195804]);
 assert.equal(historicalPhotoAliases({414502:{photo:'players/historical-2024/414502.webp'}})['perez-i'],undefined);
 assert.deepEqual(historicalPhotoAliases({6397:{photo:'https://example.org/photo.png'}}),{});
 const both={1:{photo:'players/historical-2024/1.webp'},2:{photo:'players/historical-2024/2.webp'}};
 assert.deepEqual(historicalPhotoAliases(both,[{id:1,link:{status:'linked',localId:'x'}},{id:2,link:{status:'linked',localId:'x'}}]),{});
});
test('resumable import validates the full manifest and preserves each committed batch',async()=>{
 const rows=rivalInventory(none,absent),ids=rows.slice(0,5).map(p=>p.id),loaded=rows.map(p=>({...p,covered:p.id===ids[0]}));
 const {plan,skipped}=resumablePlan(ids,loaded,{});
 assert.deepEqual(skipped,[ids[0]]);assert.equal(plan.length,4);
 assert.throws(()=>resumablePlan([...ids,999999999],loaded,{}));
 assert.throws(()=>resumablePlan([...ids,ids[0]],loaded,{}));
 assert.throws(()=>resumablePlan(ids,loaded,{[ids[1]]:{}}));
 let persisted={},calls=0;const progress=[];
 const writer=async(batch,current)=>{
  calls++;
  if(calls===2)throw Error('simulated download failure');
  persisted={...current,...Object.fromEntries(batch.map(p=>[p.id,p.record]))};
  return persisted;
 };
 await assert.rejects(()=>publishBatches(plan,2,{},writer,n=>progress.push(n)),/simulated/);
 assert.equal(Object.keys(persisted).length,2);assert.deepEqual(progress,[2]);
 const after=loaded.map(p=>({...p,covered:p.covered||Object.hasOwn(persisted,p.id)}));
 const next=resumablePlan(ids,after,persisted);
 assert.equal(next.skipped.length,3);assert.equal(next.plan.length,2);
 const result=await publishBatches(next.plan,2,persisted,writer);
 assert.equal(Object.keys(result).length,4);
 assert.equal(resumablePlan(ids,rows.map(p=>({...p,covered:true})),result).plan.length,0);
});
