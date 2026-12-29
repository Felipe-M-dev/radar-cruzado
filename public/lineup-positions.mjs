import {lineupPositionsData} from './lineup-positions-data.mjs';
import {officialSportSource} from './competition.mjs';
import {chileDay} from './calendar.mjs';

const lines=['Ataque','Mediocampo','Mediocentro','Defensa','Portería'];
const sides=['izquierda','centro','derecha'];
// Zones describe the organizer's starting-lineup diagram, not player tracking.
export function initialZone(x,y){
 const row= y>=90?4:y>=80?3:y>=70?2:y>=60?1:0;
 const col=x<100/3?0:x>200/3?2:1;
 return {row,col,label:lines[row]+' · '+sides[col]};
}

export function verifiedInitialPositions(scope,playerId,source=lineupPositionsData){
 if(!scope.available||scope.preseason||String(scope.year)!==String(source.season)||
 !['all',source.competitionId].includes(scope.competition)||source.checkedOn>chileDay(scope.now))return null;
 const fixtures=scope.fixtures.filter(f=>f.competitionId===source.competitionId);
 if(fixtures.length!==8||scope.calendar?.coverage?.[source.competitionId]!=='complete')return null;
 const zones=new Map(),formations=new Map(),appearances=[];
 for(const fixture of fixtures){
  const item=source.matches?.[fixture.id],record=scope.records.get(fixture.id);
  const side=fixture.home==='uc'?'home':fixture.away==='uc'?'away':null;
  if(!item||!side||item.side!==side||!record||record.appearanceCoverage!=='complete'||
    !officialSportSource(item.source)||!record.sources.includes(item.source)||
    !/^[1-5](?:-[1-5]){2,4}$/.test(item.formation)||item.formation.split('-').reduce((a,b)=>a+Number(b),0)!==10)return null;
  const starters=record.players.filter(r=>r.starts===1);
  const entries=Object.entries(item.players||{}),points=new Set();
  if(starters.length!==11||entries.length!==11||starters.some(r=>!Object.hasOwn(item.players,r.playerId)))return null;
  for(const [id,p] of entries){
   if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>100||p.y<0||p.y>100)return null;
   const key=p.x+','+p.y;if(points.has(key))return null;points.add(key);
   if(id!==playerId)continue;
   const x=side==='home'?100-p.x:p.x,y=side==='home'?100-p.y:p.y;
   const z=initialZone(x,y),zoneKey=z.row*3+z.col;
   zones.set(zoneKey,{...z,count:(zones.get(zoneKey)?.count||0)+1});
   formations.set(item.formation,(formations.get(item.formation)||0)+1);
   appearances.push({fixtureId:fixture.id,date:fixture.date,source:item.source,formation:item.formation,zone:z.label});
  }
 }
 return {competition:'CONMEBOL Libertadores 2026',sample:fixtures.length,starts:appearances.length,
  zones:[...zones.values()].sort((a,b)=>b.count-a.count||a.row-b.row||a.col-b.col),
  formations:[...formations].sort((a,b)=>b[1]-a[1]),appearances};
}
