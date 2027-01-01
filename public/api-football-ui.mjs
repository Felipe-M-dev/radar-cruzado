import {apiFootballArchive as archive} from './api-football-data.mjs';
import {apiMatchDetails as matchArchive} from './api-match-details-data.mjs';
import {teamIdentity,matchIdentity} from './team-identity.mjs';
import {competitionLabel} from './competition-extras.mjs';
import {photoLicenseUrl,photoCreditLabel} from './players-data.mjs';
import {renderMatchDetailSection} from './api-match-details-ui.mjs';
import {historicalMediaCrest} from './historical-media.mjs';
import {matchPortraitFor} from './match-lineup-reference.mjs';
const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
const add=(select,value,label)=>{const o=el('option','',label);o.value=String(value);select.append(o)};
const display=v=>v==null?'—':String(v);
// Exact API IDs reviewed against the existing local club assets. Missing
// clubs use initials; never reuse a similarly named team's crest.
const clubIds={2994:'uc',2315:'colo-colo',2318:'palestino',2320:'ohiggins',2323:'universidad-de-chile',2325:'everton',2326:'union-la-calera',2328:'huachipato',2329:'audax-italiano',2330:'coquimbo-unido',2331:'cobresal',2337:'nublense',2319:'deportes-iquique',2321:'union-espanola',2332:'cobreloa',2333:'santiago-wanderers',2343:'deportes-copiapo',23590:'glorias-navales',135:'cruzeiro',450:'estudiantes',451:'boca-juniors',1152:'barcelona-sc',2324:'universidad-de-concepcion',2341:'la-serena',5635:'deportes-concepcion',16730:'deportes-limache'};
const displayNames={2994:'Universidad Católica',2315:'Colo-Colo',2321:'Unión Española',2325:'Everton',2326:'Unión La Calera',2329:'Audax Italiano',2337:'Ñublense',2343:'Deportes Copiapó'};
const competitionIds={265:'liga-primera',267:'copa-chile',11:'sudamericana'};
const teamName=id=>displayNames[id]||archive.teams[id]||String(id);
export function referenceClub(id,fallbackName){
 const name=displayNames[id]||archive.teams[id]||fallbackName||String(id), clubId=Object.hasOwn(clubIds,id)?clubIds[id]:null;
 const crest=clubId?'crests/'+clubId+'.png':historicalMediaCrest(id);
 return {id:clubId,team:{name,short:name.split(/\s+/).slice(0,3).map(w=>w[0]).join('').toUpperCase(),...(crest?{crest}:{})}};
}
export function referencePhase(value){
 const regular=/^Regular Season - (\d+)$/.exec(value);
 if(regular)return 'Fecha '+regular[1];
 return ({'Regional Quarter-finals':'Cuartos de final regionales','Regional 8th finals':'Octavos de final regionales','1st Round':'Primera fase'})[value]||value;
}
export function referenceOutcome(m,team){
 const id=Number(team);if(id!==m.home&&id!==m.away)return null;
 const [gf,ga]=id===m.home?[m.hg,m.ag]:[m.ag,m.hg];
 return gf>ga?'V':gf<ga?'D':'E';
}
const dateLabel=iso=>new Intl.DateTimeFormat('es-CL',{dateStyle:'medium',timeZone:'America/Santiago'}).format(new Date(iso));
const metricLabels={played:'PJ',starts:'Tit.',minutes:'Min.',goals:'G',assists:'A',yellow:'TA',red:'TR'};
const positionLabels={Goalkeeper:'Arquero',Defender:'Defensa',Midfielder:'Volante',Attacker:'Delantero'};
export function referenceMatches(data,competition,team=data.team){
  const comp=String(competition),id=Number(team);
  return data.matches.filter(m=>(comp==='all'||String(m.competition)===comp)&&(m.home===id||m.away===id))
    .sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id);
}
export function referenceSummary(matches,team){
  const s={played:0,wins:0,draws:0,losses:0,gf:0,ga:0};
  for(const m of matches){
    const home=m.home===Number(team);if(!home&&m.away!==Number(team))continue;
    const [gf,ga]=home?[m.hg,m.ag]:[m.ag,m.hg];
    s.played++;s.gf+=gf;s.ga+=ga;
    s[gf>ga?'wins':gf<ga?'losses':'draws']++;
  }
  return s;
}
export function referencePlayers(data,metric='minutes'){
  const participating=[],other=[];
  for(const p of data.players)(p.metrics.played>0?participating:other).push(p);
  const compare=(a,b)=>{
    const x=a.metrics[metric],y=b.metrics[metric];
    return (x==null)-(y==null)||(y??0)-(x??0)||a.name.localeCompare(b.name,'es')||a.id-b.id;
  };
  return {participating:participating.sort(compare),other:other.sort((a,b)=>a.name.localeCompare(b.name,'es')||a.id-b.id)};
}
function table(headers,rows,label){
  const wrap=el('div','api-reference-scroll'),t=el('table','api-reference-table'),head=el('thead'),body=el('tbody'),r=el('tr');
  t.setAttribute('aria-label',label);wrap.setAttribute('tabindex','0');wrap.setAttribute('aria-label',label);
  for(const h of headers){const cell=el('th','',h);cell.setAttribute('scope','col');r.append(cell)}head.append(r);
  for(const {values,highlight=false} of rows){
    const tr=el('tr',highlight?'api-reference-uc':'');
    for(const v of values){const td=el('td','');if(v&&typeof v==='object')td.append(v);else td.textContent=display(v);tr.append(td)}body.append(tr);
  }t.append(head,body);wrap.append(t);return wrap;
}
function renderMatchList(root,competition,team,openDetail){
  root.replaceChildren();
  const matches=referenceMatches(archive,competition,team),s=referenceSummary(matches,team);
  const metrics=el('div','result-metrics');
  for(const [label,value] of [['Partidos',s.played],['Victorias',s.wins],['Empates',s.draws],['Derrotas',s.losses]]){
    const card=el('div','result-metric');card.append(el('strong','',value),el('small','',label));metrics.append(card);
  }
  root.append(metrics,el('p','result-goals','GF '+s.gf+' · GC '+s.ga));
  const list=el('div','api-reference-matches');
  const render=m=>{
    const row=el('article','api-reference-match'),head=el('div','result-card-top'),outcome=referenceOutcome(m,team);
    const badge=el('span','result-outcome outcome-'+outcome,outcome);
    badge.setAttribute('aria-label',({V:'Victoria',E:'Empate',D:'Derrota'})[outcome]);head.append(el('small','muted',dateLabel(m.date)),badge);
    const h=referenceClub(m.home),a=referenceClub(m.away);
    row.append(head,matchIdentity({home:h.id,away:a.id,homeTeam:h.team,awayTeam:a.team},m.hg+' – '+m.ag,'club-match api-reference-score'),
      competitionLabel({competitionId:competitionIds[m.competition],competition:archive.competitions[m.competition]},[referencePhase(m.round)]));
    if(m.penalties)row.append(el('p','result-penalties','Penales: '+m.penalties.join(' – ')));
    if(m.home===archive.team||m.away===archive.team){
      const button=el('button','api-detail-link','Ver ficha del partido');button.type='button';
      button.addEventListener('click',()=>openDetail(m.id,button));row.append(button);
    }
    return row;
  };
  for(const m of matches.slice(0,5))list.append(render(m));root.append(list);
  if(matches.length>5){const details=el('details','results-history');details.append(el('summary','','Ver los '+(matches.length-5)+' partidos anteriores'));const older=el('div','api-reference-matches');for(const m of matches.slice(5))older.append(render(m));details.append(older);root.append(details)}
  if(!matches.length)root.append(el('p','muted','No hay partidos en este alcance del archivo de referencia.'));
}
function portraitFor(p){
 const identity=matchPortraitFor(p.id);
 return identity&&(!p.localCandidate||p.localCandidate===identity.localId||identity.localId==='historical-2024-'+p.id)?identity.photo:null;
}
function playerLabel(p){
 const box=el('span','api-reference-player'),img=el('img','api-reference-player-photo'),photo=portraitFor(p);
 img.src=photo?.photo||'players/default.svg';img.alt='';img.loading='lazy';img.decoding='async';
 img.onerror=()=>{img.onerror=null;img.src='players/default.svg'};
 box.append(img,el('span','',p.name));return box;
}
function playerTable(rows,label){
  return table(['Jugador','Posición',...Object.values(metricLabels),'ID API'],rows.map(p=>({values:[playerLabel(p),positionLabels[p.position]||'—',...Object.keys(metricLabels).map(k=>p.metrics[k]),p.id]})),label);
}
function photoCredits(){
 const all=new Map([...matchArchive.players,...archive.players].map(p=>[p.id,p]));
 const used=[...all.values()].filter(p=>portraitFor(p)),box=el('details','stats-sources');
 box.append(el('summary','','Créditos de fotografías de referencia'));
 for(const p of used){
   const photo=portraitFor(p),row=el('p','muted'),a=el('a','',p.name+' · '+photoCreditLabel(photo));
   a.href=photo.photoSource;a.target='_blank';a.rel='noopener noreferrer';row.append(a);
   const url=photoLicenseUrl(photo.photoLicense);
   if(url||photo.photoTerms){const l=el('a','',' · '+(url?photo.photoLicense:'Condiciones del proveedor'));l.href=url||photo.photoTerms;l.target='_blank';l.rel='noopener noreferrer';row.append(l)}
   if(photo.photoProvider)row.append(el('span','',' · '+photo.photoLicense));
   if(photo.photoChanges)row.append(el('span','',' · '+photo.photoChanges));box.append(row);
 }return box;
}
export function renderApiFootballArchive(root){
  if(!root||root.children.length)return;
  const c=archive.coverage,uc=archive.standings.find(r=>r.team===archive.team);
  const title=el('div','api-reference-title');
  title.append(el('strong','','Temporada '+archive.season),el('span','api-reference-tag','Referencia · API-Football'));
  const about=el('p','muted','Archivo independiente. Resultados y tabla de liga reconciliados entre sí; aún no contrastados íntegramente con fuentes oficiales. No modifica el plantel, estadísticas oficiales ni las predicciones.');
  root.append(title,about);
  const summary=el('p','api-reference-summary','Liga: '+uc.rank+'° lugar · '+uc.points+' pts · '+uc.played+' PJ · GF '+uc.gf+' · GC '+uc.ga);
  root.append(summary);
  const selectors=el('div','api-reference-filters'),competition=el('select'),team=el('select'),scores=el('div');
  competition.setAttribute('aria-label','Competición de referencia');team.setAttribute('aria-label','Equipo de referencia');
  add(competition,'all','Todas las competiciones UC');
  for(const [id,name] of Object.entries(archive.competitions))add(competition,id,name);
  for(const t of archive.standings.slice().sort((a,b)=>teamName(a.team).localeCompare(teamName(b.team),'es')))add(team,t.team,teamName(t.team));
  competition.value='all';team.value=String(archive.team);
  let matchBrowser;
  const update=()=>{
    const isLeague=competition.value==='265';
    team.disabled=!isLeague;if(!isLeague)team.value=String(archive.team);
    renderMatchList(scores,competition.value,team.value,(id,trigger)=>matchBrowser?.selectFixture(id,trigger));
  };
  competition.addEventListener('change',update);team.addEventListener('change',update);
  selectors.append(competition,team);root.append(el('h3','','Resultados'),selectors,scores);update();
  const standings=el('details','api-reference-group');
  standings.append(el('summary','','Tabla Primera División '+archive.season),
    table(['Pos.','Equipo','PJ','PG','PE','PP','GF','GC','DG','Pts'],archive.standings.map(r=>({
      values:[r.rank,teamIdentity(referenceClub(r.team).team,{id:referenceClub(r.team).id}),r.played,r.wins,r.draws,r.losses,r.gf,r.ga,r.gd,r.points],highlight:r.team===archive.team
    })),'Tabla de referencia Primera División '+archive.season));
  root.append(standings);
  const players=el('details','api-reference-group'),sort=el('select'),playerContent=el('div');
  players.append(el('summary','','Totales originales del proveedor · Liga '+archive.season),
    el('p','muted',c.records+' registros recibidos · '+c.pages.length+'/'+c.expectedPages+' páginas · '+c.positiveAppearances+' con PJ positivos · '+c.zeroAppearances+' con PJ cero informado · '+c.unknownAppearances+' sin PJ informado. La nómina es parcial; no acredita inscripción ni participación de todos los nombres.'));
  if(c.blockedPages.length)players.append(el('p','muted','El plan gratuito bloqueó la página '+c.blockedPages.join(', ')+'. Las cifras son de referencia, no totales oficiales de temporada.'));
  sort.setAttribute('aria-label','Ordenar estadísticas de referencia');
  for(const [k,label] of Object.entries({minutes:'Minutos',played:'Partidos',starts:'Titularidades',goals:'Goles',assists:'Asistencias',yellow:'Amarillas',red:'Rojas'}))add(sort,k,label);
  sort.value='minutes';
  const renderPlayers=()=>{
    const {participating,other}=referencePlayers(archive,sort.value);playerContent.replaceChildren(
      playerTable(participating,'Jugadores con apariciones positivas informadas'));
    const details=el('details','results-history');details.append(el('summary','','Otros '+other.length+' registros del proveedor · sin participación positiva acreditada'),
      playerTable(other,'Registros con cero o sin dato de apariciones'));playerContent.append(details);
  };
  sort.addEventListener('change',renderPlayers);players.append(sort,playerContent,el('p','muted','— = sin dato. Los ceros son valores explícitos del proveedor. Los registros sin PJ positivos se mantienen separados; no se calculan tasas ni se completa la lista con supuestos.'));
  renderPlayers();players.append(photoCredits());root.append(players);
  matchBrowser=renderMatchDetailSection(root,{table,teamName,phase:referencePhase,
    teamBadge:id=>{const club=referenceClub(id);return teamIdentity(club.team,{id:club.id})},
    scoreCard:m=>{const h=referenceClub(m.home),a=referenceClub(m.away);return matchIdentity({home:h.id,away:a.id,homeTeam:h.team,awayTeam:a.team},m.hg+' – '+m.ag,'club-match api-reference-score')},
    playerLabel:p=>playerLabel({...p,localCandidate:archive.players.find(x=>x.id===p.id)?.localCandidate})});
  const source=el('a','competition-source','Fuente: API-Football ↗');source.href=archive.source;source.target='_blank';source.rel='noopener noreferrer';root.append(source,el('p','muted','Escudos y logos locales de referencia visual; no necesariamente corresponden a la edición 2024. Los equipos sin escudo reutilizable mantienen sus iniciales.'));
}
