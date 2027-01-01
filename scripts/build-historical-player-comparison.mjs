// Regenerate the compact player comparison archive after rebuilding historical-search.
import {readFileSync,writeFileSync,renameSync,mkdirSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {buildComparisonArchive} from '../public/historical-player-comparison.mjs';
const root=resolve(process.argv[2]||'public/historical-data');
const read=p=>JSON.parse(readFileSync(join(root,p),'utf8'));
const years=read('index.json').seasons.map(x=>x.season),search=JSON.parse(readFileSync(resolve(process.argv[3]||'public/historical-search/index.json'),'utf8'));
const data=buildComparisonArchive(years.map(y=>read('seasons/'+y+'.json')),years.map(y=>read('seasons/'+y+'-players.json')),search);
const out=resolve('public/historical-player-comparison/index.json'),tmp=out+'.tmp';
mkdirSync(resolve('public/historical-player-comparison'),{recursive:true});
try{writeFileSync(tmp,JSON.stringify(data)+'\n');renameSync(tmp,out)}finally{rmSync(tmp,{force:true})}
const rows=data.players.flatMap(p=>p.rows);
console.log(JSON.stringify({players:data.players.length,statsRows:rows.filter(r=>r.kind==='stats').length,excludedStats:rows.filter(r=>r.kind==='stats'&&r.review).length,missingPlayerRows:rows.filter(r=>r.kind==='missing').length,possibleTeamGaps:rows.filter(r=>r.kind==='gap').length,bytes:Buffer.byteLength(JSON.stringify(data))},null,2));
