// Derive a search index from the local normalized archive; no API calls.
import {readFileSync,writeFileSync,renameSync,mkdirSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {buildHistoricalSearch} from '../public/historical-search.mjs';
const root=resolve(process.argv[2]||'public/historical-data');
const read=p=>JSON.parse(readFileSync(join(root,p),'utf8'));
const index=read('index.json'),years=index.seasons.map(x=>x.season);
const profiles=Array.from({length:index.profileBuckets},(_,i)=>read('profiles/'+String(i).padStart(2,'0')+'.json').players).flat();
const data=buildHistoricalSearch(years.map(y=>read('seasons/'+y+'.json')),years.map(y=>read('seasons/'+y+'-players.json')),read('catalog.json'),profiles,m=>{try{return read('details/'+m.season+'/'+m.id+'.json')}catch{return null}});
const output=resolve('public/historical-search/index.json'),tmp=output+'.tmp';
mkdirSync(resolve('public/historical-search'),{recursive:true});
try{writeFileSync(tmp,JSON.stringify(data)+'\n');renameSync(tmp,output)}finally{rmSync(tmp,{force:true})}
console.log(JSON.stringify({players:data.players.length,matches:data.matches.length,...data.coverage,bytes:Buffer.byteLength(JSON.stringify(data))},null,2));
