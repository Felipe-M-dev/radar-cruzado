// Generate a small, derived UC-only index. Reads the archived fixtures and
// details, never calls a provider or rewrites historical-data.
import {readFileSync,writeFileSync,renameSync,mkdirSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {buildRecordsArchive,historicalRecords} from '../public/historical-records.mjs';
const root=resolve(process.argv[2]||'public/historical-data');
const read=p=>JSON.parse(readFileSync(join(root,p),'utf8'));
const years=read('index.json').seasons.map(s=>s.season);
const data=buildRecordsArchive(years.map(y=>read('seasons/'+y+'.json')),m=>{
 try{return read('details/'+m.season+'/'+m.id+'.json')}catch{return null}
});
const output=resolve('public/historical-records/index.json'),tmp=output+'.tmp';
mkdirSync(resolve('public/historical-records'),{recursive:true});
try{writeFileSync(tmp,JSON.stringify(data)+'\n');renameSync(tmp,output)}finally{rmSync(tmp,{force:true})}
const r=historicalRecords(data,{competition:'all'});
console.log(JSON.stringify({fixtures:data.records.length,completed:r.balance.played,conflicts:data.conflicts.length,players:r.players.length,...r.metrics,bytes:Buffer.byteLength(JSON.stringify(data))},null,2));
