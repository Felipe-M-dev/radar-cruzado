import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {inventory,apiCandidates,commonsCandidates,gallery,approvalPlan,approvedImageUrl} from '../scripts/player-portraits.mjs';
import {playerPhotos,photoLicenseUrl,photoCreditLabel} from '../public/players-data.mjs';
const players=JSON.parse(readFileSync(new URL('./fixtures/editorial_baseline.json',import.meta.url),'utf8')).players;
test('local inventory preserves existing photos and distinguishes unreviewed external identities',()=>{
 const rows=inventory(players,{zampedri:playerPhotos.zampedri});
 assert.ok(rows.find(r=>r.id==='zampedri').covered);
 const bernedo=rows.find(r=>r.id==='bernedo');
 assert.equal(bernedo.covered,false);
 assert.deepEqual(bernedo.candidates.map(c=>c.id),[201905,309608]);
 assert.ok(bernedo.candidates.every(c=>c.license==='Permiso no acreditado'));
 assert.equal(rows.find(r=>r.id==='perez-i').candidates[0].identity,'Identidad por revisar');
});
test('provider search filters unrelated names and conflicting birthdates, never grants rights',()=>{
 const row={name:'Vicente Reyes',birthDate:'2003-11-19'};
 const record=(id,first,last,date)=>({player:{id,firstname:first,lastname:last,birth:{date}}});
 const data={errors:[],response:[record(1,'Vicente','Reyes','2003-11-19'),record(2,'Vicente','Reyes','1990-10-10'),record(3,'Juan','Reyes','2003-11-19'),record(4,'Vicente','Reyes',null)]};
 const result=apiCandidates(data,row);
 assert.deepEqual(result.map(c=>c.id),[1,4]);
 assert.ok(result.every(c=>c.identity.includes('revisar')&&c.license==='Permiso no acreditado'));
 assert.throws(()=>apiCandidates({errors:{plan:'limit'},response:[]},row));
});
test('Commons candidates require actual image and valid provider URLs; license is only a reported label',()=>{
 const sample={query:{pages:{1:{pageid:1,title:'File:Photo.jpg',imageinfo:[{mime:'image/jpeg',thumburl:'https://upload.wikimedia.org/a.jpg',descriptionurl:'https://commons.wikimedia.org/wiki/File:Photo.jpg',extmetadata:{Artist:{value:'<b>Author</b>'},LicenseShortName:{value:'CC BY-SA 4.0'}}}]},2:{pageid:2,imageinfo:[{mime:'image/jpeg',url:'https://unrelated.example/p.jpg',descriptionurl:'https://commons.wikimedia.org/wiki/File:Other.jpg'}]}}}};
 const result=commonsCandidates(sample);
 assert.equal(result.length,1);assert.equal(result[0].author,'Author');assert.equal(result[0].license,'CC BY-SA 4.0');
 assert.match(result[0].identity,/revisar/);
 assert.deepEqual(commonsCandidates({batchcomplete:''}),[]);
 assert.throws(()=>commonsCandidates({error:{code:'cirrussearch-too-busy-error',info:'Search is currently too busy'}}),/cirrussearch-too-busy-error/);
});
test('approval requires matching identity, rights, attribution; never overwrites and omits private evidence',()=>{
 const rows=[{id:'reyes',name:'Vicente Reyes'}];
 const item={id:'reyes',name:'Vicente Reyes',image:'photo.png',source:'https://example.org/photo',author:'Public credit',license:'CC BY 4.0',rightsEvidence:'private permission',identityConfirmed:true,reuseConfirmed:true,year:2024};
 const result=approvalPlan([item],rows,{});
 assert.equal(result[0].record.photo,'players/reyes.webp');
 assert.match(result[0].record.photoChanges,/2024/);
 assert.ok(!JSON.stringify(result).includes('private permission'));
 for(const change of [{id:'../bad'},{name:'Someone else'},{reuseConfirmed:false},{identityConfirmed:false},{source:'javascript:alert(1)'},{license:'unknown'},{rightsEvidence:''}]){
  assert.throws(()=>approvalPlan([{...item,...change}],rows,{}));
 }
 assert.throws(()=>approvalPlan([item,item],rows,{}));
 assert.throws(()=>approvalPlan([item],rows,{reyes:{}}));
 assert.equal(approvedImageUrl('https://media.api-sports.io/football/players/123.png'),'https://media.api-sports.io/football/players/123.png');
 assert.equal(approvedImageUrl('https://upload.wikimedia.org/wikipedia/commons/a/a1/photo.jpg'),'https://upload.wikimedia.org/wikipedia/commons/a/a1/photo.jpg');
 assert.equal(approvedImageUrl('https://example.org/photo.png'),null);
 assert.throws(()=>approvalPlan([{...item,image:'https://example.org/photo.png'}],rows,{}));
 assert.equal(photoLicenseUrl('CC0 1.0'),'https://creativecommons.org/publicdomain/zero/1.0/');
});
test('gallery escapes external metadata and keeps candidate images out of public registry',()=>{
 const html=gallery([{id:'test',name:'<script>bad</script>',status:'vigente',covered:false,candidates:[{id:1,provider:'api',name:'<img>',image:'javascript:alert(1)',source:'https://example.org/source',license:'<bad>'}]}]);
 assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('<script>bad</script>'));assert.match(html,/Descargar borrador de selección/);assert.ok(!html.includes('javascript:alert(1)'));
 assert.ok(!Object.values(playerPhotos).some(p=>p.photo.startsWith('https:')));
});
test('offline scan writes only private review artifacts and never needs API credentials',()=>{
 const out=mkdtempSync(join(tmpdir(),'dc-portrait-test-'));
 try{
  const cli=new URL('../scripts/player-portraits.mjs',import.meta.url);
  const result=spawnSync(process.execPath,[fileURLToPath(cli),'scan','--out',out],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  for(const name of ['index.html','inventory.json','approval-template.json'])assert.ok(existsSync(join(out,name)));
  const manifest=JSON.parse(readFileSync(join(out,'approval-template.json'),'utf8'));
  assert.ok(manifest.every(p=>p.identityConfirmed===false&&p.reuseConfirmed===false));
 }finally{rmSync(out,{recursive:true,force:true})}
});


test('provider references are explicit, never represented as licensed or attributed to the distributor as author',()=>{
 const row={id:'reyes',name:'Vicente Reyes',birthDate:'2003-11-19',candidates:[]};
 const url='https://media.api-sports.io/football/players/207792.png';
 const item={id:row.id,name:row.name,birthDate:row.birthDate,image:url,source:url,providerId:207792,providerReference:true,referenceAccepted:true,identityConfirmed:true,reuseConfirmed:false,author:'',license:'',rightsEvidence:'',year:null};
 const opt={allowProviderReference:true};
 assert.throws(()=>approvalPlan([item],[row],{}));
 const {record}=approvalPlan([item],[row],{},opt)[0];
 assert.equal(record.photoProvider,'API-Football');
 assert.equal(record.photoAuthor,'Autor no identificado');
 assert.equal(photoLicenseUrl(record.photoLicense),null);
 assert.match(record.photoLicense,/no verificados/);
 assert.match(photoCreditLabel(record),/Referencia: API-Football/);
 for(const change of [{reuseConfirmed:true},{referenceAccepted:false},{birthDate:'2003-11-20'},{providerId:1},{source:'https://example.com'},{license:'CC BY 4.0'}]){
  assert.throws(()=>approvalPlan([{...item,...change}],[row],{},opt));
 }
 assert.throws(()=>approvalPlan([item],[{...row,candidates:[{provider:'api',id:1,identity:'Identidad asociada; revisar imagen'}]}],{},opt));
});
