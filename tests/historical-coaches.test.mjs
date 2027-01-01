import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {coachPortrait,coachPortraitReferences} from '../public/historical-coach-portraits.mjs';
import {nationalityInfo,sameCountry} from '../public/nationality.mjs';
import {coachBalance,coachDirectory,coachProfile,coachObservations,resolveCoach,coachNameMatches} from '../public/historical-coaches.mjs';
const c1={id:1,sourceIds:[1,11],name:'Daniel Óscar Garnero',aliases:['D. Garnero']};
const c2={id:2,sourceIds:[2],name:'Otro DT',aliases:[]};
const fixture=(id,year,home,away,goals,status='FT',assignments=[],competition=265,round='Regular Season - 1')=>({id,season:year,home,away,goals,status:{short:status},played:true,competition,round,assignments});
const a=(team,coach,formation='4-4-2',sourceId=coach)=>({team,coach,formation,sourceId});
const data={coaches:[c1,c2],years:[2025,2024],matches:[
 fixture(1,2025,2994,20,{home:2,away:1},'FT',[a(2994,1,'4-3-3',11),a(20,2)]),
 fixture(2,2024,20,2994,{home:1,away:1},'PEN',[a(2994,1),a(20,2,null)],267),
 fixture(3,2024,2994,20,{home:0,away:2},'FT',[a(2994,2),a(20,1)]),
 fixture(4,2024,20,2994,{home:2,away:1},'FT',[a(2994,1),a(20,1)]),
 fixture(5,2024,20,2994,{home:null,away:null},'NS',[a(2994,1)]),
 fixture(6,2024,20,2994,{home:1,away:0},'FT',[]),
 fixture(7,2025,2994,20,{home:1,away:0},'FT',[a(2994,1)],265,'Final')
]};
test('coach associations count final team fixtures, reject both-side conflicts, preserve source aliases',()=>{
 const v=coachObservations(data,{club:'2994'});assert.equal(v.teamMatches,6);assert.equal(v.assigned,4);
 assert.equal(resolveCoach(data,11),c1);
 const r=coachProfile(data,11,{club:'2994'});
 assert.equal(r.balance.played,3);assert.equal(r.balance.wins,2);assert.equal(r.balance.draws,1);assert.equal(r.balance.losses,0);
 assert.equal(r.balance.gf,4);assert.equal(r.balance.ga,2);assert.equal(r.balance.pointsRate,7/9*100);
 assert.equal(r.formations.length,2);assert.equal(r.seasons.length,2);
 assert.equal(coachProfile(data,1,{club:'2994',year:'2025',competition:'league'}).balance.played,1);
 assert.equal(coachProfile(data,1,{club:'2994',year:'2024',competition:'267'}).balance.draws,1);
 assert.equal(coachProfile(data,1,{club:'20'}).balance.wins,1);
 assert.equal(coachBalance([]).winRate,null);
});
test('directory counts clubs, accent-insensitive names, and orders observed performance',()=>{
 assert.equal(coachNameMatches(c1,'oscar garnero'),true);
 assert.equal(coachNameMatches(c1,'otro'),false);
 assert.equal(coachDirectory(data,{club:'2994'},'garnero').list.length,1);
 assert.equal(coachDirectory(data,{club:'2994'},'','winRate').list[0].coach.id,1);
});
test('production coach index reconciles full archive and every distinct published portrait',()=>{
 const d=JSON.parse(readFileSync(new URL('../public/historical-coaches/index.json',import.meta.url)));
 const whole=coachObservations(d),uc=coachDirectory(d,{club:'2994'});
 assert.equal(whole.teamMatches,d.coverage.teamMatches);assert.equal(whole.assigned,d.coverage.assignedTeamMatches);
 assert.equal(uc.assigned,d.coverage.ucAssigned);assert.equal(uc.list.length,d.coverage.canonicalUC);
 assert.equal(d.coaches.length,d.coverage.canonicalCoaches);assert.equal(d.coverage.canonicalCoaches,168);
 assert.equal(uc.assigned,369);assert.equal(uc.list.length,9);
 const garnero=resolveCoach(d,25821);assert.equal(garnero.id,647);assert.equal(coachProfile(d,25821,{club:'2994'}).balance.played,86);
 assert.equal(resolveCoach(d,23569).id,1167);
 assert.notEqual(resolveCoach(d,477).id,resolveCoach(d,2471).id);
 assert.notEqual(resolveCoach(d,486).id,resolveCoach(d,21098).id);
 const photos=d.coaches.filter(c=>c.photo);assert.equal(photos.length,d.coverage.distinctPhotos);
 assert.equal(photos.length,28);assert.equal(new Set(photos.map(c=>c.photo)).size,28);
 assert.ok(photos.every(c=>existsSync(new URL('../public/'+c.photo,import.meta.url))));
 assert.equal(resolveCoach(d,12506).photo,null);
});

