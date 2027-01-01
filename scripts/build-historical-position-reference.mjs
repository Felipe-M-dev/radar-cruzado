// Build a derived, offline positional reference separate from the normalized
// archive and its verified manifest. No calls to API-Football.
import {readFileSync,readdirSync,mkdirSync,writeFileSync,renameSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {adaptHistoricalDetail} from '../public/historical-archive.mjs';
import {tacticalPresentation} from '../public/tactical-lineups.mjs';
import {formationSlots,normalizeRole} from '../public/historical-position-model.mjs';
const source=resolve(process.argv[2]||'public/historical-data');
const destination=resolve('public/historical-positions');
const read=f=>JSON.parse(readFileSync(join(source,f),'utf8'));
const profiles={};
for(const f of readdirSync(join(source,'profiles')).filter(f=>/^\d\d\.json$/.test(f))){
 for(const p of read('profiles/'+f).players){const r=normalizeRole(p.profile?.position);if(r)profiles[p.id]=r}
}
mkdirSync(destination,{recursive:true});
const outputs=new Map();
for(const year of read('index.json').seasons.map(s=>s.season)){
 const teams={},seasonProfiles={},roles={},matchRoles={};
 const entry=(team,id)=>((teams[team]??={})[id]??={zones:{}});
 const addProfile=id=>{if(profiles[id])seasonProfiles[id]=profiles[id]};
 for(const r of read('seasons/'+year+'-players.json').rows){
   addProfile(r.player);
   if(!r.variants.length)continue;
   const candidates=[...new Set(r.variants.map(v=>normalizeRole(v.metrics?.games?.position)))];
   if(candidates.length!==1||!candidates[0])continue;
   const count=(roles[r.team]??={})[r.player]??={};
   count[candidates[0]]=(count[candidates[0]]??0)+1;
   entry(r.team,r.player);
 }
 for(const [team,players] of Object.entries(roles))for(const [id,counts] of Object.entries(players)){
   const ordered=Object.entries(counts).sort((a,b)=>b[1]-a[1]);
   if(ordered.length===1||ordered[0][1]>ordered[1][1])entry(team,id).role=ordered[0][0];
 }
 let accepted=0;
 for(const f of readdirSync(join(source,'details',String(year))).filter(f=>/^\d+\.json$/.test(f))){
   const d=adaptHistoricalDetail(read('details/'+year+'/'+f));
   for(const lineup of d.lineups){
     for(const p of lineup.players)if(Number.isSafeInteger(p.id)&&p.id>0){
       addProfile(p.id);
       // Only a uniquely linked individual statistics row, keyed by exact team and ID.
       const role=normalizeRole(d.individualStats?.[lineup.team]?.players?.[p.id]?.position);
       if(role){const counts=(matchRoles[lineup.team]??={})[p.id]??={};counts[role]=(counts[role]??0)+1;entry(lineup.team,p.id)}
     }
     const p=tacticalPresentation(lineup,d.id),slots=formationSlots(lineup.formation);
     // Early API coordinates are systemically unreliable. Only reviewed
     // positions or compatible grids from 2023 onwards inform lateral zones.
     if(!slots||!(p.kind==='reviewed'||(year>=2023&&p.kind==='provider')))continue;
     accepted++;
     for(const slot of slots){
       const player=p.rows[slot.row]?.[slot.col];if(!player)continue;
       const z=entry(lineup.team,player.id).zones,key=slot.zone+':'+Math.round(slot.x*100);
       z[key]=(z[key]??0)+1;
     }
   }
 }
 // If season rows did not settle a role, use repeated match-specific role
 // observations. Do not silently use a one-off or mixed position as a primary role.
 for(const [team,players] of Object.entries(matchRoles))for(const [id,counts] of Object.entries(players)){
   const sorted=Object.entries(counts).sort((a,b)=>b[1]-a[1]),total=sorted.reduce((n,[,count])=>n+count,0),r=entry(team,id);
   if(!r.role&&sorted[0][1]>=2&&sorted[0][1]/total>=.75)r.role=sorted[0][0];
 }
 const output={schemaVersion:1,season:year,profiles:seasonProfiles,seasonTeams:{[year]:teams},acceptedLineups:accepted};
 outputs.set(year,output);
}
 // Reuse observed zones in 2023+ for the SAME team and player, within two
 // seasons, only when earlier season evidence is unavailable. These are soft
 // priors, not a historical location or a verified habitual position.
 for(const [year,output] of outputs){
   if(year<=2022)for(const [team,players] of Object.entries(output.seasonTeams[year]))for(const [id,r] of Object.entries(players)){
     if(Object.keys(r.zones).length)continue;
     const nearby={};
     for(const [other,o] of outputs)if(other>=2023&&Math.abs(other-year)<=2){
       for(const [zone,n] of Object.entries(o.seasonTeams[other]?.[team]?.[id]?.zones??{}))nearby[zone]=(nearby[zone]??0)+n;
     }
     if(Object.values(nearby).reduce((n,v)=>n+v,0)>=5)r.nearbyZones=nearby;
   }
 const file=join(destination,year+'.json'),temp=file+'.tmp';
 try{writeFileSync(temp,JSON.stringify(output)+'\n');renameSync(temp,file)}finally{rmSync(temp,{force:true})}
 console.log(year+' · '+Object.keys(output.profiles).length+' perfiles · '+output.acceptedLineups+' alineaciones de referencia · '+Buffer.byteLength(JSON.stringify(output))+' bytes');
}
