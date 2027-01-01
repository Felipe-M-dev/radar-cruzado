// Match annotations are reference events, not season totals or player ratings.
import {reviewedLocalId} from './api-profiles.mjs';
import {playerPhotos} from './players-data.mjs';
import {historicalMediaPhoto} from './historical-media.mjs';
import {historicalPortraits2024} from './historical-portraits-2024.mjs';

// Additional exact IDs cross-checked with profile responses on 2026-12-30.
// No name-only matching; club membership is irrelevant to identity.
const reviewedAdditionalIds=Object.freeze({11850:'gonzalez-d',304608:'servin',207792:'reyes',169884:'lago'});

export function matchPortraitFor(apiId,photos=playerPhotos,historical=historicalPortraits2024,mediaIndex){
 if(!Number.isSafeInteger(apiId)||apiId<=0)return null;
 const localId=reviewedLocalId(apiId)||reviewedAdditionalIds[apiId];
 const photo=localId&&Object.hasOwn(photos,localId)?photos[localId]:null;
 if(photo&&/^players\/[a-z0-9]+(?:-[a-z0-9]+)*\.webp$/.test(photo.photo||''))return {localId,photo};
 // Exact archive ID, separate from the current roster registry.
 const ref=Object.hasOwn(historical,apiId)?historical[apiId]:null;
 if(ref?.photo==='players/historical-2024/'+apiId+'.webp')return {localId:'historical-2024-'+apiId,photo:ref};
 const provider=historicalMediaPhoto(apiId,mediaIndex);
 return provider?{localId:'provider-history-'+apiId,photo:provider}:null;
}

export const matchEventKinds=Object.freeze({
 goal:{code:'G',label:'Gol'},assist:{code:'A',label:'Asistencia'},ownGoal:{code:'AG',label:'Autogol'},
 yellow:{code:'TA',label:'Tarjeta amarilla'},red:{code:'TR',label:'Tarjeta roja'},
 out:{code:'↓',label:'Sale'},in:{code:'↑',label:'Entra'}
});
export function eventMinute(e){
 return e.minute==null?'Sin minuto':e.minute<0?'Previo':e.minute+(e.extra?'+'+e.extra:'')+'′';
}

// Use exact team/player IDs. Own goals are recorded for the benefiting team
// by the provider, so attribute the AG marker to the actor on the opposite XI.
// Collapse identical annotations for display only; do not mutate the timeline.
export function lineupAnnotations(match){
 const byPlayer=new Map(),teams=match.lineups||[];
 for(const l of teams)for(const p of l.players)byPlayer.set(l.team+':'+p.id,[]);
 const seen=new Set();
 function add(team,id,kind,e){
  const key=team+':'+id;if(id==null||!byPlayer.has(key))return;
  const signature=JSON.stringify([key,kind,e.minute,e.extra,e.type,e.detail,e.playerId,e.otherId]);
  if(seen.has(signature))return;seen.add(signature);
  byPlayer.get(key).push({kind,minute:eventMinute(e)});
 }
 for(const e of match.events||[]){
  if(e.type==='Goal'){
   if(e.detail==='Own Goal'){
    const actors=teams.filter(l=>l.team!==e.team&&l.players.some(p=>p.id===e.playerId));
    if(actors.length===1)add(actors[0].team,e.playerId,'ownGoal',e);
   }else if(['Normal Goal','Penalty'].includes(e.detail)){
    add(e.team,e.playerId,'goal',e);
    if(e.detail==='Normal Goal'&&e.otherId!==e.playerId)add(e.team,e.otherId,'assist',e);
   }
  }else if(e.type==='Card'){
   if(e.detail==='Yellow Card')add(e.team,e.playerId,'yellow',e);
   if(e.detail==='Red Card')add(e.team,e.playerId,'red',e);
  }else if(e.type==='subst'){
   add(e.team,e.playerId,'out',e);add(e.team,e.otherId,'in',e);
  }
 }
 return byPlayer;
}
export function eventBadgeGroups(annotations=[]){
 return Object.entries(matchEventKinds).flatMap(([kind,info])=>{
  const minutes=annotations.filter(a=>a.kind===kind).map(a=>a.minute);
  return minutes.length?[{kind,...info,minutes,text:info.code+(kind==='out'||kind==='in'?' '+minutes.join(', '):minutes.length>1?' ×'+minutes.length:'')}]:[];
 });
}
