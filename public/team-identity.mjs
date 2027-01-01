// A single presentation helper for local club crests. IDs, never names,
// allow a future calendar entry to reuse a verified historical crest.
import {historyData} from './history-data.mjs';
const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
export function teamIdentity(team,{id=null,layout='inline'}={}){
 const known=id&&Object.hasOwn(historyData.calendar.teams,id)?historyData.calendar.teams[id]:null;
 const name=team?.name||known?.name||'Rival por confirmar';
 const short=team?.short||known?.short||'?';
 const crest=team?.crest||known?.crest;
 const box=el('span','club-identity club-'+layout),mark=el('span','club-mark');
 const placeholder=()=>el('span','club-placeholder',short);
 if(typeof crest==='string'&&/^crests\/(?:[a-z0-9-]+\.png|api-[1-9][0-9]*\.jpg)$/.test(crest)){
  const img=el('img','club-crest');img.src=crest;img.alt='';img.decoding='async';img.loading='lazy';
  img.onerror=()=>mark.replaceChildren(placeholder());mark.append(img);
 }else mark.append(placeholder());
 box.append(mark,el('span','club-name',name));return box;
}
export function matchIdentity(match,score='VS',cls='club-match'){
 const row=el('div',cls);
 row.append(teamIdentity(match.homeTeam,{id:match.home,layout:'stack'}),
  el('strong','club-score',score),teamIdentity(match.awayTeam,{id:match.away,layout:'stack'}));
 return row;
}
