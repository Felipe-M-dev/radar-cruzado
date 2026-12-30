import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {apiProfileData as d} from '../public/api-profile-data.mjs';
import {apiProfileFor,reviewedLocalId} from '../public/api-profiles.mjs';
import {referenceProfileFields,renderApiProfileEvidence} from '../public/api-profile-ui.mjs';
import {sportingData} from '../public/sports-data.mjs';
import {profileFor} from '../public/sports.mjs';
import {historicalRosterFor} from '../public/historical-roster.mjs';
const z={id:'zampedri',name:'Fernando Zampedri',nationality:'CL'};
const b={id:'bernedo',name:'Vicente Bernedo',nationality:'CL'};
const p={id:'palavecino',name:'Matías Palavecino',nationality:'AR'};

test('38 provider profiles are traceable, 25 local identities linked without any external portrait URLs',()=>{
 const s=readFileSync(new URL('../public/api-profile-data.mjs',import.meta.url),'utf8');
 assert.deepEqual(JSON.parse(s.slice(s.indexOf('{'),s.lastIndexOf('}')+1)),d);
 assert.equal(d.records.length,38);
 assert.equal(Object.keys(d.inputHashes).length,38);
 assert.equal(d.records.filter(r=>!r.link).length,9);
 assert.equal(d.records.filter(r=>r.link?.status==='review').length,3);
 const linked=d.records.filter(r=>r.link?.status==='linked');
 assert.equal(linked.length,26);
 assert.equal(new Set(linked.map(r=>r.link.localId)).size,25);
 assert.ok(!s.includes('media.api-sports.io'));
 assert.ok(!d.records.some(r=>'age' in r||'number' in r||'position' in r));
 const roster=historicalRosterFor(2026);
 assert.ok(d.records.filter(r=>r.link).every(r=>roster.players.some(p=>p.id===r.link.localId&&p.name===r.link.localName)));
});

test('naturalization or provider nationality differences never override the local evidence or reject a matched birth date',()=>{
 const original=structuredClone(sportingData.profiles.zampedri);
 const r=apiProfileFor(z,profileFor(z));
 assert.equal(r.status,'linked');assert.equal(r.values.birthCountry,'Argentina');
 assert.deepEqual(r.conflicts.find(c=>c.field==='nationality'),{field:'nationality',local:'Chile',external:'Argentina'});
 assert.deepEqual(r.conflicts.find(c=>c.field==='weightKg'),{field:'weightKg',local:82,external:84});
 assert.equal(r.fallback('weightKg'),null);
 assert.equal(profileFor(z).weightKg,82);
 assert.deepEqual(sportingData.profiles.zampedri,original);
 assert.equal(referenceProfileFields(z,profileFor(z),{now:Date.parse('2026-12-29T15:00:00Z')}).fields.age,'38 años');
});

test('Bernedo aliases share one reviewed candidate; local physical data is retained',()=>{
 const r=apiProfileFor(b,profileFor(b));
 assert.deepEqual(r.ids,[201905,309608]);assert.equal(r.status,'linked');
 assert.equal(r.values.heightCm,181);assert.ok(r.conflicts.some(c=>c.field==='heightCm'));
 assert.equal(profileFor(b).heightCm,187);
 assert.equal(reviewedLocalId(201905),'bernedo');assert.equal(reviewedLocalId(309608),'bernedo');
});

test('birth conflicts, weak identities and abbreviated records cannot fill local values',()=>{
 for(const q of [p,{id:'perez-i',name:'Ignacio Pérez',nationality:'CL'},{id:'gomez-m',name:'Martín Gómez'}]){
   const r=apiProfileFor(q,profileFor(q));
   assert.equal(r.status,'review');
   for(const k of ['birthDate','heightCm','weightKg','birthCountry'])assert.equal(r.fallback(k),null);
 }
 assert.equal(apiProfileFor({id:'contreras-mathias',name:'Mathias Contreras'}),null);
 assert.equal(apiProfileFor({id:'zampedri',name:'Un jugador distinto'}),null);
 const r=apiProfileFor(z,{birthDate:'1989-02-14'});
 assert.equal(r.status,'review');
 assert.equal(r.fallback('heightCm'),null);
});

test('only absent values from linked records can be shown as reference; historical source remains independent',()=>{
 const q={id:'mena',name:'Eugenio Mena',nationality:'CL'};
 const r=referenceProfileFields(q,profileFor(q),{now:Date.parse('2026-12-29T15:00:00Z')});
 assert.equal(r.fields.heightCm,'173 cm · ref. API');
 assert.equal(r.fields.birthDate,'18/07/1988 · ref. API');
 assert.equal(r.fields.birthCountry,'Chile');
 assert.equal(profileFor(q).heightCm,undefined);
 assert.equal(profileFor(q).dorsal,null);
});

test('provider evidence UI labels conflicting values, nationality and birth separately',()=>{
 class Element{
  constructor(tag){this.tag=tag;this.children=[];this._text=''}
  set textContent(v){this._text=String(v);this.children=[]}
  get textContent(){return this._text+this.children.map(c=>c.textContent).join('')}
  append(...items){this.children.push(...items)}
 }
 const old=globalThis.document;globalThis.document={createElement:t=>new Element(t)};
 try{
   const root=new Element('div');renderApiProfileEvidence(root,z,profileFor(z));
   assert.match(root.textContent,/País de nacimientoArgentina/);
   assert.match(root.textContent,/Nacionalidad: Ficha: Chile · API: Argentina/);
   assert.match(root.textContent,/Peso: Ficha: 82 kg · API: 84 kg/);
   const review=new Element('div');renderApiProfileEvidence(review,p,profileFor(p));
   assert.match(review.textContent,/identidad por revisar/);
   assert.match(review.textContent,/No se incorporan valores/);
 }finally{globalThis.document=old}
});

test('institutional biographies enrich seven players without introducing shirt numbers or current affiliations',()=>{
 for(const id of ['reyes','pavez','servin','salinas','ruiz','metilli','lago']){
   const bio=profileFor({id});
   assert.match(bio.birthDate,/^\d{4}-\d{2}-\d{2}$/);
   assert.match(bio.source,/^https:\/\//);
   assert.ok(bio.sourceLabel);
   assert.equal(bio.dorsal,null);
   assert.equal(bio.dorsalStatus,'unknown');
   assert.equal(bio.nationality,undefined);
 }
 const r=referenceProfileFields({id:'ruiz',name:'Pablo Ruiz'},profileFor({id:'ruiz'}),{now:Date.parse('2026-12-30T15:00:00Z')});
 assert.equal(r.fields.birthPlace,'Comodoro de Rivadavia');
 assert.equal(r.fields.birthCountry,'Argentina');
 assert.deepEqual(r.apiFields,[]);
 assert.equal(r.fields.age,'28 años');
 assert.equal(r.fields.heightCm,'168 cm');
 assert.equal(profileFor({id:'salinas'}).preferredFoot,'Derecho');
 assert.equal(profileFor({id:'lago'}).heightCm,undefined);
});
