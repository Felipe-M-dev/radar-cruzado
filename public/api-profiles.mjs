// Provider reference layer. Never changes sportingData, roster, photos or tactics.
import {apiProfileData} from './api-profile-data.mjs';
import {validDay} from './calendar.mjs';
const normalize=s=>String(s??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const nationalityNames={CL:'Chile',AR:'Argentina',CO:'Colombia',PY:'Paraguay',UY:'Uruguay',BR:'Brasil',PE:'Perú',EC:'Ecuador',VE:'Venezuela',BO:'Bolivia'};
const keys=['birthDate','birthPlace','birthCountry','nationality','heightCm','weightKg'];
export function apiProfileFor(player,official={},data=apiProfileData){
 const records=data.records.filter(r=>r.link?.localId===player.id&&normalize(r.link.localName)===normalize(player.name));
 if(!records.length)return null;
 const conflicts=[],values={};
 for(const k of keys){
   const received=[...new Set(records.map(r=>r[k]).filter(v=>v!==null&&v!==undefined&&v!==''))];
   values[k]=received.length===1?received[0]:null;
   if(received.length>1)conflicts.push({field:k,local:null,external:received.join(' / ')});
   const local=k==='nationality'?nationalityNames[player.nationality]||player.nationality:official[k];
   if(local!=null&&local!==''&&received.length===1&&normalize(local)!==normalize(received[0]))
     conflicts.push({field:k,local,external:received[0]});
 }
 // A birth conflict makes the suggested link review-only. Nationality may
 // change or have multiple meanings and is never used to reject it alone.
 const blocked=records.some(r=>r.link.status!=='linked')||conflicts.some(c=>c.field==='birthDate')||!validDay(values.birthDate);
 return {status:blocked?'review':'linked',ids:records.map(r=>r.id),records,values,conflicts,
         source:data.source,checkedOn:data.checkedOn,
         fallback:k=>blocked||!keys.includes(k)||official[k]!=null?null:values[k]??null};
}
export function reviewedLocalId(apiId,data=apiProfileData){
 const r=data.records.find(r=>r.id===apiId);
 return r?.link?.status==='linked'?r.link.localId:null;
}
