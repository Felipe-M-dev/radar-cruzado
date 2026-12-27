import {official} from './engine.mjs';
import {tacticalRows} from './tactics.mjs';

export const formationRows=tacticalRows['4-3-3'];
export const positionNames = {
  EI:'Extremo izquierdo',DC:'Delantero centro',ED:'Extremo derecho',
  MI:'Interior izquierdo',MD:'Interior derecho',MCD:'Mediocentro defensivo',MC:'Mediocentro',MO:'Mediapunta', 'MCD-I':'Pivote izquierdo','MCD-D':'Pivote derecho',
  LI:'Lateral izquierdo',CI:'Central izquierdo',CD:'Central derecho',LD:'Lateral derecho',POR:'Portero'
};
export const normalize = s => String(s||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
export function filterPlayers(players, query='', status='all', role='all') {
  const q=normalize(query).trim();
  return players.filter(p => normalize(p.name).includes(q) &&
    (status==='all'||p.status===status||
      (status==='group-confirmed'&&official(p))||
      (status==='group-rumors'&&['negociacion','rumor'].includes(p.status))) &&
    (role==='all'||p.roles.includes(role)));
}
export function pageInfo(rows, limit) {
  const count=rows.length, visible=rows.slice(0,limit);
  return {count,visible,more:visible.length<count};
}
export function projectedSummary(starters) {
  return starters.reduce((a,s)=>{
    if (!s.player) a.vacant++;
    else if (official(s.player)) a.confirmed++;
    else a.pending++;
    return a;
  },{confirmed:0,pending:0,vacant:0});
}
export function connectionLabel(ingestion, connected, hadLiveData=false) {
  if(!connected)return hadLiveData?{label:'API sin conexión',className:'offline',detail:'Última copia conectada'}:{label:'Demostración',className:'offline',detail:'Snapshot local'};
  if(!ingestion?.last_checked_at)return {label:'API conectada',className:'',detail:'Sin ingesta'};
  if(ingestion.status==='error')return {label:'Error de ingesta',className:'error',detail:'Última comprobación'};
  if(ingestion.status==='partial')return {label:'Ingesta parcial',className:'partial',detail:'Última comprobación'};
  return {label:'API conectada',className:'',detail:'Última ingesta'};
}
