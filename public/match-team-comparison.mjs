// Pairwise comparison of reported team metrics. Null never means zero.
// Count bars use the maximum of the two documented values; percentage bars
// use their actual 0–100 scale. Incomplete pairs have no comparative bars.
export const comparisonGroups=[
 {label:'Posesión y circulación',metrics:[
  ['possession','Posesión','percent'],['passes','Pases totales','count'],['accuratePasses','Pases precisos','count'],['passAccuracy','Precisión de pases','percent']
 ]},
 {label:'Ataque',metrics:[
  ['expectedGoals','Goles esperados (xG)','decimal'],['shots','Remates totales','count'],['shotsOn','Remates al arco','count'],
  ['shotsOff','Remates desviados','count'],['shotsBlocked','Remates bloqueados','count'],['shotsInside','Remates dentro del área','count'],
  ['shotsOutside','Remates fuera del área','count'],['corners','Tiros de esquina','count'],['offsides','Fueras de juego','count']
 ]},
 {label:'Defensa y disciplina',metrics:[
  ['saves','Atajadas','count'],['fouls','Faltas','count'],['yellowCards','Tarjetas amarillas','count'],['redCards','Tarjetas rojas','count']
 ]}
];
export function comparisonValue(raw,kind){
 if(typeof raw!=='number'||!Number.isFinite(raw)||raw<0)return null;
 if(kind==='percent')return raw<=100?raw:null;
 if(kind==='count')return Number.isSafeInteger(raw)?raw:null;
 return raw;
}
export function comparisonRow(key,label,kind,homeRaw,awayRaw){
 const values=[comparisonValue(homeRaw,kind),comparisonValue(awayRaw,kind)];
 const complete=values.every(v=>v!==null);
 const max=complete?(kind==='percent'?100:Math.max(...values)):null;
 const widths=complete?values.map(v=>max===0?0:100*v/max):[null,null];
 return {key,label,kind,values,widths,complete};
}
export function matchTeamComparison(match){
 const f=match.fixture,home=match.teamStats?.[f.home],away=match.teamStats?.[f.away];
 const groups=comparisonGroups.map(group=>({label:group.label,rows:group.metrics.map(([key,label,kind])=>comparisonRow(key,label,kind,home?.[key],away?.[key]))}));
 const rows=groups.flatMap(g=>g.rows);
 return {groups,available:rows.some(r=>r.values.some(v=>v!==null)),complete:rows.filter(r=>r.complete).length,total:rows.length};
}
export function comparisonText(value,kind){
 if(value===null)return '—';
 return value.toLocaleString('es-CL',{minimumFractionDigits:kind==='decimal'?2:0,maximumFractionDigits:kind==='decimal'?2:1})+(kind==='percent'?'%':'');
}
