// Read-only audit of the staged normalized historical archive. No API calls.
import {readdirSync,readFileSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {adaptHistoricalDetail} from '../public/historical-archive.mjs';
import {tacticalPresentation} from '../public/tactical-lineups.mjs';
const root=resolve(process.argv[2]||'public/historical-data');
const details=join(root,'details');
console.log('Temporada | Equipos | Contrastadas gráficas | Líneas contrastadas | Cuadrícula fuente | Estimadas (sin crónica) | Agrupadas | Conflicto sin cancha | Sin cuadrícula | UC estimada | UC pendiente');
for(const y of readdirSync(details).filter(x=>/^20\d\d$/.test(x)).sort()){
 const fileRef=resolve('public/historical-positions',y+'.json');
 const reference=existsSync(fileRef)?JSON.parse(readFileSync(fileRef,'utf8')):null;
 const count={reviewed:0,provider:0,estimated:0,grouped:0,conflict:0,unavailable:0};let teams=0,uc=0,ucEstimated=0,sourceLines=0;
 for(const file of readdirSync(join(details,y)).filter(x=>/^\d+\.json$/.test(x))){
   const m=adaptHistoricalDetail(JSON.parse(readFileSync(join(details,y,file),'utf8')));
   for(const lineup of m.lineups){
     const {kind,sourceLines:reported,note,sources}=tacticalPresentation(lineup,m.id,{season:Number(y),reference,individualStats:m.individualStats});teams++;count[kind]++;if(kind==='estimated'&&(reported||(note&&sources.length)))sourceLines++;
     if(lineup.team===2994&&['grouped','conflict','unavailable'].includes(kind))uc++;
     if(lineup.team===2994&&kind==='estimated')ucEstimated++;
   }
 }
 console.log([y,teams,count.reviewed,sourceLines,count.provider,count.estimated-sourceLines,count.grouped,count.conflict,count.unavailable,ucEstimated,uc].join(' | '));
}
console.log('Cuadrícula fuente = compatible con controles básicos, no verificada contra fuentes externas.');
console.log('Líneas contrastadas = once y líneas según crónica; orden y bandas orientativos.');
console.log('Estimada = asignación según posiciones de referencia; no confirma ubicaciones ni bandas.');
console.log('UC pendiente incluye agrupaciones sin esquema y listas sin cuadrícula.');
