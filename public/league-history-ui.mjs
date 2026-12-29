import {matchIdentity} from './team-identity.mjs';
import {localDayLabel} from './calendar.mjs';
import {teamResults,summarizeTeam} from './league-analysis.mjs';
import {historyData} from './history-data.mjs';
const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
const teamName=id=>historyData.calendar.teams[id]?.name||id;
const officialLink=url=>{const a=el('a','competition-source','Fuente oficial ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a};
function matchRow(m,url){
 const row=el('div','league-match');row.append(el('small','muted','Fecha '+m.round+' · '+localDayLabel(m.date)+' · '+(m.venue==='home'?'Local':'Visitante')),
  matchIdentity({...m,homeTeam:historyData.calendar.teams[m.home],awayTeam:historyData.calendar.teams[m.away]},m.homeGoals+' – '+m.awayGoals,'club-match league-score'),
  el('span','result-outcome outcome-'+m.outcome,m.outcome),officialLink(url));return row;
}
export function leagueTeamOptions(data){
 return data?data.teams.map(id=>[id,teamName(id)]).sort((a,b)=>a[1].localeCompare(b[1],'es')):[];
}
export function renderLeagueHistory(root,data,team='uc',venue='all'){
 root.replaceChildren();
 if(!data||!data.teams.includes(team)){root.append(el('p','competition-empty','Archivo de liga no disponible o sin cobertura completa verificada.'));return}
 const rows=teamResults(data.fixtures,team).filter(m=>venue==='all'||m.venue===venue),s=summarizeTeam(rows);
 root.append(el('p','muted',teamName(team)+' · Liga '+data.season+' · '+data.fixtures.length+' partidos de liga reconciliados con la tabla oficial.'));
 const metrics=el('div','result-metrics');
 for(const [label,value] of [['Partidos',s.played],['Victorias',s.wins],['Empates',s.draws],['Derrotas',s.losses]]){
  const card=el('div','result-metric');card.append(el('strong','',value),el('small','',label));metrics.append(card);
 }
 root.append(metrics,el('p','result-goals','GF '+s.goalsFor+' · GC '+s.goalsAgainst),officialLink(data.source));
 const list=el('div','league-match-list');
 for(const m of rows.slice(0,5))list.append(matchRow(m,data.source));root.append(list);
 if(rows.length>5){
  const details=el('details','results-history'),older=el('div','league-match-list');
  details.append(el('summary','','Ver los '+(rows.length-5)+' partidos anteriores'));
  for(const m of rows.slice(5))older.append(matchRow(m,data.source));details.append(older);root.append(details);
 }
}
