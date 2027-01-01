import {additionalRoleEvidence} from './historical-lineup-sources.mjs';
// Evidence-based habitual roles, scoped to the team and season. Not proof of
// the position in every fixture; players can change roles within a match.
export const specificPositions={
 2018:{
  2994:{
   11732:['LB'],11356:['RB','LB'],11353:['CB'],11365:['CB'],
   11359:['CM'],11364:['RM','RB'],11366:['CM'],
   11360:['AM','WF'],11367:['RW','LW','AM'],11435:['CF'],11376:['CF']
  },
  2323:{
   11825:['LB','LM'],11763:['RB'],10344:['CB'],11473:['CB','RB'],
   51578:['AM','LM','CM'],11456:['CM'],35854:['CM'],10239:['RM','RW','AM'],
   11651:['CF'],11839:['CF','WF']
  }
 }
};
// Source links document the role evidence above and the tactical context.
export const specificPositionSources={
 2018:{
  2994:[
   {label:'Cooperativa · laterales y previa del clásico',url:'https://www.cooperativa.cl/noticias/deportes/futbol/universidad-catolica/la-formacion-que-probo-benat-san-jose-pensando-en-el-clasico-con-la-u/2018-05-10/214434.html'},
   {label:'Cooperativa · once del clásico',url:'https://cooperativa.cl/noticias/deportes/futbol/universidad-catolica/german-voboril-y-andres-vilches-seran-las-novedades-de-la-uc-ante-la-u/2018-05-12/153250.html'},
   {label:'Al Aire Libre · volantes ofensivos',url:'https://www.alairelibre.cl/futbol/campeonato-nacional/benat-san-jose-apostara-por-buonanotte-munder-y-rojas-en-el-mediocampo-de-la-uc/'}
  ],
  2323:[
   {label:'Cooperativa · posiciones en el clásico',url:'https://instagram.cooperativa.cl/noticias/deportes/futbol/campeonato-nacional/con-cambios-obligados-la-formacion-que-usara-u-de-chile-ante-la-uc/2018-05-13/105515.html'},
   {label:'Cooperativa · formación ante Vasco',url:'https://instagram.cooperativa.cl/noticias/deportes/copa-libertadores/u-de-chile/la-diezmada-formacion-que-tendra-universidad-de-chile-ante-vasco-en-copa-libertadores/2018-05-21/143553.html'}
  ]
 }
};
export const rolesFor=(season,team,id)=>[...new Set([...(specificPositions[season]?.[team]?.[id]??[]),...(additionalRoleEvidence[season]?.[team]?.roles[id]??[])])];
export const sourcesFor=(season,team)=>[...(specificPositionSources[season]?.[team]??[]),...(additionalRoleEvidence[season]?.[team]?.sources??[])];
// Costs describe tactical affinity, not an absolute restriction. A left-back
// can operate farther forward; a centre-forward may play with a partner.
export function specificCost(roles,s){
 if(!roles.length)return 0;
 const center=s.size===1?0:Math.abs(s.x);
 const wide=(side)=>s.size===1?4:Math.abs(s.x-side)*4;
 const centralForward=s.size<=2?0:center*6;
 const inside=s.size<=2?0:Math.max(0,center-.4)*6;
 const cost={
  LB:s.role==='D'?wide(-1):s.role==='M'?(s.backSize===3?1:5)+wide(-1):12,
  RB:s.role==='D'?wide(1):s.role==='M'?(s.backSize===3?1:5)+wide(1):12,
  CB:s.role==='D'?inside:10,
  DM:s.role==='M'?(s.zone==='A'?7:inside+(s.row>2?4:0)):s.role==='D'?7:12,
  CM:s.role==='M'?inside+(s.zone==='A'?2:0): s.role==='D'?8:9,
  AM:s.zone==='A'?inside:s.role==='M'?2+inside:s.role==='F'?3+inside:12,
  LM:s.role==='M'?wide(-1):s.role==='F'?3+wide(-1):10,
  RM:s.role==='M'?wide(1):s.role==='F'?3+wide(1):10,
  LW:s.role==='F'||s.zone==='A'?wide(-1):s.role==='M'?3+wide(-1):12,
  RW:s.role==='F'||s.zone==='A'?wide(1):s.role==='M'?3+wide(1):12,
  WF:s.role==='F'||s.zone==='A'?(s.size<=2?1:(1-center)*4):s.role==='M'?4:12,
  CF:s.role==='F'?centralForward:s.zone==='A'?7:12
 };
 return Math.min(...roles.map((r,i)=>(cost[r]??0)+i*.5));
}
