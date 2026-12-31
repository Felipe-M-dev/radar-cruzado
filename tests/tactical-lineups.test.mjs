import test from 'node:test';
import assert from 'node:assert/strict';
import {tacticalPresentation,gridConflict} from '../public/tactical-lineups.mjs';
import {tacticalRows} from '../public/api-match-details.mjs';

// Exact reproductions of the incoming player IDs, grades and grid cells from
// fixture 81540, without bundling the historical archive.
const uc=[
 [11346,'Dituro','G','1:1'],[11732,'Voboril','D','2:4'],[11353,'Lanaro','D','2:3'],[11356,'Rebolledo','D','2:2'],[11359,'Aued','M','2:1'],[11360,'Buonanotte','M','3:2'],[11364,'Fuenzalida','M','3:1'],[11365,'Kuscevic','D','4:3'],[11371,'Saavedra','M','4:2'],[11376,'Sáez','F','4:1'],[11435,'Vilches','F','5:1']
];
const oh=[
 [11467,'Pinto','G','1:1'],[11470,'Acevedo','D','2:4'],[11472,'Cereceda','D','2:3'],[11471,'Alarcón','D','2:2'],[11480,'Fernández','M','2:1'],[9434,'Márquez','M','3:1'],[9252,'Gutiérrez','M','4:4'],[11481,'Fuentes','D','4:3'],[11832,'Oroz','M','4:2'],[6130,'Mazzola','F','4:1'],[11493,'Salas','F','5:1']
];
const lineup=(team,formation,rows)=>({team,formation,players:rows.map(([id,name,position,grid])=>({id,name,position,grid,started:true}))});
const u=lineup(2994,'4-2-3-1',uc),o=lineup(2320,'4-1-4-1',oh);
const ids=rows=>rows.map(r=>r.map(p=>p.id));
test('fixture 81540 repairs both lineups from reported match positions without mutating input',()=>{
 const before=structuredClone([u,o]);
 assert.equal(gridConflict(tacticalRows(u)),true);
 assert.equal(gridConflict(tacticalRows(o)),true);
 const home=tacticalPresentation(u,81540),away=tacticalPresentation(o,81540);
 assert.equal(home.kind,'reviewed');assert.equal(away.kind,'reviewed');
 assert.deepEqual(ids(home.rows),[[11346],[11732,11365,11353,11356],[11359,11371],[11435,11360,11364],[11376]]);
 assert.deepEqual(ids(away.rows),[[11467],[11472,11481,11470,9434],[11471],[11493,11480,11832,9252],[6130]]);
 assert.ok(home.sources.length===2&&away.sources.length===1);
 assert.deepEqual([u,o],before);
});
test('a different match or changed starter set must not inherit verified tactical slots',()=>{
 assert.equal(tacticalPresentation(u,999).kind,'grouped');
 const changed=structuredClone(u);changed.players[4].id=12345;
 assert.equal(tacticalPresentation(changed,81540).kind,'grouped');
 const grouped=tacticalPresentation(u,999);
 assert.equal(grouped.sources.length,0);
 assert.deepEqual(grouped.rows.map(row=>new Set(row.map(p=>p.position)).size),[1,1,1,1]);
 assert.equal(grouped.rows.flat().length,11);
 assert.ok(grouped.rows[1].some(p=>p.id===11365));
 assert.ok(grouped.rows[2].some(p=>p.id===11359));
});
test('ordinary grid and missing keeper role preserved; unresolved IDs or duplicate cells never assigned',()=>{
 const corrected=structuredClone(u);
 const rows=tacticalPresentation(u,81540).rows;
 rows.forEach((row,r)=>row.forEach((p,c)=>{corrected.players.find(x=>x.id===p.id).grid=(r+1)+':'+(c+1)}));
 corrected.players[0].position=null;
 assert.equal(tacticalPresentation(corrected,999).kind,'provider');
 corrected.players[0].id='unknown-0';
 assert.equal(tacticalPresentation(corrected,999).kind,'unavailable');
 const duplicate=structuredClone(u);duplicate.players[2].grid=duplicate.players[1].grid;
 assert.equal(tacticalPresentation(duplicate,999).kind,'unavailable');
});
test('shared match renderer uses corrected rows, keeps source links inside headers and labels fallback',async()=>{
 const {createMatchDetailRenderer}=await import('../public/api-match-details-ui.mjs');
 class E{
   constructor(tag){this.tag=tag;this.children=[];this.attrs={};this._text='';this.value=''}
   set textContent(v){this._text=String(v);this.children=[]}
   get textContent(){return this._text+this.children.map(x=>x.textContent).join('')}
   append(...x){this.children.push(...x)}replaceChildren(...x){this._text='';this.children=x}
   setAttribute(k,v){this.attrs[k]=v}addEventListener(){}
 }
 const walk=(n,cl)=>[...(n.className===cl?[n]:[]),...n.children.flatMap(c=>walk(c,cl))];
 const old=globalThis.document;globalThis.document={createElement:tag=>new E(tag)};
 try{
   const root=new E('main'),render=createMatchDetailRenderer({table:()=>new E('table'),teamName:String,scoreCard:()=>new E('div'),phase:String,competitionName:String});
   const m={id:81540,fixture:{home:2994,away:2320,date:'2018-11-25T20:30:00Z',competition:265,round:'29'},lineups:[u,o],events:[],teamStats:{},individualStats:{}};
   render(m,root);
   assert.equal(walk(root,'api-pitch').length,2);
   const pitches=walk(root,'api-pitch');
   const rows=p=>walk(p,'api-pitch-row').map(row=>walk(row,'api-pitch-name').map(n=>n.textContent));
   assert.deepEqual(rows(pitches[0]),[['Sáez'],['Vilches','Buonanotte','Fuenzalida'],['Aued','Saavedra'],['Voboril','Kuscevic','Lanaro','Rebolledo'],['Dituro']]);
   assert.deepEqual(rows(pitches[1]),[['Mazzola'],['Salas','Fernández','Oroz','Gutiérrez'],['Alarcón'],['Cereceda','Fuentes','Acevedo','Márquez'],['Pinto']]);
   assert.ok(walk(root,'api-pitch-header').every(h=>h.textContent.includes('Formación contrastada')));
   assert.ok(walk(root,'api-pitch-panel').every(p=>p.children.length===2)); // two paired-grid tracks
   render({...m,id:999},root);
   assert.ok(walk(root,'api-pitch-header').every(h=>h.textContent.includes('agrupación por posición general')));
 }finally{globalThis.document=old}
});
