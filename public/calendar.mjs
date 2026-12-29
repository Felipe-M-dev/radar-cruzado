const ISO_DAY=/^\d{4}-\d{2}-\d{2}$/;
const ISO_UTC=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
export function validDay(value){
 return typeof value==='string'&&ISO_DAY.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
}
export function validKickoff(value){
 return typeof value==='string'&&ISO_UTC.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().replace('.000','')===value;
}
export function chileDay(time){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(time);
 const get=type=>parts.find(p=>p.type===type).value;
 return get('year')+'-'+get('month')+'-'+get('day');
}
export const localDayLabel=day=>new Intl.DateTimeFormat('es-CL',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'));
export function fixtureDateLabel(match){
 if(!match)return 'Fecha y hora por confirmar';
 if(['scheduled','played'].includes(match.status||'scheduled')&&validKickoff(match.kickoff)){
  const d=new Date(match.kickoff),tz='America/Santiago';
  return new Intl.DateTimeFormat('es-CL',{day:'numeric',month:'long',year:'numeric',timeZone:tz}).format(d)+' · '+new Intl.DateTimeFormat('es-CL',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:tz}).format(d)+' h';
 }
 if(match.status==='date_only'&&validDay(match.date))return localDayLabel(match.date)+' · hora por confirmar';
 if(match.status==='played'&&validDay(match.date))return localDayLabel(match.date);
 if(match.status==='weekend'&&validDay(match.date))return 'Fin de semana del '+localDayLabel(match.date)+' · día y horario por confirmar';
 return match.status==='postponed'?'Reprogramación pendiente':'Fecha y hora por confirmar';
}
function validSource(value){
 try{const u=new URL(value);return u.protocol==='https:'&&Boolean(u.hostname)&&!u.username&&!u.password}catch{return false}
}
function playable(match,teams){
 return !!match&&Object.hasOwn(teams,match.home)&&Object.hasOwn(teams,match.away)&&match.home!==match.away&&[match.home,match.away].includes('uc')&&typeof match.competition==='string'&&match.competition.trim()&&validSource(match.source);
}
function orderKey(match){
 return match.status==='date_only'||match.status==='weekend'?match.date+'T00:00:00':chileDay(Date.parse(match.kickoff))+'T'+new Intl.DateTimeFormat('en-GB',{timeZone:'America/Santiago',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(Date.parse(match.kickoff));
}
export function futureFixtures(data,now=Date.now()){
 const matches=Array.isArray(data.fixtures)?data.fixtures:data.nextMatch?[data.nextMatch]:[];
 const teams=data.teams||{};
 const today=chileDay(now);
 return matches.filter(m=>{
  if(!playable(m,teams))return false;
  const status=m.status||'scheduled';
  if(status==='scheduled')return validKickoff(m.kickoff)&&Date.parse(m.kickoff)>now;
  if(status==='date_only'||status==='weekend')return validDay(m.date)&&m.date>=today;
  return false;
 }).sort((a,b)=>orderKey(a).localeCompare(orderKey(b))||(a.id||'').localeCompare(b.id||''))
 .map(m=>({...m,homeTeam:teams[m.home],awayTeam:teams[m.away]}));
}
export function undatedFixtures(data){
 const teams=data.teams||{};
 return (data.fixtures||[]).filter(m=>playable(m,teams)&&['undated','postponed'].includes(m.status))
 .map(m=>({...m,homeTeam:teams[m.home],awayTeam:teams[m.away]}));
}
export function coverageNote(coverage={},year=2027){
 const national=['liga-primera','copa-chile','copa-liga',...(Object.hasOwn(coverage,'supercopa')?['supercopa']:[])];
 if(national.every(id=>coverage[id]==='pending'))return 'Próximo encuentro conocido. La programación nacional '+year+' aún no está incorporada y puede incluir partidos anteriores.';
 if(national.some(id=>coverage[id]!=='complete')||coverage.sudamericana!=='complete')return 'Calendario parcial: podrían faltar partidos o programaciones definitivas.';
 return 'Calendario publicado hasta la última revisión de fuentes; sujeto a reprogramaciones.';
}
