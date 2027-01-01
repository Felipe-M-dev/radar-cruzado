/* Offline exact-ID media comparison. Does not fetch or publish images. */
import {readFileSync,writeFileSync,existsSync,renameSync,realpathSync} from 'node:fs';
import {resolve,dirname,join,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {matchPortraitFor} from '../public/match-lineup-reference.mjs';
import {referenceClub} from '../public/api-football-ui.mjs';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const competitionIds={265:'liga-primera',267:'copa-chile',11:'sudamericana',13:'libertadores',527:'supercopa',1220:'copa-liga'};
// Exact IDs from the 2018–2026 archive, matched to existing named crest assets.
const extraClubIds={135:'cruzeiro',450:'estudiantes',451:'boca-juniors',1152:'barcelona-sc',2324:'universidad-de-concepcion',2341:'la-serena',5635:'deportes-concepcion',16730:'deportes-limache'};
export function classifyMedia(report,{portrait=matchPortraitFor,club=referenceClub,exists=p=>existsSync(resolve(ROOT,'public',p))}={}){
 if(report?.schemaVersion!==1||report.provider!=='API-Football'||!report.inventory)throw Error('Informe incompatible');
 const result={};
 for(const kind of ['players','teams','leagues']){
  const rows=report.inventory[kind],seen=new Set();
  if(!Array.isArray(rows))throw Error('Inventario incompleto');
  result[kind]=rows.map(row=>{
   if(!Number.isSafeInteger(row.id)||row.id<=0||seen.has(row.id))throw Error('ID inválido o duplicado: '+row.id);
   seen.add(row.id);
   const local=kind==='players'?portrait(row.id)?.photo?.photo:kind==='teams'?(club(row.id)?.team?.crest||(Object.hasOwn(extraClubIds,row.id)?'crests/'+extraClubIds[row.id]+'.png':null)):
     Object.hasOwn(competitionIds,row.id)?'competitions/'+competitionIds[row.id]+'.png':null;
   const reviewed=typeof local==='string'&&/^(players|crests|competitions)\/[a-zA-Z0-9/_-]+\.(webp|png|jpg|svg)$/.test(local)&&exists(local);
   // Reconstruct candidate URL from exact verified positive ID. Never trust
   // arbitrary URLs in raw input or associate by name.
   return {...row,candidate:'https://media.api-sports.io/football/'+kind+'/'+row.id+'.png',
      local:reviewed?local:null,state:reviewed?'local-reference':'pending-review'};
  });
 }
 return {schemaVersion:1,provider:'API-Football',note:'Las imágenes candidatas no se han descargado ni verificado. Revisar identidad, disponibilidad, año y derechos de terceros.',inventory:result};
}
export function main(path){
 if(!path)throw Error('Uso: node scripts/api-football-media-inventory.mjs RUTA/report.json');
 const input=realpathSync(resolve(path)),dir=dirname(input),rel=relative(ROOT,dir);
 if(rel===''||(!rel.startsWith('..')&&!isAbsolute(rel)))throw Error('El informe debe estar fuera del repositorio');
 const result=classifyMedia(JSON.parse(readFileSync(input,'utf8')));
 const output=join(dir,'media-inventory.json'),tmp=join(dir,'.media-'+randomUUID()+'.tmp');
 writeFileSync(tmp,JSON.stringify(result,null,2)+'\n',{flag:'wx'});renameSync(tmp,output);
 for(const [kind,rows] of Object.entries(result.inventory)){
  const n=rows.filter(r=>r.state==='local-reference').length;
  console.log(kind+': '+n+'/'+rows.length+' referencias locales; '+(rows.length-n)+' candidatos pendientes de revisión');
 }
 console.log('Inventario:',output);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{main(process.argv[2])}catch(e){console.error(e.message);process.exitCode=1;}
}
