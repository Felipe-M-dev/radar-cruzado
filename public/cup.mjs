import {cupData} from './cup-data.mjs';
import {officialSportSource,validResult,validStandingTable,playedDay,standingsFor} from './competition.mjs';

const labels={semifinal:'Semifinales',round16:'Octavos de final',playoff:'Playoff de octavos',transfer:'Playoff Sudamericana',eliminated:'Eliminado'};
export const cupZoneLabels=Object.freeze({advance:'Clasificación directa',playoff:'Playoff de octavos',transfer:'Playoff Sudamericana',eliminated:'Eliminado'});
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
const aliases={preliminary:['primera fase','fase preliminar','fase previa','fase 1'],phase2:['fase 2','segunda fase','fase 02'],phase3:['fase 3','tercera fase','fase 03'],groups:['fase de grupos','grupos'],playoff:['playoff de octavos de final','playoffs de octavos de final','playoff de octavos','playoffs','playoff','play off'],round16:['octavos de final','octavos'],quarter:['cuartos de final','cuartos'],semi:['semifinal','semifinales'],final:['final']};
export function cupFormat(data,id){return cupData[String(data?.season)]?.[id]||null}
function phaseParts(m){return String(m.phase||'').split('·').map(norm)}
function phaseMatches(m,phase){return (aliases[phase.id]||[norm(phase.label)]).includes(phaseParts(m)[0])}
function knownFixtures(data,id,phase){
 return (data.fixtures||[]).filter(m=>m.competitionId===id&&phaseMatches(m,phase)&&[m.home,m.away].includes('uc')&&m.home!==m.away&&Object.hasOwn(data.teams,m.home)&&Object.hasOwn(data.teams,m.away)&&officialSportSource(m.source));
}
export function groupOutcome(data,id,table,now=Date.now()){
 const f=cupFormat(data,id),g=f?.group;
 if(!g||!validStandingTable(table,data,now)||table.coverage!=='complete'||!/^grupo\s+[^·]+·\s*clasificacion final$/i.test(norm(table.phase))||table.rows.length!==g.ranks.length||table.rows.some(r=>r.played!==g.games))return null;
 return Object.fromEntries(table.rows.map(r=>{
  const target=g.ranks[r.rank-1];
  return [r.team,{zone:['playoff','transfer','eliminated'].includes(target)?target:'advance',target,label:labels[target]}];
 }));
}
function legNumber(m){const p=phaseParts(m)[1];return p==='ida'?1:p==='vuelta'?2:null}
export function seriesFor(data,id,phase,now=Date.now()){
 if(![1,2].includes(phase.legs))return [];
 const grouped=new Map();
 for(const m of knownFixtures(data,id,phase)){
  const rival=m.home==='uc'?m.away:m.home;
  if(!grouped.has(rival))grouped.set(rival,[]);
  grouped.get(rival).push(m);
 }
 return [...grouped].map(([rival,raw])=>{
  const fixtures=raw.slice().sort((a,b)=>(legNumber(a)||0)-(legNumber(b)||0)||String(a.kickoff||a.date).localeCompare(String(b.kickoff||b.date)));
  const valid=fixtures.filter(m=>validResult(m,data,now));
  const out={rival,fixtures,expected:phase.legs,verified:valid.length,aggregate:null,penalties:null,winner:null,status:'pending'};
  if(new Set(fixtures.map(m=>m.id)).size!==fixtures.length||grouped.size!==1||fixtures.length>phase.legs||
   (phase.legs===1&&legNumber(fixtures[0])!==null)||
   (phase.legs===2&&(fixtures.some(m=>legNumber(m)===null)||new Set(fixtures.map(legNumber)).size!==fixtures.length||
    (fixtures.length===2&&(fixtures[0].home!==fixtures[1].away||fixtures[0].away!==fixtures[1].home)))))return {...out,status:'incomplete'};
  if(!valid.length)return fixtures.length===phase.legs?out:{...out,status:'incomplete'};
  let uc=0,other=0;for(const m of valid){const home=m.home==='uc';uc+=home?m.result.homeGoals:m.result.awayGoals;other+=home?m.result.awayGoals:m.result.homeGoals}
  out.aggregate=[uc,other];out.status='partial';
  if(valid.length!==phase.legs)return fixtures.length===phase.legs?out:{...out,status:'incomplete'};
  if(phase.legs===2&&playedDay(fixtures[0])>=playedDay(fixtures[1]))return {...out,status:'incomplete'};
  const last=fixtures.at(-1),r=last.result;
  if(fixtures.slice(0,-1).some(m=>m.result.homePenalties!==null)||((r.homePenalties!==null)!==(uc===other)))return {...out,status:'incomplete'};
  if(uc===other){
   out.penalties=last.home==='uc'?[r.homePenalties,r.awayPenalties]:[r.awayPenalties,r.homePenalties];
   out.winner=out.penalties[0]>out.penalties[1]?'uc':rival;
  }else out.winner=uc>other?'uc':rival;
  out.status='decided';return out;
 });
}
export function cupJourney(data,id,now=Date.now()){
 const format=cupFormat(data,id);if(!format)return null;
 const tables=standingsFor(data,id,now).tables;
 let blocked=false,skipPlayoff=false,nextQualified=null;
 const phases=format.phases.map((phase,index)=>{
  const fixtures=knownFixtures(data,id,phase),series=seriesFor(data,id,phase,now);
  const group=phase.legs===0?tables.map(t=>({table:t,zones:groupOutcome(data,id,t,now)})).find(t=>t.zones?.uc):null;
  let status=fixtures.length?'registered':'conditional';
  if(!fixtures.length&&blocked)status='not_played';
  else if(!fixtures.length&&nextQualified===phase.id)status='qualified_pending';
  else if(!fixtures.length&&format.phases.slice(index+1).some(p=>knownFixtures(data,id,p).length))status='not_registered';
  if(phase.id==='playoff'&&skipPlayoff&&!fixtures.length)status='bypassed';
  if(group){const outcome=group.zones.uc;status=outcome.target==='transfer'?'transferred':outcome.target==='eliminated'?'eliminated':'advanced';blocked=['eliminated','transferred'].includes(status);skipPlayoff=outcome.target==='round16';nextQualified=outcome.target==='semifinal'?'semi':outcome.target}
  const decided=series.length===1&&series[0].status==='decided'?series[0]:null;
  if(decided){status=decided.winner==='uc'?(phase.id==='final'?'champion':'advanced'):(phase.id==='final'?'runner_up':id==='libertadores'&&phase.id==='phase3'?'transferred':'eliminated');blocked=decided.winner!=='uc';nextQualified=blocked?null:format.phases[index+1]?.id}
  return {...phase,fixtures,series,group,status};
 });
 return {source:format.source,phases};
}
