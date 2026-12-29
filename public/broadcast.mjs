import {broadcastData} from './broadcast-data.mjs';
const sourceOK=s=>{try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&u.pathname!=='/'}catch{return false}};
const validList=l=>Array.isArray(l)&&l.every(s=>typeof s==='string'&&s.trim());
export function broadcastFor(match,data=broadcastData){
 if(!match||['cancelled','postponed'].includes(match.status))return {status:'pending',rights:null};
 const row=Object.hasOwn(data.matches,match.id)?data.matches[match.id]:null;
 if(row&&match.kickoff&&row.kickoff===match.kickoff&&row.home===match.home&&row.away===match.away&&row.competitionId===match.competitionId&&validList(row.tv)&&validList(row.stream)&&(row.tv.length||row.stream.length)&&sourceOK(row.source))return {status:'listed',...row};
 const season=Number(String(match.id||'').slice(0,4));
 const rights=data.rights.find(r=>r.competitionId===match.competitionId&&season>=r.from&&season<=r.to&&sourceOK(r.source))||null;
 return {status:'pending',rights};
}
const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
function link(source,label){const a=el('a','broadcast-source',label);a.href=source;a.target='_blank';a.rel='noopener noreferrer';return a}
export function broadcastLabel(match,{historical=false,showRights=false}={}){
 const data=broadcastFor(match);
 if(historical&&data.status!=='listed')return el('span','broadcast-empty');
 const box=el('div','broadcast-info');
 box.append(el('strong','',data.status==='listed'?'Transmisión anunciada (Chile)':'Transmisión por confirmar (Chile)'));
 if(data.status==='listed'){
  if(data.tv.length)box.append(el('span','','TV: '+data.tv.join(', ')));
  if(data.stream.length)box.append(el('span','','Streaming: '+data.stream.join(', ')));
  box.append(link(data.source,'Fuente de transmisión ↗'));
 }else if(showRights&&data.rights){
  box.append(el('small','','Derechos del torneo: '+data.rights.label+'. Canal de este partido aún no verificado.'),link(data.rights.source,'Fuente de derechos ↗'));
 }
 return box;
}
