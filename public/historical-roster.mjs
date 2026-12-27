import {historicalRosterData} from './historical-roster-data.mjs';
import {official} from './engine.mjs';
export const historicalGroups={POR:'Arqueros',DEF:'Defensas',MED:'Volantes',DEL:'Delanteros'};
export const historicalRosterFor=year=>historicalRosterData.seasons[String(year)]||null;
export const historicalPlayerFor=(year,id)=>historicalRosterFor(year)?.players.find(p=>p.id===id)||null;
export function seasonPlayers(year,livePlayers,role='all'){
 const archive=historicalRosterFor(year);
 return (archive?archive.players:livePlayers.filter(official)).filter(p=>role==='all'||p.roles.includes(role));
}
export function compareStatRows(a,b,order='name'){
 const name=()=>a.player.name.localeCompare(b.player.name,'es')||a.player.id.localeCompare(b.player.id);
 if(order==='name')return name();
 const x=a.stats.metrics[order],y=b.stats.metrics[order];
 const tier=m=>m?.status==='complete'||m?.status==='preseason'?0:m?.status==='partial'?1:2;
 return tier(x)-tier(y)||(y?.value??0)-(x?.value??0)||name();
}
