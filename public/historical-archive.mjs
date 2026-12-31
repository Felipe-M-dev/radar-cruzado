// V10.2: local normalized archive. No live provider requests.
export const UC=2994, LEAGUE=265;
const positive=id=>Number.isSafeInteger(id)&&id>0;
const validYear=y=>Number.isInteger(y)&&y>=2018&&y<=2026;
export const display=v=>v==null?'—':String(v);
export const stat=(m,g,k)=>m?.[g]?.[k]??null;
export function archivePath(type,year,id){
  if(['index','catalog'].includes(type))return type+'.json';
  if(type==='profile'&&positive(id))return 'profiles/'+String(id%32).padStart(2,'0')+'.json';
  if(!validYear(year))throw Error('Temporada no válida');
  if(type==='positionReference')return 'historical-positions/'+year+'.json';
  if(type==='season')return 'seasons/'+year+'.json';
  if(type==='players')return 'seasons/'+year+'-players.json';
  if(type==='detail'&&positive(id))return 'details/'+year+'/'+id+'.json';
  throw Error('Ruta no válida');
}
export function createArchiveLoader(fetcher=(...a)=>fetch(...a)){
  const cache=new Map();
  return async(type,year,id)=>{
    const path=archivePath(type,year,id);
    if(!cache.has(path)){
      const promise=Promise.resolve().then(()=>fetcher(type==='positionReference'?path:'historical-data/'+path)).then(async r=>{
        if(!r.ok)throw Error('HTTP '+r.status);
        const d=await r.json();
        if(d.schemaVersion!==1||(['season','players','positionReference'].includes(type)&&d.season!==year)||
          (type==='detail'&&(d.match?.id!==id||d.match?.season!==year)))throw Error('Archivo incompatible');
        return d;
      }).catch(e=>{cache.delete(path);throw e});
      cache.set(path,promise);
    }
    return cache.get(path);
  };
}
export function selectFixtures(fixtures,team='2994',competition='all'){
 return fixtures.filter(m=>(team==='all'||m.home===Number(team)||m.away===Number(team))&&(competition==='all'||m.competition===Number(competition)));
}
export const standingsMessages={
 reconciled:'Tabla del proveedor conciliada con resultados listados (PJ, PG, PE, PP, GF y GC); puntos y criterios no certificados.',
 review:'Tabla del proveedor con diferencias respecto a los resultados listados. No se presenta como clasificación oficial.',
 'partial-snapshot':'Tabla parcial del proveedor; no corresponde a la clasificación final de esta temporada.',
 unavailable:'Tabla no informada.'
};
const teamKeys={'Total Shots':'shots','Shots on Goal':'shotsOn','Ball Possession':'possession','Total passes':'passes','Passes accurate':'accuratePasses','Corner Kicks':'corners','Fouls':'fouls','Goalkeeper Saves':'saves','Offsides':'offsides','Shots off Goal':'shotsOff','Blocked Shots':'shotsBlocked','Shots insidebox':'shotsInside','Shots outsidebox':'shotsOutside','Passes %':'passAccuracy','Yellow Cards':'yellowCards','Red Cards':'redCards','expected_goals':'expectedGoals'};
const playerKeys={minutes:['games','minutes'],rating:['games','rating'],goals:['goals','total'],assists:['goals','assists'],conceded:['goals','conceded'],saves:['goals','saves'],shots:['shots','total'],shotsOn:['shots','on'],passes:['passes','total'],accuratePasses:['passes','accuracy'],keyPasses:['passes','key'],tackles:['tackles','total'],blocks:['tackles','blocks'],interceptions:['tackles','interceptions'],duels:['duels','total'],duelsWon:['duels','won'],dribbles:['dribbles','attempts'],dribblesWon:['dribbles','success'],dribbledPast:['dribbles','past'],foulsDrawn:['fouls','drawn'],foulsCommitted:['fouls','committed'],yellow:['cards','yellow'],red:['cards','red'],penaltiesScored:['penalty','scored'],penaltiesMissed:['penalty','missed'],penaltiesSaved:['penalty','saved']};
function number(v){
 if(typeof v==='string'&&/^\d+(?:\.\d+)?%?$/.test(v))v=Number(v.replace('%',''));
 return typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
}
export function adaptHistoricalDetail(d){
 const m=d.match, teams=[m.home,m.away];
 const events=d.events.map(e=>({team:e.team?.id,minute:e.time?.elapsed??null,extra:e.time?.extra??null,type:e.type,detail:e.detail,player:e.player?.name,other:e.assist?.name,playerId:positive(e.player?.id)?e.player.id:null,otherId:positive(e.assist?.id)?e.assist.id:null}));
 const lineups=d.lineups.filter(l=>teams.includes(l.team)).map(l=>({team:l.team,coach:l.coach?.name,formation:l.formation,players:[...l.startXI,...l.substitutes].map((p,i)=>({...p,id:positive(p.id)?p.id:'unknown-'+i,position:p.pos,started:i<l.startXI.length,played:i<l.startXI.length||(positive(p.id)&&events.some(e=>e.team===l.team&&e.type==='subst'&&e.otherId===p.id))}))}));
 const teamStats={};
 for(const b of d.teamStatistics){
   const metrics={};
   for(const [label,key] of Object.entries(teamKeys)){
     const rows=b.statistics.filter(s=>s.type===label);
     metrics[key]=rows.length===1?number(rows[0].value):null;
   }
   if(teams.includes(b.team))teamStats[b.team]=metrics;
 }
 const individualStats={};
 for(const b of d.playerStatistics){
   if(!teams.includes(b.team))continue;
   const players={},unmatched=[],roster=lineups.find(l=>l.team===b.team)?.players??[];
   for(const p of b.players){
     const id=p.player?.id,s=p.statistics[0];
     if(!positive(id)||p.statistics.length!==1||roster.filter(r=>r.id===id).length!==1||b.players.filter(r=>r.player?.id===id).length!==1){
       unmatched.push({name:p.player?.name||'Sin nombre',sourceStatsId:id??'—'});continue;
     }
     players[id]={name:p.player.name,position:s?.games?.position,metrics:Object.fromEntries(Object.entries(playerKeys).map(([k,[g,f]])=>[k,number(stat(s,g,f))]))};
   }
   individualStats[b.team]={players,unmatched};
 }
 return {id:m.id,fixture:{...m,hg:m.goals?.home,ag:m.goals?.away,penalties:m.score?.penalty?.home!=null&&m.score?.penalty?.away!=null?[m.score.penalty.home,m.score.penalty.away]:null},venue:m.venue,lineups,events,teamStats,individualStats};
}
