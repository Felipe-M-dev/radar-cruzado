export const slots = [
  {role:'EI',x:20,y:15},{role:'DC',x:50,y:11},{role:'ED',x:80,y:15},
  {role:'MI',x:25,y:37},{role:'MD',x:75,y:37},{role:'MCD',x:50,y:48},
  {role:'LI',x:13,y:67},{role:'CI',x:37.5,y:69},{role:'CD',x:62.5,y:69},{role:'LD',x:87,y:67},
  {role:'POR',x:50,y:89}
];
export const statuses = {
  vigente:'Plantel vigente',oficial:'Refuerzo oficial',renovacion_oficial:'Renovación oficial',acuerdo:'Acuerdo',negociacion:'Negociación',
  rumor:'Rumor / sondeo',renovacion_pendiente:'Renovación pendiente',cantera:'Cantera',salida_reportada:'Salida reportada',salida_oficial:'Salida oficial',descartado:'Descartado'
};
export const official = p => ['vigente','oficial','renovacion_oficial'].includes(p.status);
export function eligible(p, mode) {
  return official(p) || (mode !== 'confirmed' && p.status === 'acuerdo') ||
    (mode === 'rumors' && ['negociacion','rumor','renovacion_pendiente'].includes(p.status));
}
// Optimize role-fit using DP on an 11-bit mask. Each roster member is used at most once.
// Rank is an editorial preference, not a performance/skill metric. A vacancy has score 0.
export function lineup(players, mode='projected') {
  const n=slots.length, size=1<<n;
  let states=Array(size).fill(null); states[0]={score:0, picks:Array(n).fill(null)};
  for (const p of players.filter(p=>eligible(p,mode))) {
    const next=states.slice();
    for(let mask=0;mask<size;mask++){
      const state=states[mask]; if(!state)continue;
      for(let i=0;i<n;i++){
        const role=slots[i].role;
        if(mask&(1<<i) || !p.roles.includes(role))continue;
        const score=state.score+Number(p.ranks?.[role]||1);
        const k=mask|(1<<i);
        if(!next[k] || score>next[k].score){
          const picks=state.picks.slice(); picks[i]=p; next[k]={score,picks};
        }
      }
    }
    states=next;
  }
  const winner=states.reduce((a,b)=>b && b.score>a.score?b:a,states[0]);
  const starters=slots.map((s,i)=>({...s,player:winner.picks[i]}));
  const picked=new Set(starters.map(s=>s.player?.id));
  return {starters,bench:players.filter(p=>eligible(p,mode)&&!picked.has(p.id)),cantera:players.filter(p=>p.status==='cantera')};
}
