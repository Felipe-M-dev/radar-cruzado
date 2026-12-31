// Fixture-only reference data, never merged into season totals.
import {lineupAnnotations} from './match-lineup-reference.mjs';

export const individualGroups=Object.freeze({
 summary:{label:'Resumen',keys:['minutes','rating','goals','assists','shots','passes','passAccuracy','duelsWon']},
 attack:{label:'Ataque',keys:['goals','assists','shots','shotsOn','keyPasses','dribbles','dribblesWon','penaltiesScored','penaltiesMissed']},
 passing:{label:'Pases y duelos',keys:['passes','accuratePasses','passAccuracy','keyPasses','duels','duelsWon','duelAccuracy']},
 defense:{label:'Defensa',keys:['tackles','interceptions','blocks','duels','duelsWon','dribbledPast']},
 discipline:{label:'Disciplina',keys:['foulsDrawn','foulsCommitted','yellow','red']},
 goalkeeper:{label:'Portería',keys:['minutes','rating','saves','conceded','penaltiesSaved','passes','passAccuracy']}
});
export const individualLabels=Object.freeze({
 minutes:'Min.',rating:'Nota API',goals:'Goles (evt.)',assists:'Asist. (evt.)',shots:'Remates',shotsOn:'Al arco',
 passes:'Pases',accuratePasses:'Precisos',passAccuracy:'Precisión',keyPasses:'Pases clave',
 duels:'Duelos',duelsWon:'Ganados',duelAccuracy:'Duelos gan. %',dribbles:'Regates',dribblesWon:'Exitosos',
 penaltiesScored:'Penales conv.',penaltiesMissed:'Penales fall.',tackles:'Entradas',interceptions:'Intercepciones',
 blocks:'Bloqueos',dribbledPast:'Superado en regate',foulsDrawn:'Faltas recib.',foulsCommitted:'Faltas comet.',
 yellow:'Amarillas',red:'Rojas',saves:'Atajadas',conceded:'Goles recib.',penaltiesSaved:'Penales ataj.'
});
const ratio=(n,d)=>Number.isFinite(n)&&Number.isFinite(d)&&d>0&&n>=0&&n<=d?100*n/d:null;
export function matchPlayerPerformance(match,team,group='summary'){
 const lineup=match.lineups?.find(l=>l.team===team);
 const block=match.individualStats?.[team];
 const annotations=lineupAnnotations(match);
 const played=(lineup?.players??[]).filter(p=>p.played);
 const rows=played.map(p=>{
   const source=block?.players?.[p.id],metrics=source?.metrics??{};
   const events=annotations.get(team+':'+p.id)??[];
   return {...p,name:source?.name||p.name,position:source?.position||p.position,
     values:{...metrics,goals:events.filter(e=>e.kind==='goal').length,assists:events.filter(e=>e.kind==='assist').length,
       passAccuracy:ratio(metrics.accuratePasses,metrics.passes),duelAccuracy:ratio(metrics.duelsWon,metrics.duels)}};
 });
 return {available:!!block,total:rows.length,minutesKnown:rows.filter(p=>p.values.minutes!=null).length,
   ratingKnown:rows.filter(p=>p.values.rating!=null).length,unmatched:block?.unmatched??[],
   rows:group==='goalkeeper'?rows.filter(p=>p.position==='G'):rows};
}
export function individualText(value,key){
 if(value==null||!Number.isFinite(value))return '—';
 if(key==='rating')return value.toLocaleString('es-CL',{minimumFractionDigits:1,maximumFractionDigits:1});
 if(key==='passAccuracy'||key==='duelAccuracy')return value.toLocaleString('es-CL',{maximumFractionDigits:1})+'%';
 return String(value);
}
