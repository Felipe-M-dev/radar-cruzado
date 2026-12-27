// Sources establish two commonly used shapes, not a prediction of the UC starting XI.
export const tacticalSources=[
 {label:'Cruzados · presentación del DT',url:'https://cruzados.cl/news/detail/cristian-pellerano-es-presentado-como-nuevo-dt-de-universidad-catolica/'},
 {label:'Emol · sistemas utilizados en Atlanta',url:'https://www.emol.com/noticias/Deportes/2026/12/21/1220597/cristian-pellerano-universidad-catolica.html'},
 {label:'Al Aire Libre · análisis del 4-2-3-1',url:'https://www.alairelibre.cl/futbol/campeonato-nacional/como-juega-pellerano-atlanta-universidad-catolica/'}
];
export const tacticalRows={
 '4-3-3':[
  {name:'attack',roles:['EI','DC','ED']},
  {name:'midfield',roles:['MI','MD']},
  {name:'holding',roles:['MCD']},
  {name:'defense',roles:['LI','CI','CD','LD']},
  {name:'goalkeeper',roles:['POR']}
 ],
 '4-2-3-1':[
  {name:'striker',roles:['DC']},
  {name:'attacking-midfield',roles:['EI','MO','ED']},
  {name:'double-pivot',roles:['MCD-I','MCD-D']},
  {name:'defense',roles:['LI','CI','CD','LD']},
  {name:'goalkeeper',roles:['POR']}
 ]
};
export function slotsFor(system){
 return (tacticalRows[system]||tacticalRows['4-3-3']).flatMap(row=>row.roles.map(role=>({role,positions:role.startsWith('MCD-')?['MCD']:['MI','MD'].includes(role)?[role,'MC']:[role]})));
}
export const systemKeys=Object.keys(tacticalRows);
