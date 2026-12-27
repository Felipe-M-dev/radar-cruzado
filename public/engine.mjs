export const slots = [
  {role:'EI',x:17,y:8},{role:'DC',x:50,y:3},{role:'ED',x:83,y:8},
  {role:'MI',x:22,y:29},{role:'MD',x:78,y:29},{role:'MCD',x:50,y:43},
  {role:'LI',x:12.5,y:61},{role:'CI',x:37.5,y:64},{role:'CD',x:62.5,y:64},{role:'LD',x:87.5,y:61},
  {role:'POR',x:50,y:83}
];
export const statuses = {
  vigente:'Plantel vigente',oficial:'Refuerzo oficial',renovacion_oficial:'Renovación oficial',acuerdo:'Acuerdo',negociacion:'Negociación',
  rumor:'Rumor / sondeo',renovacion_pendiente:'Renovación pendiente',cantera:'Cantera',salida_reportada:'Salida reportada',salida_oficial:'Salida oficial',descartado:'Descartado'
};
export const official = p => ['vigente','oficial','renovacion_oficial'].includes(p.status);
export const pendingStatus = p => ['acuerdo','negociacion','rumor','renovacion_pendiente'].includes(p.status);
export function eligible(p, mode) {
  return official(p) || (mode !== 'confirmed' && p.status === 'acuerdo') ||
    (mode === 'rumors' && ['negociacion','rumor','renovacion_pendiente'].includes(p.status));
}
// Optimize role-fit using DP on an 11-bit mask. Each roster member is used at most once.
// Rank is an editorial preference, not a performance/skill metric. A vacancy has score 0.
const compatible=(p,s)=>(s.positions||[s.role]).filter(r=>p.roles.includes(r));
const rankFor=(p,s)=>Math.max(0,...compatible(p,s).map(r=>Math.max(1,Math.min(100,Number(p.ranks?.[r])||1))));
export function lineup(players, mode='projected', formationSlots=slots) {
  const n=formationSlots.length, size=1<<n;
  let states=Array(size).fill(null); states[0]={score:0, picks:Array(n).fill(null)};
  for (const p of players.filter(p=>eligible(p,mode))) {
    const next=states.slice();
    for(let mask=0;mask<size;mask++){
      const state=states[mask]; if(!state)continue;
      for(let i=0;i<n;i++){
        const slot=formationSlots[i];
        if(mask&(1<<i) || !compatible(p,slot).length)continue;
        const score=state.score+10000+rankFor(p,slot);
        const k=mask|(1<<i);
        if(!next[k] || score>next[k].score){
          const picks=state.picks.slice(); picks[i]=p; next[k]={score,picks};
        }
      }
    }
    states=next;
  }
  const winner=states.reduce((a,b)=>b && b.score>a.score?b:a,states[0]);
  const starters=formationSlots.map((s,i)=>({...s,player:winner.picks[i]}));
  const picked=new Set(starters.map(s=>s.player?.id));
  const remaining=players.filter(p=>!picked.has(p.id));
  const bench=remaining.filter(official);
  const pending=remaining.filter(pendingStatus);
  const cantera=players.filter(p=>p.status==='cantera');
  // One role per alternative: best editorial fit, ties preserve primary role.
  // Pending and academy players never count toward the confirmed bench.
  const alternatives=Object.fromEntries(formationSlots.map(s=>[s.role,[]]));
  const byRole=Object.fromEntries(formationSlots.map(s=>[s.role,s]));
  const pool=mode==='confirmed'?bench:[...bench,...pending,...cantera];
  for(const p of pool){
    const roles=[...new Set(p.roles.flatMap(position=>formationSlots.filter(s=>(s.positions||[s.role]).includes(position)).map(s=>s.role)))];
    const role=roles.reduce((best,r)=>best===null||rankFor(p,byRole[r])>rankFor(p,byRole[best])||(rankFor(p,byRole[r])===rankFor(p,byRole[best])&&r.startsWith('MCD-')&&best.startsWith('MCD-')&&alternatives[r].length<alternatives[best].length)?r:best,null);
    if(role)alternatives[role].push(p);
  }
  for(const role of Object.keys(alternatives)){
    alternatives[role].sort((a,b)=>rankFor(b,byRole[role])-rankFor(a,byRole[role])||a.name.localeCompare(b.name));
    alternatives[role]=alternatives[role].slice(0,2);
  }
  return {starters,bench,pending,cantera,alternatives};
}
