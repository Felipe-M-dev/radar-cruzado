// Estimated starting positions, not historical confirmation. Each player is
// assigned once to a slot of the reported formation. IDs only.
import {rolesFor,specificCost,sourcesFor} from "./historical-specific-positions.mjs";
const roles=new Map(Object.entries({G:'G',D:'D',M:'M',F:'F',Goalkeeper:'G',Defender:'D',Midfielder:'M',Attacker:'F'}));
export const normalizeRole=v=>roles.get(v)??null;
export function formationSlots(formation){
 if(typeof formation!=='string'||!/^\d(?:-\d){1,4}$/.test(formation))return null;
 const lines=formation.split('-').map(Number);
 if(lines.some(n=>n<1||n>5)||lines.reduce((a,b)=>a+b,0)!==10)return null;
 const counts=[1,...lines],last=counts.length-1;
 return counts.flatMap((size,row)=>Array.from({length:size},(_,col)=>{
   const x=size===1?0:2*col/(size-1)-1;
   const role=row===0?'G':row===1?'D':row===last?'F':'M';
   // Penultimate attacking midfield line of shapes such as 4-2-3-1:
   // attackers and midfielders can both occupy these slots.
   const zone=row===0?'G':row===1?'D':row===last?'F':row===last-1&&last>=4?'A':'M';
   return {row,col,size,x,role,zone,backSize:lines[0]};
 }));
}
const roleCost=(role,slot)=>{
 if(!role)return slot.role==='G'?1000:5;
 if(role==='G'||slot.role==='G')return role===slot.role?0:1000;
 if(slot.role===role)return 0;
 if(slot.zone==='A'&&role==='F')return 1;
 if(slot.role==='F'&&role==='M')return 3;
 if(slot.role==='M'&&role==='F')return 3;
 if((role==='D'&&slot.role==='M')||(role==='M'&&slot.role==='D'))return 7;
 return 25;
};
const positive=id=>Number.isSafeInteger(id)&&id>0;
const specificBroad=r=>['LB','RB','CB'].includes(r)?'D':['DM','CM','AM','LM','RM'].includes(r)?'M':['LW','RW','WF','CF'].includes(r)?'F':null;
export function estimateFormation(lineup,context){
 const starters=lineup?.players?.filter(p=>p.started)??[],slots=formationSlots(lineup?.formation);
 if(!slots||starters.length!==11||starters.some(p=>!positive(p.id))||new Set(starters.map(p=>p.id)).size!==11)return null;
 const reference=context?.reference,season=reference?.seasonTeams?.[context.season]?.[lineup.team]??{};
 const rows=starters.map(p=>{
   const ref=season[p.id]??{},match=normalizeRole(context?.individualStats?.[lineup.team]?.players?.[p.id]?.position);
   const original=normalizeRole(p.position),seasonRole=normalizeRole(ref.role),profile=normalizeRole(reference?.profiles?.[p.id]);
   const specific=rolesFor(context?.season,lineup.team,p.id);
   const first=match||original||seasonRole||specificBroad(specific[0])||profile;
   return {p,first,match,original,seasonRole,profile,zones:ref.zones??{},specific,nearbyZones:ref.nearbyZones??{}};
 }).sort((a,b)=>a.p.id-b.p.id);
 // A keeper must be known from at least one source; never assign a random one.
 if(rows.filter(p=>p.first==='G').length!==1||rows.filter(p=>p.first).length<9)return null;
 const cost=rows.map(p=>slots.map(s=>{
   if(p.first==='G'||s.role==='G')return p.first===s.role?0:1000;
   // Match-specific roles dominate. Later profile information is only fallback
   // or a small tie-breaker, never an automatic switch of a match role.
   let v=roleCost(p.first,s)*(p.specific.length?5:10)+specificCost(p.specific,s)*9;
   for(const [role,weight] of [[p.original,1],[p.seasonRole,1],[p.profile,.25]])if(role&&role!==p.first)v+=roleCost(role,s)*weight;
   // Zone observations are from compatible 2023+ grids / reviewed matches
   // in the SAME season and club only; no use of corrupt target coordinates.
   const own=Object.entries(p.zones),nearby=own.length?[]:Object.entries(p.nearbyZones);
   const observations=(own.length?own:nearby).filter(([key,n])=>/^[GDMFA]:-?\d+$/.test(key)&&Number.isFinite(n)&&n>0);
   const total=observations.reduce((n,[,c])=>n+c,0);
   if(total>=(own.length?2:5)){
     const expected=observations.reduce((n,[key,c])=>{
       const [z,x]=key.split(':');return n+c*((z===s.zone?0:z===s.role?1:3)+Math.abs(Number(x)/100-s.x));
     },0)/total;
     v+=expected*(own.length?3:2);
   }
   return v;
 }));
 // Small, deterministic minimum-cost assignment: 11! permutations reduced
 // to a 2^11 bitmask dynamic program.
 const limit=1<<11,dp=new Float64Array(limit).fill(Infinity),prev=new Int16Array(limit).fill(-1);dp[0]=0;
 const bits=new Uint8Array(limit);
 for(let mask=1;mask<limit;mask++)bits[mask]=bits[mask>>1]+(mask&1);
 for(let mask=0;mask<limit-1;mask++){
   const i=bits[mask];
   for(let j=0;j<11;j++)if(!(mask&(1<<j))){
     const next=mask|(1<<j),value=dp[mask]+cost[i][j];
     if(value<dp[next]-1e-8){dp[next]=value;prev[next]=j}
   }
 }
 const result=Array.from({length:Math.max(...slots.map(s=>s.row))+1},()=>[]);
 let mask=limit-1;
 for(let i=10;i>=0;i--){const j=prev[mask];if(j<0||cost[i][j]>=1000)return null;const s=slots[j];result[s.row][s.col]=rows[i].p;mask^=1<<j}
 const specificCoverage=rows.filter(p=>p.specific.length).length;
 return {rows:result,kind:'estimated',sources:specificCoverage?sourcesFor(context?.season,lineup.team):[],roleCoverage:rows.filter(p=>p.first).length,specificCoverage};
}

export function groupByReferenceRole(lineup,context){
 const players=lineup?.players?.filter(p=>p.started)??[];
 if(players.length!==11||players.some(p=>!positive(p.id))||new Set(players.map(p=>p.id)).size!==11)return null;
 const reference=context?.reference,team=reference?.seasonTeams?.[context?.season]?.[lineup.team]??{};
 const role=p=>normalizeRole(context?.individualStats?.[lineup.team]?.players?.[p.id]?.position)||normalizeRole(p.position)||normalizeRole(team[p.id]?.role)||specificBroad(rolesFor(context?.season,lineup.team,p.id)[0])||normalizeRole(reference?.profiles?.[p.id]);
 const groups=['G','D','M','F'].map(r=>players.filter(p=>role(p)===r).sort((a,b)=>a.name.localeCompare(b.name,'es')||a.id-b.id));
 if(groups[0].length!==1||groups.some(g=>g.length>5)||groups.flat().length!==11)return null;
 return groups.filter(g=>g.length);
}
