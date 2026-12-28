import {continuityEvidence} from './performance.mjs';
import {official,eligible} from './engine.mjs';
import {enrichPlayers} from './positions-data.mjs';
// Depth targets are editorial planning assumptions, not official coach requests.
// A central defender or a central midfielder can cover either side of their group.
const group=(role,name,required,target,roles,importance=0.7,lanes=null)=>({role,name,required,target,roles,importance,lanes});
const common=[
 group('POR','Porteros',1,3,['POR']),
 group('LI','Lateral izquierdo',1,2,['LI'],1),
 group('DFC','Defensas centrales',2,4,['CI','CD'],0.7,[['CI'],['CD']]),
 group('LD','Lateral derecho',1,2,['LD'],1),
 group('EI','Extremo izquierdo',1,2,['EI']),
 group('ED','Extremo derecho',1,2,['ED']),
 group('DC','Delantero centro',1,2,['DC'])
];
export const systems={
 '4-3-3':[...common,group('MCD','Mediocentro defensivo',1,2,['MCD'],1),group('INT','Interiores',2,4,['MI','MD','MC'],0.9,[['MI','MC'],['MD','MC']])],
 '4-2-3-1':[...common,group('MCD','Doble pivote',2,4,['MCD'],1),group('MO','Mediapunta',1,2,['MO'],0.9)]
};
const availability={vigente:1,oficial:1,renovacion_oficial:1,acuerdo:.7,renovacion_pendiente:.5,negociacion:.3,rumor:.1};
const fits=(p,g)=>g.roles.some(r=>p.roles.includes(r));
// Weighted bipartite allocation with residual edges. Optimize starter coverage
// first, total squad coverage second, documented availability and role fit last.
// All players have capacity one across starters and reserves.
function allocate(players,groups){
 const slots=groups.flatMap(g=>Array.from({length:g.target},(_,i)=>({g,starter:i<g.required,roles:g.lanes?g.lanes[i%g.lanes.length]:g.roles})));
 const count=players.length,source=0,pbase=1,sbase=pbase+count,sink=sbase+slots.length,n=sink+1;
 const graph=Array.from({length:n},()=>[]);
 function edge(a,b,cap,cost){const f={to:b,rev:graph[b].length,cap,cost};graph[a].push(f);graph[b].push({to:a,rev:graph[a].length-1,cap:0,cost:-cost});return f}
 const refs=[];
 players.forEach((p,i)=>{edge(source,pbase+i,1,0);slots.forEach((s,j)=>{
  if(!fits(p,s))return;
  const rank=Math.max(...s.roles.filter(r=>p.roles.includes(r)).map(r=>Math.min(100,Math.max(0,Number(p.ranks?.[r])||0))));
  const weight=(s.starter?1000000:0)+10000+Math.round(100*(availability[p.status]??0))*10+rank;
  refs.push({p,s,e:edge(pbase+i,sbase+j,1,-weight)});
 })});
 slots.forEach((_,j)=>edge(sbase+j,sink,1,0));
 while(true){
  const dist=Array(n).fill(Infinity),prev=Array(n).fill(null);dist[source]=0;
  for(let k=0;k<n-1;k++){let changed=false;for(let u=0;u<n;u++){if(!Number.isFinite(dist[u]))continue;graph[u].forEach((e,i)=>{if(e.cap>0&&dist[u]+e.cost<dist[e.to]){dist[e.to]=dist[u]+e.cost;prev[e.to]=[u,i];changed=true}})}if(!changed)break}
  if(!prev[sink]||dist[sink]>=0)break;
  for(let v=sink;v!==source;){const [u,i]=prev[v],e=graph[u][i];e.cap--;graph[v][e.rev].cap++;v=u}
 }
 return refs.filter(x=>x.e.cap===0);
}
export function analyzeSquad(players,mode='projected',system='4-3-3',{historyScope=null}={}){
 const gs=systems[system]||systems['4-3-3'];
 const enriched=enrichPlayers(players);
 const pool=[...new Map(enriched.filter(p=>eligible(p,mode)).map(p=>[p.id,p])).values()].sort((a,b)=>a.id.localeCompare(b.id));
 const allocation=allocate(pool,gs);
 return gs.map(g=>{
  const picks=allocation.filter(x=>x.s.g===g);
  const starters=picks.filter(x=>x.s.starter).length;
  const covered=picks.length,confirmed=picks.filter(x=>official(x.p)).length,pending=covered-confirmed;
  const vacancy=1-starters/g.required,depth=1-covered/g.target;
  const risk=picks.reduce((n,x)=>n+1-(availability[x.p.status]??0),0)/g.target;
  const baseScore=Math.round(100*(.35*vacancy+.30*depth+.20*risk+.15*depth*g.importance));
  const priority=starters<g.required||(g.role==='MCD'&&confirmed<=g.required&&covered<g.target)?'Alta':covered<g.target?'Media':pending?'Baja':'Cubierto';
  const assigned=picks.map(x=>({id:x.p.id,name:x.p.name,status:x.p.status,starter:x.s.starter}));
  const continuity=historyScope?continuityEvidence(assigned,historyScope):null;
  const score=Math.min(100,baseScore+(priority==='Cubierto'?0:continuity?.adjustment||0));
  return {...g,system,covered,starters,confirmed,pending,missing:g.target-covered,score,baseScore,priority,continuity,
   academy:enriched.filter(p=>p.status==='cantera'&&fits(p,g)).length,assigned};
 }).sort((a,b)=>({'Alta':3,'Media':2,'Baja':1,'Cubierto':0}[b.priority]-{'Alta':3,'Media':2,'Baja':1,'Cubierto':0}[a.priority])||b.score-a.score||a.role.localeCompare(b.role));
}
export function recommend(players,mode='projected',system='4-3-3',options={}){return analyzeSquad(players,mode,system,options).filter(r=>r.priority!=='Cubierto')}