test('curated local references complete UC portrait coverage, without overwriting API images or identities',()=>{
 const d=JSON.parse(readFileSync(new URL('../public/historical-coaches/index.json',import.meta.url)));
 const uc=coachDirectory(d,{club:'2994'}).list.map(r=>r.coach);
 assert.equal(Object.keys(coachPortraitReferences).length,6);
 assert.equal(uc.filter(c=>coachPortrait(c)).length,9);
 assert.equal(d.coaches.filter(c=>coachPortrait(c)).length,34);
 for(const c of uc){
   const photo=coachPortrait(c);
   assert.ok(existsSync(new URL('../public/'+photo.src,import.meta.url)));
   if(c.photo){assert.equal(photo.src,c.photo);assert.equal(photo.provider,'API-Football');continue}
   assert.match(photo.src,/^historical-coaches\/reference\/\d+\.png$/);
   assert.ok(photo.author&&photo.title&&photo.changes);
   assert.match(photo.source,/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
   assert.match(photo.licenseUrl,/^https:\/\/creativecommons\.org\/licenses\/by(?:-sa)?\/(?:3|4)\.0\/$/);
   const png=readFileSync(new URL('../public/'+photo.src,import.meta.url));
   assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
   assert.ok(png.readUInt32BE(16)>=235&&png.readUInt32BE(20)>=250);
 }
 assert.equal(coachPortrait(resolveCoach(d,25821)).src,'historical-coaches/reference/647.png');
 assert.equal(coachPortrait(resolveCoach(d,12506)),null);
 assert.equal(coachPortrait({id:834,photo:'existing.png'}).src,'existing.png');
});

test('coach profile displays a local flag and keeps image attribution folded without technical identifiers',async()=>{
 const {renderHistoricalCoachProfile}=await import('../public/historical-coaches-ui.mjs');
 class E{
   constructor(tag){this.tag=tag;this.children=[];this.style={};this._text=''}
   set textContent(v){this._text=String(v);this.children=[]}
   get textContent(){return this._text+this.children.map(c=>c.textContent).join('')}
   append(...children){this.children.push(...children)}
   replaceChildren(...children){this._text='';this.children=children}
   setAttribute(){} addEventListener(){}
 }
 const old=globalThis.document;globalThis.document={createElement:t=>new E(t)};
 const walk=(n,p)=>[...(p(n)?[n]:[]),...n.children.flatMap(c=>walk(c,p))];
 try{
   const d=JSON.parse(readFileSync(new URL('../public/historical-coaches/index.json',import.meta.url)));
   const root=new E('div');
   renderHistoricalCoachProfile(root,{data:d,id:25821,club:'2994',year:'2026',table:()=>new E('table'),teamName:String,teamBadge:String,competitionName:String,matchDetailButton:()=>new E('button')});
   const img=walk(root,n=>n.tag==='img')[0];
   assert.equal(img.src,'historical-coaches/reference/647.png');
   assert.match(root.textContent,/Télam/);
   assert.equal(walk(root,n=>n.className==='dc-country-flag')[0].src,'flags/ar.png');
   assert.match(root.children[0].textContent,/Argentina/);
   assert.doesNotMatch(root.textContent,/API-Football|ID fuente|Identidad unificada|proveedor/i);
   const credit=walk(root,n=>n.className==='api-reference-group dc-coach-credits')[0];
   assert.equal(credit.tag,'details');assert.ok(!credit.open);
   assert.doesNotMatch(root.children[0].textContent,/Télam|Créditos|API-Football/);
   const links=walk(root,n=>n.tag==='a');
   assert.ok(links.some(n=>n.href===coachPortraitReferences[647].source));
   assert.ok(links.some(n=>n.href===coachPortraitReferences[647].licenseUrl));
   img.onerror();assert.equal(img.src,'players/default.svg');
   renderHistoricalCoachProfile(root,{data:d,id:1523,year:'2018',table:()=>new E('table'),teamName:String,teamBadge:String,competitionName:String,matchDetailButton:()=>new E('button')});
   assert.match(root.children[0].textContent,/España.*Nacimiento: 24-09-1979.*San Sebastián/);
   assert.doesNotMatch(root.children[0].textContent,/Spain|API-Football|ID 1523/);
   assert.equal(walk(root,n=>n.className==='dc-country-flag')[0].src,'flags/es.png');
   assert.equal(walk(root,n=>n.className==='api-reference-group dc-coach-credits').length,0);
   const unknown={...d.coaches[0],id:999999,nationality:null,birth:{country:'Spain',place:'Madrid'},career:[]};
   renderHistoricalCoachProfile(root,{data:{...d,coaches:[unknown]},id:unknown.id,table:()=>new E('table'),teamName:String,teamBadge:String,competitionName:String,matchDetailButton:()=>new E('button')});
   assert.match(root.children[0].textContent,/Nacimiento: Madrid · España/);
   assert.equal(walk(root,n=>n.className==='dc-country-flag').length,0);
 }finally{globalThis.document=old}
});


test('nationality display translates all 13 recorded nationalities with real local PNG flags, unknown stays unknown',()=>{
 const d=JSON.parse(readFileSync(new URL('../public/historical-coaches/index.json',import.meta.url)));
 const known=[...new Set(d.coaches.map(c=>c.nationality).filter(Boolean))];
 assert.equal(known.length,13);
 for(const value of known){
   const info=nationalityInfo(value);assert.ok(info.code&&info.flag&&info.label);
   const png=readFileSync(new URL('../public/'+info.flag,import.meta.url));
   assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
   assert.ok(png.readUInt32BE(16)>=80);
 }
 assert.equal(nationalityInfo('Spain').label,'España');
 assert.equal(nationalityInfo('Brazil').label,'Brasil');
 assert.equal(nationalityInfo('Peru').label,'Perú');
 assert.equal(nationalityInfo('Palestine').label,'Palestina');
 assert.equal(nationalityInfo('BR').flag,'flags/br.png');
 assert.ok(sameCountry('Spain','España'));
 assert.ok(!sameCountry('Spain','Chile'));
 assert.deepEqual(nationalityInfo('Unknown'),{code:null,label:'Unknown',flag:null});
 assert.equal(nationalityInfo(null),null);
});
