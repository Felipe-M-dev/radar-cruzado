import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {adaptHistoricalDetail} from '../public/historical-archive.mjs';
import {historicalReportedLineups} from '../public/historical-lineup-sources.mjs';
import {rolesFor} from '../public/historical-specific-positions.mjs';
import {tacticalPresentation} from '../public/tactical-lineups.mjs';

const matchup=id=>{
 const year=[2018,2019,2020,2021,2022].find(y=>existsSync(new URL('../public/historical-data/details/'+y+'/'+id+'.json',import.meta.url)));
 const m=adaptHistoricalDetail(JSON.parse(readFileSync(new URL('../public/historical-data/details/'+year+'/'+id+'.json',import.meta.url),'utf8')));
 return {year,m};
};
test('all seventeen newly sourced lineups match the real starter IDs exactly, including absent or different original shapes',()=>{
 let count=0,withoutFormation=0,changedFormation=0;
 for(const [id,teams] of Object.entries(historicalReportedLineups)){
   const {year,m}=matchup(id);
   for(const [team,entry] of Object.entries(teams)){
     const lineup=m.lineups.find(l=>l.team===Number(team)),before=structuredClone(lineup);
     const p=tacticalPresentation(lineup,Number(id),{season:year});
     assert.equal(p.kind,'estimated',id+':'+team);assert.equal(p.sourceLines,true,id+':'+team);
     assert.equal(p.formation,entry.formation);
     assert.deepEqual(p.rows.map(r=>r.map(p=>p.id)),entry.rows);
     assert.equal(new Set(p.rows.flat().map(p=>p.id)).size,11);
     assert.ok(p.sources.every(v=>v.url.startsWith('https://')));
     assert.deepEqual(lineup,before);
     count++;if(!lineup.formation)withoutFormation++;else if(lineup.formation!==p.formation)changedFormation++;
   }
 }
 assert.equal(count,17);assert.equal(withoutFormation,7);assert.ok(changedFormation>0);
});
test('missing or changed player identity cannot inherit the corroborated source formation',()=>{
 const {year,m}=matchup(679644),uc=m.lineups.find(l=>l.team===2994);
 assert.equal(uc.formation,null);
 const altered=structuredClone(uc);altered.players[2].id=999999999;
 assert.notEqual(tacticalPresentation(altered,m.id,{season:year}).sourceLines,true);
 assert.notEqual(tacticalPresentation(uc,99999,{season:year}).sourceLines,true);
});
test('historical general roles can be grouped without inventing a formation; unknown identity is rejected',()=>{
 const players=Array.from({length:11},(_,i)=>({id:i+1,name:'Jugador '+i,started:true,position:null}));
 const lineup={team:10,formation:null,players};
 const reference={profiles:Object.fromEntries(players.map((p,i)=>[p.id,i===0?'G':i<5?'D':i<9?'M':'F']))};
 const p=tacticalPresentation(lineup,1,{season:2021,reference});
 assert.equal(p.kind,'grouped');assert.equal(p.referenceGroups,true);assert.deepEqual(p.rows.map(r=>r.length),[1,4,4,2]);
 assert.equal(p.formation,undefined);
 const missing=structuredClone(lineup);missing.players.at(-1).id=0;
 assert.equal(tacticalPresentation(missing,1,{season:2021,reference}).kind,'unavailable');
});
test('specific roles are scoped to exact seasons and teams, not globally applied to all clubs',()=>{
 assert.ok(rolesFor(2022,2994,6529).includes('CF'));assert.ok(rolesFor(2022,2994,11371).includes('DM'));
 assert.deepEqual(rolesFor(2022,2315,6529),[]);assert.deepEqual(rolesFor(2018,2994,6529),[]);
});
test('nearby zone priors are sourced only from same club and player in 2023+ within two seasons',()=>{
 const read=y=>JSON.parse(readFileSync(new URL('../public/historical-positions/'+y+'.json',import.meta.url),'utf8'));
 const seasons=new Map([2021,2022,2023,2024].map(y=>[y,read(y)]));
 let n=0;
 for(const y of [2021,2022])for(const [team,players] of Object.entries(seasons.get(y).seasonTeams[y]))for(const [id,r] of Object.entries(players)){
   if(!r.nearbyZones)continue;
   n++;assert.deepEqual(r.zones,{});
   const expected={};for(const other of [2023,2024].filter(o=>o-y<=2))for(const [z,count] of Object.entries(seasons.get(other).seasonTeams[other]?.[team]?.[id]?.zones??{}))expected[z]=(expected[z]??0)+count;
   assert.deepEqual(r.nearbyZones,expected);assert.ok(Object.values(expected).reduce((a,b)=>a+b,0)>=5);
 }
 assert.ok(n>0);
});

test('renderer recovers the documented shape even when the provider has no formation',async()=>{
 const {createMatchDetailRenderer}=await import('../public/api-match-details-ui.mjs');
 class Element{
   constructor(tag){this.tag=tag;this.children=[];this.attrs={};this._text='';this.style={};}
   set textContent(v){this._text=String(v);this.children=[]}
   get textContent(){return this._text+this.children.map(c=>c.textContent).join('')}
   append(...c){this.children.push(...c)}replaceChildren(...c){this._text='';this.children=c}
   setAttribute(k,v){this.attrs[k]=v}addEventListener(){}
 }
 const old=globalThis.document;globalThis.document={createElement:t=>new Element(t)};
 try{
   const {m,year}=matchup(679644);
   const root=new Element('main'),render=createMatchDetailRenderer({table:()=>new Element('table'),teamName:String,scoreCard:()=>new Element('div'),phase:String,competitionName:String});
   render({...m,positionContext:{season:year}},root);
   assert.match(root.textContent,/4-3-3 · líneas contrastadas/);
   assert.match(root.textContent,/bandas orientativas/);
   assert.match(root.textContent,/Fuentes de la formación/);
   assert.match(root.textContent,/AS · formaciones del partido/);
 }finally{globalThis.document=old}
});
