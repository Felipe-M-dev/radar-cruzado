// A display correction is scoped to an exact fixture and team, never to a
// player's habitual position. Provider data stays untouched.
import {tacticalRows} from './api-match-details.mjs';
import {estimateFormation,formationSlots,groupByReferenceRole} from './historical-position-model.mjs';

import {historicalReportedLineups} from './historical-lineup-sources.mjs';
import {rolesFor,specificCost} from './historical-specific-positions.mjs';
// Starting elevens and tactical lines are corroborated by contemporary reports.
// Exact bands / order within a line are still estimates, not verified coordinates.
const contextual={
 81671:{
  2994:{
   formation:'4-3-3',rows:[[11346],[11732,11353,11365,11356],[11366,11359,11364],[11360,11435,11367]],
   sources:[{label:'Cooperativa · once y líneas del clásico',url:'https://cooperativa.cl/noticias/deportes/futbol/campeonato-nacional/marcador-virtual-universidad-catolica-vs-universidad-de-chile/2018-05-13/072631.html'},{label:'Cooperativa · laterales',url:'https://www.cooperativa.cl/noticias/deportes/futbol/universidad-catolica/la-formacion-que-probo-benat-san-jose-pensando-en-el-clasico-con-la-u/2018-05-10/214434.html'}]
  },
  2323:{
   formation:'4-4-2',rows:[[11818],[11825,10344,11473,11763],[51578,35854,11456,10239],[11651,11839]],
   sources:[{label:'Cooperativa · posiciones del clásico',url:'https://instagram.cooperativa.cl/noticias/deportes/futbol/campeonato-nacional/con-cambios-obligados-la-formacion-que-usara-u-de-chile-ante-la-uc/2018-05-13/105515.html'}]
  }
 }
};
const reviewed={
  81679:{
    2994:{
      formation:'4-3-3',
      // Exact graphical reference for the encounter; starting XI also checked
      // against the contemporary match report. No identity alias inferred.
      rows:[[11346],[11356,11353,11365,11354],[11366,11359,11364],[11373,11360,11367]],
      sources:[{label:'Cooperativa · once inicial del encuentro',url:'https://www.cooperativa.cl/noticias/deportes/futbol/campeonato-nacional/marcador-virtual-universidad-catolica-vs-huachipato/2018-05-05/161558.html'}],
      note:'Ubicaciones según referencia gráfica del encuentro; once contrastado.'
    }
  },
  81540:{
    2994:{
      formation:'4-2-3-1',
      // From goalkeeper towards attack; each line shown left to right
      // from the viewpoint of a team attacking towards the top of the pitch.
      rows:[[11346],[11732,11365,11353,11356],[11359,11371],[11435,11360,11364],[11376]],
      sources:[
        {label:'FootballCritic · ficha del partido',url:'https://www.footballcritic.com/primera-division-cd-universidad-catolica-ohiggins-fc/match-stats/1343598'},
        {label:'BioBioChile · previa del 23-11-2018',url:'https://www.biobiochile.cl/noticias/deportes/futbol/universidad-catolica/2018/11/23/voboril-salio-al-paso-de-las-criticas-de-maf-a-san-jose-creo-que-lo-mal-interpreto.shtml'}
      ]
    },
    2320:{
      formation:'4-1-4-1',
      rows:[[11467],[11472,11481,11470,9434],[11471],[11493,11480,11832,9252],[6130]],
      sources:[{label:'FootballCritic · ficha del partido',url:'https://www.footballcritic.com/primera-division-cd-universidad-catolica-ohiggins-fc/match-stats/1343598'}]
    }
  }
};
const pos=p=>p.position;
const validId=id=>Number.isSafeInteger(id)&&id>0;
function startersOf(lineup){
 const starters=lineup?.players?.filter(p=>p.started)??[];
 return starters.length===11&&starters.every(p=>validId(p.id))&&new Set(starters.map(p=>p.id)).size===11?starters:null;
}
function reviewedRows(lineup,fixtureId,starters,entries=reviewed){
 const entry=entries[fixtureId]?.[lineup.team];
 if(!entry)return null;
 const ids=entry.rows.flat(),map=new Map(starters.map(p=>[p.id,p]));
 const expected=formationSlots(entry.formation);
 if(!expected||entry.rows.some((row,i)=>row.length!==expected.filter(s=>s.row===i).length)||(!entry.allowFormationChange&&entry.formation!==lineup.formation)||ids.length!==11||new Set(ids).size!==11||ids.some(id=>!map.has(id)))return null;
 return {rows:entry.rows.map(row=>row.map(id=>map.get(id))),kind:'reviewed',formation:entry.formation,sources:entry.sources,note:entry.note};
}
// Flags obvious contradictions, not legitimate single-role tactical variations.
// D may be an advanced wingback; a midfielder may cover a defensive slot.
export function gridConflict(rows){
 if(!rows)return false;
 const front=rows.at(-1),back=rows[1],advanced=rows.slice(2).flat();
 return rows[0].length!==1||(['D','M','F'].includes(pos(rows[0][0])))||rows.slice(1).flat().some(p=>pos(p)==='G')||
   front.some(p=>pos(p)==='D')||back.some(p=>pos(p)==='F')||
   (back.some(p=>pos(p)==='M')&&advanced.some(p=>pos(p)==='D'));
}
function specificGridConflict(lineup,rows,context){
 const slots=formationSlots(lineup.formation);
 if(!slots||!context?.season)return false;
 // The broad grid can appear valid when a midfielder is playing as a
 // full-back or a striker is out wide. Only flag strong scoped alternatives.
 return slots.some(s=>{
   const p=rows[s.row]?.[s.col],roles=rolesFor(context.season,lineup.team,p?.id);
   if(!roles.length)return false;
   return specificCost(roles,s)-Math.min(...slots.map(x=>specificCost(roles,x)))>=7;
 });
}
export function tacticalPresentation(lineup,fixtureId,context){
 const starters=startersOf(lineup);
 if(!starters)return {rows:null,kind:'unavailable',sources:[]};
 const verified=reviewedRows(lineup,fixtureId,starters);
 if(verified)return verified;
 const contrasted=contextual[fixtureId]?.[lineup.team]&&reviewedRows(lineup,fixtureId,starters,contextual);
 if(contrasted)return {...contrasted,kind:'estimated',roleCoverage:11,note:'Once y líneas contrastados; orden dentro de cada línea orientativo.'};
 const fromReport=reviewedRows(lineup,fixtureId,starters,historicalReportedLineups);
 if(fromReport)return {...fromReport,kind:'estimated',roleCoverage:11,sourceLines:true,note:'Once y líneas contrastados con crónica; distribución y bandas orientativas.'+(lineup.formation!==fromReport.formation?' Esquema según la fuente citada.':'')};
 const rows=tacticalRows(lineup),early=Number.isInteger(context?.season)&&context.season<=2022;
 // Early grids are not reliable even when the broad role counts happen to fit.
 if(!early&&rows&&!gridConflict(rows)&&!specificGridConflict(lineup,rows,context))return {rows,kind:'provider',sources:[]};
 if(context){const estimate=estimateFormation(lineup,context);if(estimate)return {...estimate,formation:lineup.formation,earlyGrid:early};}
 if(context){const groups=groupByReferenceRole(lineup,context);if(groups)return {rows:groups,kind:'grouped',sources:[],referenceGroups:true};}
 if(!rows)return {rows:null,kind:'unavailable',sources:[]};
 // Never redistribute to exact DM/AM/wing positions without corroboration.
 // The alternative shows only provider role groups, alphabetically in each.
 const groups=['G','D','M','F'].map(role=>starters.filter(p=>pos(p)===role).sort((a,b)=>a.name.localeCompare(b.name,'es')||a.id-b.id));
 if(groups[0].length!==1||groups.some(g=>g.length>5)||groups.flat().length!==11)return {rows:null,kind:'conflict',sources:[]};
 return {rows:groups.filter(g=>g.length),kind:'grouped',sources:[]};
}
