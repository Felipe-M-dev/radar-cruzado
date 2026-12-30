import {apiProfileFor} from './api-profiles.mjs';
import {ageAt} from './sports.mjs';
import {chileDay} from './calendar.mjs';
const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
const labels={birthDate:'Nacimiento',birthPlace:'Ciudad de nacimiento',birthCountry:'País de nacimiento',nationality:'Nacionalidad',heightCm:'Altura',weightKg:'Peso'};
const date=v=>v?.split('-').reverse().join('/');
const format=(k,v)=>v==null?'—':k==='birthDate'&&typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?date(v):k==='heightCm'?v+' cm':k==='weightKg'?v+' kg':String(v);
export function referenceProfileFields(player,bio,{now=Date.now()}={}){
 const ref=apiProfileFor(player,bio);
 const get=k=>bio[k]!=null?{value:bio[k],reference:false}:ref?.fallback(k)!=null?{value:ref.fallback(k),reference:true}:{value:null,reference:false};
 const fields={};
 for(const k of ['birthDate','heightCm','weightKg']){
   const item=get(k);fields[k]=item.value==null?null:format(k,item.value)+(item.reference?' · ref. API':'');
 }
 const birth=get('birthDate');
 const age=ageAt(birth.value,chileDay(now));
 fields.age=age==null?null:age+' años'+(birth.reference?' · ref. API':'');
 // Country of birth is distinct from nationality. Do not overwrite the latter.
 const apiFields=[];
 for(const k of ['birthPlace','birthCountry']){
   const item=get(k);fields[k]=item.value;
   if(item.reference)apiFields.push(k);
 }
 return {ref,fields,apiFields};
}
export function renderApiProfileEvidence(root,player,bio,ref=apiProfileFor(player,bio)){
 if(!ref)return;
 const box=el('details','api-profile-evidence');
 const title=ref.status==='review'?'API-Football · identidad por revisar':'Datos de referencia · API-Football';
 box.append(el('summary','',title+(ref.conflicts.length?' · '+ref.conflicts.length+' diferencias':'')),
  el('p','muted','Identificador'+(ref.ids.length>1?'es':'')+' API: '+ref.ids.join(' / ')+' · Consulta '+date(ref.checkedOn)));
 if(ref.status==='review')box.append(el('p','muted','No se incorporan valores a la ficha mientras la identidad esté por confirmar.'));
 else if(ref.ids.length>1)box.append(el('p','muted','Registros externos asociados a una misma identidad local; no se duplican estadísticas.'));
 if(ref.records.some(r=>r.link?.note))for(const r of ref.records)if(r.link?.note)box.append(el('p','muted',r.link.note));
 const dl=el('dl','api-profile-reference-grid');
 for(const k of Object.keys(labels)){
   const values=[...new Set(ref.records.map(r=>r[k]).filter(v=>v!=null))];
   const row=el('div');row.append(el('dt','',labels[k]),el('dd','',values.length?values.map(v=>format(k,v)).join(' / '):'Sin dato'));dl.append(row);
 }
 box.append(dl);
 for(const c of ref.conflicts){
   const row=el('p','api-profile-conflict');row.append(el('strong','',labels[c.field]+': '),
      el('span','',(c.local!=null?'Ficha: '+format(c.field,c.local)+' · ':'')+'API: '+format(c.field,c.external)));
   box.append(row);
 }
 if(ref.conflicts.some(c=>c.field==='nationality'))box.append(el('p','muted','La nacionalidad puede cambiar o coexistir con otra; el país de nacimiento no acredita nacionalidad actual.'));
 const source=el('a','competition-source','Fuente: API-Football ↗');source.href=ref.source;source.target='_blank';source.rel='noopener noreferrer';box.append(source);
 box.append(el('p','muted','La fuente es complementaria. Dorsales, posición, estado del plantel y fotografías verificadas no se modifican.'));root.append(box);
}
