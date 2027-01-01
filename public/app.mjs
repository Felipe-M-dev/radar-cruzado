import {mountHistoricalArchive} from './historical-archive-ui.mjs';
import {marketQueue,sourceEvidence} from './market-monitor.mjs';
import {photoLicenseUrl,photoCreditLabel} from './players-data.mjs';
import {competitionLabel} from './competition-extras.mjs';
import {broadcastLabel} from './broadcast.mjs';
import {teamIdentity,matchIdentity} from './team-identity.mjs';
import {applyRoute,routeForHash,routes} from './navigation.mjs';
import {countdownFor} from './home.mjs';
import {resultsFor,playedDay,competitions} from './competition.mjs';
import {verifiedLeagueArchive} from './league-analysis.mjs';
import {referenceProfileFields,renderApiProfileEvidence} from './api-profile-ui.mjs';
import {renderApiFootballArchive} from './api-football-ui.mjs';
import {leagueTeamOptions,renderLeagueHistory} from './league-history-ui.mjs';
import {buildMatchPreview,buildMatchPreviewSummary} from './match-preview.mjs';
import {renderMatchPreview,createMatchPreviewLink} from './match-preview-ui.mjs';
import {availableCalendars,opponentId,rivalsFor,competitionsForRivalHistory,rivalHistory} from './head-to-head.mjs';
import {renderRivalHistory,createRivalPreview} from './head-to-head-ui.mjs';
import {renderVenuePerformance,renderPeerComparison} from './performance-ui.mjs';
import {historicalGroups,historicalRosterFor} from './historical-roster.mjs';
import {analyzeSquad} from './squad-analysis.mjs';
import {tacticalRows,slotsFor,tacticalSources} from './tactics.mjs';
import {enrichPlayers,positionEvidence} from './positions-data.mjs';
import {lineup,statuses,official,slots} from './engine.mjs';
import {sportingData} from './sports-data.mjs';
import {calendarData} from './calendar-data.mjs';
import {renderResults,renderStandings} from './competition-ui.mjs';
import {renderCup} from './cup-ui.mjs';
import {renderLeagueFixture} from './league-fixture-ui.mjs';
import {buildPlayerScope,seasonsFor,seasonCalendar} from './player-stats.mjs';
import {addOption,competitionOptions,renderComparison,createProfileStatistics} from './player-stats-ui.mjs';
import {pendingOverview,profileFor,fixturesFor} from './sports.mjs';
import {fixtureDateLabel,undatedFixtures,coverageNote,localDayLabel,chileDay} from './calendar.mjs';
import {positionNames,filterPlayers,pageInfo,projectedSummary,connectionLabel} from './ui.mjs';
const dirtyPages=new Set(routes);
let stateRevision=0;
let state={...window.RADAR_SEED,players:enrichPlayers(window.RADAR_SEED.players)}, system='4-2-3-1', mode='projected', view='depth', playerLimit=12, newsLimit=9, hadLiveData=false, lastSignature='', loading=false;
const $=id=>document.getElementById(id);
const el=(tag,cls='',str='')=>{let n=document.createElement(tag);n.className=cls;n.textContent=str;return n};
const clear=n=>n.replaceChildren();
const date=s=>{if(!s)return 'Sin ejecución';try{return new Intl.DateTimeFormat('es-CL',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Santiago'}).format(new Date(s))}catch{return s}};
const flag=code=>/^[A-Z]{2}$/.test(code||'')?String.fromCodePoint(...Array.from(code,c=>127397+c.charCodeAt(0)))+' '+code:code||'';
const nationalities={CL:'Chile',AR:'Argentina',PY:'Paraguay',CO:'Colombia',UY:'Uruguay',BR:'Brasil',EC:'Ecuador',PE:'Perú',VE:'Venezuela',BO:'Bolivia'};
const nationalityLabel=code=>nationalities[code]?flag(code).split(" ")[0]+" "+nationalities[code]:flag(code);
const badge=s=>el('span','status '+s,statuses[s]||'Por revisar');
function link(url,label='Ver fuente ↗'){const a=el('a','',label);try{let u=new URL(url);if(u.protocol!=='https:'&&u.protocol!=='http:')return el('span','','Sin fuente');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer'}catch{return el('span','','Sin fuente')}return a}
// Keep evidence URLs accessible without displaying a long, unbreakable address.
function evidenceParagraph(cls,value){
  const node=el('p',cls),text=String(value??'');let start=0;
  for(const match of text.matchAll(/https?:\/\/[^\s<>"']+/g)){
    const raw=match[0],url=raw.replace(/[.,;:!?\])]+$/,'');
    node.append(document.createTextNode(text.slice(start,match.index)));
    try{const u=new URL(url);if(u.username||u.password)throw new Error('invalid evidence URL');
      const a=link(u.href,u.hostname.replace(/^www\./,'')+' ↗');a.className='inline-evidence';
      a.title=url;node.append(a,document.createTextNode(raw.slice(url.length)));
    }catch{node.append(document.createTextNode(raw))}
    start=match.index+raw.length;
  }
  node.append(document.createTextNode(text.slice(start)));return node;
}
function short(name){const parts=name.split(' ');if(parts.length<=2)return name;return parts[0][0]+'. '+parts.slice(1).join(' ')}
function render(){
  const p=state.players;
  $('count-official').textContent=p.filter(x=>x.status==='oficial').length;
  $('count-agree').textContent=p.filter(x=>x.status==='acuerdo').length;
  $('count-rumor').textContent=p.filter(x=>['negociacion','rumor'].includes(x.status)).length;
  $('count-roster').textContent=p.filter(official).length;
  $('updated').textContent=date(state.editorial_at);
  stateRevision++;for(const page of routes)dirtyPages.add(page);
  if(activeRoute)renderActivePage();
}
function internalLink(route,label,cls='view-link'){
  const a=el('a',cls,label);a.href='#'+route;return a;
}
function showCompetitionYear(year,competition='all'){
  $('competition-season').value=String(year);refreshCompetitionFilters();
  $('results-competition').value=competition;if(competition!=='all')$('standings-competition').value=competition;dirtyPages.add('competicion');navigate('competicion');
}
function showStatsYear(year){
  $('stats-season').value=String(year);competitionOptions($('stats-competition'),year);
  $('stats-competition').value='all';refreshStatsPositions();dirtyPages.add('estadisticas');navigate('estadisticas');
}
function renderHome(){
  const results=$('home-result'),news=$('home-news');clear(results);clear(news);
  const matches=h2hCalendars.flatMap(cal=>resultsFor(cal).map(m=>({...m,season:cal.season})))
    .sort((a,b)=>playedDay(b).localeCompare(playedDay(a))||String(b.kickoff||'').localeCompare(String(a.kickoff||''))||a.id.localeCompare(b.id));
  const latest=matches[0];
  if(latest){
    const top=el('div','home-result-meta'),score=el('div','home-score'),form=el('div','result-form-badges');
    top.append(competitionLabel(latest,[localDayLabel(playedDay(latest))]),el('span','result-outcome outcome-'+latest.outcome,latest.outcome));
    const scoreTeam=(t,id)=>{
      if(!t.crest)return teamIdentity(t,{id,layout:'stack'});
      const box=el('div','home-team'),fallback=()=>el('span','score-crest score-placeholder',t.short||'?');
      if(t.crest){
        const img=el('img','score-crest');img.src=t.crest;img.alt='';img.decoding='async';
        img.onerror=()=>{box.replaceChildren(fallback(),el('strong','',t.name))};box.append(img);
      }else box.append(fallback());
      box.append(el('strong','',t.name));return box;
    };
    score.append(scoreTeam(latest.homeTeam,latest.home),el('strong','home-score-number',latest.result.homeGoals+' – '+latest.result.awayGoals),scoreTeam(latest.awayTeam,latest.away));
    for(const m of matches.slice(0,5)){
      const chip=el('span','result-outcome outcome-'+m.outcome,m.outcome);
      chip.title=localDayLabel(playedDay(m))+' · '+m.homeTeam.name+' '+m.result.homeGoals+' – '+m.result.awayGoals+' '+m.awayTeam.name;
      form.append(chip);
    }
    const line=el('div','home-form');line.append(el('span','muted','Forma reciente · más reciente primero'),form);
    const button=el('button','secondary','Resultados '+latest.season);button.type='button';button.onclick=()=>showCompetitionYear(latest.season);
    const actions=el('div','home-result-actions');actions.append(link(latest.result.source,'Resultado oficial ↗'),button);
    results.append(top,score);
    if(latest.result.homePenalties!==null)results.append(el('p','muted','Penales: '+latest.result.homePenalties+' – '+latest.result.awayPenalties));
    results.append(broadcastLabel(latest,{historical:true}),line,actions);
  }else results.append(el('p','empty-state','Sin resultados oficiales incorporados.'));
  renderNewsSummary(news,3);
}
function renderNewsSummary(root,limit){
  clear(root);
  const stories=state.news.filter(currentStory).sort((a,b)=>b.published_at.localeCompare(a.published_at)).slice(0,limit);
  for(const s of stories){
    const row=el('article','home-news-row'),meta=el('div','home-news-meta');
    meta.append(el('span','muted',s.source+' · '+date(s.published_at)));
    meta.append(el('span','status '+(isReviewed(s)?'source-direct':'claim'),isReviewed(s)?'Revisada':'Detectada · por revisar'));
    row.append(meta,el('h3','',s.title));
    if(storyReview(s))row.append(evidenceParagraph('home-news-summary',storyReview(s).note));
    else if(s.summary&&s.origin==='editorial')row.append(evidenceParagraph('home-news-summary',s.summary));
    row.append(link(storyReview(s)?.url||s.url,'Leer fuente ↗'));root.append(row);
  }
  if(!stories.length)root.append(el('p','empty-state','Sin novedades de mercado.'));
}

function renderHistorySeasons(){
  const n=$('history-seasons');clear(n);
  for(const year of seasonsFor().filter(y=>Number(y)<Number(calendarData.season))){
    const row=el('div','history-season-row'),actions=el('div','history-season-actions');
    row.append(el('strong','',String(year)));
    for(const [label,action] of [['Resultados y clasificación',()=>showCompetitionYear(year)],['Plantel y estadísticas',()=>showStatsYear(year)]]){
      const b=el('button','secondary',label);b.type='button';b.onclick=action;actions.append(b);
    }
    row.append(actions);n.append(row);
  }
  if(!n.children.length)n.append(el('p','muted','Sin temporadas anteriores incorporadas.'));
}
const h2hCalendars=availableCalendars(),h2hRivals=rivalsFor(h2hCalendars);
function refreshH2hCompetition(){
  const select=$('h2h-competition'),previous=select.value,options=competitionsForRivalHistory(h2hCalendars,$('h2h-season').value);
  select.replaceChildren();addOption(select,'all','Todas las competiciones');
  for(const [id,label] of options)addOption(select,id,label);
  select.value=options.some(([id])=>id===previous)?previous:'all';
}
function renderHeadToHead(){
  const rival=h2hRivals.find(r=>r.id===$('h2h-rival').value);
  const history=rivalHistory(h2hCalendars,rival?.id,{season:$('h2h-season').value,competition:$('h2h-competition').value});
  renderRivalHistory($('h2h-results'),history,rival);
}
let historyController=null;
function openRivalHistory(rivalId){
  $('h2h-rival').value=rivalId;$('h2h-season').value='all';refreshH2hCompetition();$('h2h-competition').value='all';
  dirtyPages.add('historico');navigate('enfrentamientos');historyController?.showView('h2h',rivalId);
}
function renderLeagueArchive(){
 const archive=verifiedLeagueArchive(),select=$('league-team');
 if(!select.children.length){for(const [id,name] of leagueTeamOptions(archive))addOption(select,id,name);select.value='uc'}
 renderLeagueHistory($('league-history-results'),archive,select.value,$('league-venue').value||'all');
}
const peerSelection={},leagueFixtureSelection={};
function renderCompetition(){
  const cal=seasonCalendar($('competition-season').value)||calendarData;
  const competition=$('results-competition').value||'all';
  renderResults($('competition-results'),cal,competition);
  renderVenuePerformance($('venue-performance'),cal,competition);
  const standingsCompetition=$('standings-competition').value||'liga-primera';
  renderStandings($('competition-standings'),cal,standingsCompetition);
  const cup=$('cup-progress');renderCup(cup,cal,standingsCompetition);
  $('cup-progress-panel').hidden=cup.hidden;
}
function renderPlayerComparison(){
  const scope=buildPlayerScope({year:$('stats-season').value,competition:$('stats-competition').value||'all',reference:true});
  const role=$('stats-position').value||'all';
  const onPlayer=p=>historicalRosterFor(scope.year)?detailHistorical(p,scope):detail(p,{initialYear:scope.year,initialCompetition:scope.competition});
  renderComparison($('player-stats-comparison'),state.players,scope,role,onPlayer,{order:$('stats-order').value||'name'});
  renderPeerComparison($('performance-compare'),state.players,scope,role,onPlayer,peerSelection);
}
function formationStatus(p){
  if(p.contradiction&&['negociacion','rumor'].includes(p.status))return 'Sondeo / neg. · versiones cruzadas';
  if(p.status==='vigente')return 'Vigente';
  if(p.status==='oficial')return 'Refuerzo oficial';
  if(p.status==='renovacion_pendiente')return 'Renovación pendiente';
  return statuses[p.status]||'Por revisar';
}
const formationTone=p=>!p?'vacant':p.status==='acuerdo'?'agreement':p.status==='cantera'?'academy':official(p)?'confirmed':'negotiation';
function playerButton(p,role,type='main'){
  const isMain=type==='main', b=el('button',(isMain?'marker-main':'alternative '+p.status)+' formation-tone-'+formationTone(p));
  const label=p?formationStatus(p)+(p.age_group?' · '+p.age_group:''):'Sin alternativa';
  b.type='button';b.title=p?p.name+' · '+label:role+' sin alternativa';b.setAttribute('aria-label',b.title);
  if(isMain){
    const bio=p?profileFor(p):null;
    const shirt=el('span','shirt',bio?.dorsal==null?'—':String(bio.dorsal));
    shirt.title=bio?.dorsalStatus==='reference'?'Dorsal 2026 de referencia':bio?.dorsalStatus==='confirmed'?'Dorsal confirmado 2027':'Dorsal 2027 por confirmar';
    if(bio?.dorsalStatus==='reference')shirt.className+=' reference-number';
    if(bio?.dorsal==null)shirt.className+=' unknown-number';
    const name=el('strong','');name.append(el('span','role-in-name',role),el('span','',p?short(p.name):'Vacante'));
    if(p&&p.status!=='vigente')name.append(el('small','starter-status',label));
    b.append(shirt,name);
  }else b.append(el('span','alternative-name',role+' · '+short(p.name)),el('small','alternative-status',label));
  if(p)b.onclick=()=>detail(p);else b.disabled=true;
  return b;
}
function renderFormation(){
  const l=lineup(state.players,mode,slotsFor(system));
  const pitch=$('pitch'),nodes=$('pitch-players'),list=$('position-list');
  pitch.hidden=view==='list';list.hidden=view!=='list';pitch.classList.toggle('compact',view==='once');
  clear(nodes);clear(list);
  const byRole=Object.fromEntries(l.starters.map(slot=>[slot.role,slot.player]));
  for(const row of tacticalRows[system]){
    const rowNode=el('div','pitch-row '+row.name);
    for(const role of row.roles){
      const p=byRole[role],type=!p?'empty':p.status==='acuerdo'?'agreement':!official(p)?'negotiation':'confirmed';
      const marker=el('div','marker '+type);marker.dataset.role=role;
      marker.append(playerButton(p,role));
      for(const alt of l.alternatives[role])marker.append(playerButton(alt,role,'alt'));
      rowNode.append(marker);
      const position=el('div','position-row'),title=el('div','position-role',role),options=el('div','position-options');
      title.append(el('small','',positionNames[role]));
      const add=(player,main=false)=>{
        const b=el('button',(main?'position-main':'position-alt')+' formation-tone-'+formationTone(player),player?player.name:'Vacante');
        b.type='button';if(player){b.append(badge(player.status));b.onclick=()=>detail(player)}else b.disabled=true;
        if(player?.contradiction)b.append(el('span','status claim','Versiones cruzadas'));
        options.append(b);
      };
      add(p,true);
      for(const alt of l.alternatives[role])add(alt);
      position.append(title,options);list.append(position);
    }
    nodes.append(rowNode);
  }
  const count=projectedSummary(l.starters);
  $('lineup-summary').textContent=count.confirmed+' vigentes/oficiales · '+count.pending+' pendientes'+(count.vacant?' · '+count.vacant+' vacantes':'');
  const label=mode==='confirmed'?'Solo plantel vigente y altas oficiales; no equivale a inscripción definitiva.':mode==='projected'?'Incluye acuerdos reportados. Negociaciones y rumores solo como alternativas.':'Puede incluir negociaciones, rumores y renovaciones pendientes.';
  $('formation-note').textContent=label+(view==='once'?' Vista Once: alternativas ocultas.':' Hasta dos alternativas por puesto.')+' No es una alineación oficial.';
  renderChips('bench',l.bench,'bench-count');
  $('pending-section').hidden=false;
  renderChips('pending',pendingOverview(state.players,l.starters),'pending-count',true);
  renderChips('academy',l.cantera,'academy-count');
}
function renderChips(id,players,count,showStatus=false){
  const node=$(id);clear(node);$(count).textContent=players.length;
  players.forEach(p=>{
    const b=el('button','chip');b.type='button';b.append(el('b','',p.roles[0]),el('span','',p.name));
    if(p.age_group)b.append(el('small','',p.age_group));
    if(showStatus){const flag=badge(p.status);flag.textContent=formationStatus(p);b.append(flag);if(p.inProjectedXI)b.append(el('small','projected-xi','Once proyectado'))}
    b.onclick=()=>detail(p);node.append(b);
  });
  if(!players.length)node.append(el('span','muted','Sin jugadores'));
}
// Decorative thumbnail: the adjacent name provides the accessible label.
function playerThumbnail(p){
  const img=el('img','player-thumbnail');img.alt='';img.loading='lazy';img.decoding='async';
  img.src=profileFor(p).photo||'players/default.svg';
  img.onerror=()=>{img.onerror=null;img.src='players/default.svg'};
  return img;
}
function renderFocus(){
  let n=$('focus');clear(n);
  const focus=state.players.filter(p=>!official(p)&&p.status!=='cantera').sort((a,b)=>({acuerdo:0,negociacion:1,rumor:2,renovacion_pendiente:3,salida_reportada:4}[a.status]??9)-({acuerdo:0,negociacion:1,rumor:2,renovacion_pendiente:3,salida_reportada:4}[b.status]??9));
  $('focus-count').textContent=focus.length;
  for(const p of focus){
    const item=el('button','focus-item');item.type='button';item.setAttribute('aria-label','Detalles de '+p.name);
    let inner=el('span');inner.append(el('span','focus-name',p.name),el('span','focus-role',p.roles.join(' / ')+(p.contradiction?' · versiones cruzadas':'')));
    item.append(playerThumbnail(p),inner,badge(p.status));item.onclick=()=>detail(p);n.append(item);
  }
  if(!focus.length)n.append(el('p','muted','Sin fichajes pendientes de seguimiento.'));
}
function renderNeeds(){
 const n=$('needs');clear(n);
 const scenario={confirmed:'Vigente / oficial',projected:'Proyección',rumors:'Con rumores'}[mode];
 n.append(el('p','muted analysis-context',system+' · '+scenario+' · Objetivo: 23 jugadores'));
 const priorYear=Number(calendarData.season)-1;
 const historyScope=buildPlayerScope({year:priorYear,competition:'liga-primera'});
 const rows=analyzeSquad(state.players,mode,system,{historyScope}), needs=rows.filter(r=>r.priority!=='Cubierto');
 function rowFor(r){
  const row=el('div','recommendation-row'),heading=el('div','recommendation-heading');
  heading.append(el('strong','',r.name),el('span','recommendation-priority '+r.priority.toLowerCase(),r.priority));
  const summary=el('div','recommendation-summary',r.covered+' / '+r.target+' plazas · '+r.confirmed+' del plantel vigente/oficial'+(r.pending?' · '+r.pending+' pendientes':''));
  const meter=el('div','recommendation-meter'),fill=el('div','recommendation-fill '+r.priority.toLowerCase());
  fill.style.width=(100*r.covered/r.target)+'%';meter.setAttribute('aria-label',r.covered+' de '+r.target+' plazas cubiertas');meter.append(fill);
  const reason=r.starters<r.required?'Faltan '+(r.required-r.starters)+' titulares para este sistema.':r.missing?'Se necesitan '+r.missing+' plazas de recambio.':r.pending?'Cobertura condicionada a incorporaciones o renovaciones.':'Cobertura objetivo alcanzada.';
  row.append(heading,summary,meter,el('p','recommendation-reason',reason));
  const evidence=r.continuity;
  if(evidence){
   const note=el('details','recommendation-history'),label=evidence.ready?'Continuidad histórica: '+Math.round(evidence.average*100)+'% de PJ':evidence.complete+'/'+evidence.assigned+' con PJ completos · sin ajuste';
   note.append(el('summary','',label));
   note.append(el('p','muted','Liga '+priorYear+' · '+evidence.expected+' partidos conocidos. '+(evidence.ready?'Participación promedio de los asignados en UC. Ajuste de orden: '+(r.score-r.baseScore)+' puntos.':'Cobertura insuficiente o jugadores pendientes; se conserva el puntaje táctico.')));
   for(const p of evidence.players)note.append(el('p','history-player-evidence',p.name+': '+(p.item?.value==null?'—':String(p.item.value)+(p.item.status==='partial'?'*':''))+' PJ'+(p.item?.status==='partial'?' · parcial':!p.member?' · sin registro UC en esa temporada':'')));
   row.append(note);
  }
  const detail=el('details','recommendation-players');detail.append(el('summary','','Jugadores considerados'));
  if(!r.assigned.length)detail.append(el('p','muted','No hay jugadores asignados a esta posición.'));
  else for(const p of r.assigned){const b=el('button','chip',p.name+' · '+(official(p)?'Vigente / oficial':statuses[p.status]));b.type='button';b.onclick=()=>{const found=state.players.find(x=>x.id===p.id);if(found)detailPlayer(found)};detail.append(b)}
  if(r.academy)detail.append(el('p','muted',r.academy+' canteranos compatibles (no cuentan para la cobertura sénior).'));
  row.append(detail);return row;
 }
 // Render only the main three priorities; the full view includes covered positions.
 if(!needs.length)n.append(el('p','muted','Sin déficits según el modelo.'));
 for(const r of needs.slice(0,3))n.append(rowFor(r));
 const extra=el('details','analysis-details');extra.append(el('summary','','Ver análisis completo de posiciones'));
 for(const r of rows.slice().filter(r=>!needs.slice(0,3).includes(r)))extra.append(rowFor(r));
 if(rows.length<=3)extra.append(el('p','muted','Todas las posiciones ya se muestran arriba.'));
 n.append(extra);
 const method=el('details','analysis-method');method.append(el('summary','','Cómo se calcula'));
 method.append(el('p','muted','Cobertura y recambio por sistema: 35% titulares, 30% profundidad, 20% incertidumbre contractual y hasta 15% profundidad ponderada por relevancia táctica. Las prioridades son criterios editoriales; no son probabilidades ni peticiones oficiales del DT.'));
 method.append(el('p','muted','Cada jugador se asigna una sola vez por sistema. Objetivo de 23 plazas: dos por puesto y tres arqueros. Los canteranos no cubren plazas sénior; el análisis de profundidad puede asignar jugadores de forma distinta al once editorial. La participación verificada de la Liga anterior aporta una señal secundaria de continuidad, no mide calidad deportiva. Solo si todos los asignados son oficiales y tienen PJ completos en una Liga de al menos 12 partidos con calendario completo, se añade hasta 10 puntos por baja participación promedio (menos del 50%). Nunca cambia la prioridad ni la asignación táctica. No se penalizan fichajes nuevos, rumores ni datos faltantes.'));
 for(const source of tacticalSources)method.append(link(source.url,source.label+' ↗'));
 n.append(method,el('p','muted','Modelo propio de planificación · No es una solicitud oficial del entrenador.'));
}
const detailPlayer=p=>detail(p);
function renderTable(){
  const t=$('player-table');clear(t);
  const p=filterPlayers(state.players,$('player-search').value,$('status-filter').value,$('role-filter').value),info=pageInfo(p,playerLimit);
  $('player-count').textContent=info.count+' jugadores';$('player-progress').textContent=info.count?'Mostrando '+info.visible.length+' de '+info.count:'';$('more-players').hidden=!info.more;
  for(const row of info.visible){
    const tr=el('tr'),nm=el('td'),b=el('button','player-link'),identity=el('span','player-list-identity',row.name);b.type='button';
    if(row.age_group)identity.append(el('span','player-age',row.age_group));
    b.append(playerThumbnail(row),identity);
    b.onclick=()=>detail(row);nm.append(b);
    const st=el('td');st.append(badge(row.status));const td=el('td');td.append(link(row.source_url,'Fuente ↗'));
    tr.append(nm,el('td','',row.roles.join(' / ')),st,td);t.append(tr);
  }
  if(!p.length){let r=el('tr');let c=el('td','empty-state','No hay jugadores con esos filtros.');c.colSpan=4;r.append(c);t.append(r)}
}
const claims={
  rumor:'Sondeo / rumor',negociacion:'Posible negociación',acuerdo:'Posible acuerdo',acuerdo_negado:'Acuerdo negado en titular',
  renovacion_pendiente:'Posible renovación pendiente',salida_reportada:'Posible salida',
  descartado:'Posible descarte',oficial:'Posible anuncio de fichaje',
  renovacion_oficial:'Posible anuncio de renovación',salida_oficial:'Posible anuncio de salida',
  unclear:'Sin clasificación'
};
const priorities={
  official_review:'Revisar fuente oficial',possible_change:'Posible cambio',
  possible_conflict:'Posible contradicción',same_state:'Mismo estado',
  before_cutoff:'Anterior al último corte',unlinked:'Sin jugador vinculado',
  ambiguous:'Varios nombres · revisar',unclear:'Indicio no concluyente',
  new_name_review:'Nombre no registrado · verificar',out_of_scope:'Fuera del mercado UC',metadata_review:'Nombre en metadatos · verificar'
};
function reviewPriority(story){
  const a=story.assessment;
  if(!a)return '';
  if(a.priority==='out_of_scope')return a.priority;
  if(a.version>=2&&(story.player_ids.length!==1||a.possible_names?.length||a.metadata_fields?.length)){
    if(Date.parse(story.published_at)<=Date.parse(state.editorial_at))return 'before_cutoff';
    return a.priority;
  }
  if(story.player_ids.length===1){
    const p=state.players.find(x=>x.id===story.player_ids[0]);
    if(p&&Date.parse(story.published_at)<=Date.parse(p.updated_at))return 'before_cutoff';
    if(p&&a.claim===p.status)return 'same_state';
  }
  return a.priority;
}
const reviewLabels={sin_cambio:'Sin cambio de estado',duplicada:'Noticia duplicada',fuera_alcance:'Fuera de alcance',propuesta_pendiente:'Requiere propuesta editorial'};
const storyReview=s=>(Array.isArray(state.news_reviews)?state.news_reviews:[]).find(r=>r.id===s.id);
const isReviewed=s=>s.origin==='editorial'||Boolean(storyReview(s));
const reviewDismissed=s=>['duplicada','fuera_alcance'].includes(storyReview(s)?.decision);
const currentStory=s=>!reviewDismissed(s)&&(s.origin==='editorial'||(s.origin==='feed'&&
  Date.parse(s.published_at)>Date.parse(state.editorial_at)&&
  !['before_cutoff','out_of_scope'].includes(reviewPriority(s))));
const reviewQueue=s=>s.origin==='feed'&&!isReviewed(s)&&currentStory(s);
const unresolved=s=>s.origin==='feed'&&!isReviewed(s)&&(!s.assessment||['unlinked','ambiguous','unclear'].includes(reviewPriority(s)));
function renderMarketMonitor(){
  const n=$('market-monitor');clear(n);
  n.append(el('p','muted','Última comprobación RSS: '+date(state.ingestion?.last_checked_at)),el('p','muted','Corte del plantel: '+date(state.editorial_at)));
  const reviews=Array.isArray(state.news_reviews)?state.news_reviews:[];
  const latest=reviews.map(r=>r.reviewed_at).sort().at(-1);
  if(latest)n.append(el('p','muted','Última revisión de noticias: '+date(latest)));
  const queue=state.news.filter(reviewQueue), names=queue.filter(s=>s.assessment?.possible_names?.length);
  const controls=el('div','monitor-actions');
  for(const [filter,label] of [['review',queue.length+' por revisar'],['names',names.length+' con nombres por verificar']]){
    const b=el('button','secondary',label);b.type='button';b.onclick=()=>{$('news-filter').value=filter;newsLimit=9;if(filter==='review')$('editorial-inbox').open=true;dirtyPages.add('noticias');navigate('noticias')};controls.append(b);
  }
  n.append(controls);
}
let editorialQueueRevision=-1;
function renderEditorialQueue(){
  if(editorialQueueRevision===stateRevision)return;
  editorialQueueRevision=stateRevision;
  const root=$('editorial-queue');clear(root);
  const groups=marketQueue(state);
  $('editorial-queue-count').textContent=groups.length+' grupos';
  root.append(el('p','muted',groups.length+' grupos de revisión · '+groups.reduce((n,g)=>n+g.headlineCount,0)+' detecciones. Los medios pueden repetir la misma fuente; no equivalen a confirmaciones independientes.'));
  if(!groups.length){root.append(el('p','empty-state','Sin novedades pendientes posteriores al corte editorial.'));return}
  const list=el('div','editorial-groups');
  for(const g of groups){
    const card=el('details','editorial-group'), header=el('summary','');
    header.append(el('strong','',g.name==='Identidad por verificar'?g.items[0].story.title:g.name),el('span','editorial-group-count',g.items.length+' reportes'+(g.duplicates?' · '+g.duplicates+' coincidencias':'')));
    card.append(header,el('p','muted','Estado actual: '+(statuses[g.currentStatus]||'Sin ficha vinculada')+' · '+g.publisherCount+' medios / autores visibles'));
    if(g.conflicting)card.append(el('p','status review-possible_conflict','Versiones cruzadas · revisar'));
    else if(g.suggestedStatus)card.append(el('p','status claim','Posible cambio a '+(statuses[g.suggestedStatus]||g.suggestedStatus)+' · por comprobar'));
    for(const i of g.items){
      const row=el('div','editorial-evidence');
      row.append(el('small','muted',i.story.source+' · '+date(i.story.published_at)),el('strong','',i.story.title),el('small','muted',i.source.label+' · '+(priorities[i.priority]||'Por revisar')),link(i.story.url,'Abrir fuente ↗'),el('code','review-reference',i.story.id));
      card.append(row);
    }
    list.append(card);
  }
  root.append(list);
}
function renderNews(){
  renderEditorialQueue();
  const n=$('news-list'), f=$('news-filter').value;
  clear(n);
  const list=state.news.filter(s=>f==='all'||(f==='editorial'&&isReviewed(s))||(f==='feed'&&s.origin==='feed')||(f==='current'&&currentStory(s))||
    (f==='review'&&reviewQueue(s))||(f==='unresolved'&&unresolved(s))||
    (f==='names'&&s.origin==='feed'&&!isReviewed(s)&&s.assessment?.possible_names?.length)||
    (f==='historical'&&s.origin==='feed'&&reviewPriority(s)==='before_cutoff')||
    (f==='outside'&&s.origin==='feed'&&reviewPriority(s)==='out_of_scope'))
    .sort((a,b)=>b.published_at.localeCompare(a.published_at));
  const info=pageInfo(list,newsLimit);
  $('news-count').textContent=info.count+' noticias';
  $('review-count').textContent=state.news.filter(reviewQueue).length;
  $('news-progress').textContent=info.count?'Mostrando '+info.visible.length+' de '+info.count:'';
  $('more-news').hidden=!info.more;
  document.querySelectorAll('[data-news]').forEach(b=>{b.classList.toggle('active',b.dataset.news===f);b.setAttribute('aria-pressed',String(b.dataset.news===f))});
  for(const s of info.visible){
    const card=el('article','news-card'), meta=el('div','meta');
    meta.append(el('span','source',s.source),el('span','',date(s.published_at)));
    card.append(meta,el('h3','',s.title),evidenceParagraph('news-summary',s.summary||'Noticia detectada automáticamente; requiere revisión editorial.'));
    if(isReviewed(s))card.append(el('span','status source-direct','Revisada'));
    else card.append(el('span','status claim','Detectada · por revisar'));
    const review=storyReview(s);
    if(review){
      const r=el('div','review-result');r.append(el('strong','',reviewLabels[review.decision]||'Revisada'),evidenceParagraph('news-summary',review.note),el('small','muted','Revisada: '+date(review.reviewed_at)),link(review.url,'Fuente revisada ↗'));card.append(r);
    }
    if(s.origin==='feed'&&s.assessment&&!review){
      const a=s.assessment,k=reviewPriority(s);
      const tags=el('div','news-tags');
      tags.append(el('span','status review-'+k,priorities[k]||'Por revisar'));
      if(a.claim!=='unclear'&&k!=='out_of_scope')tags.append(el('span','status claim',claims[a.claim]||'Por revisar'));
      const sourceInfo=sourceEvidence(s);if(sourceInfo.kind!=='press')tags.append(el('span','status source-direct',sourceInfo.label));
      if(a.metadata_fields?.length)tags.append(el('span','status source-direct','Metadatos: '+a.metadata_fields.map(x=>x==='excerpt'?'extracto':'slug').join(' + ')));
      if(a.scope==='staff')tags.append(el('span','status claim','Cuerpo técnico'));
      if(a.scope==='other_team')tags.append(el('span','status claim','Otro club / exjugador'));
      card.append(tags);
      if(a.possible_names?.length){
        card.append(el('p','news-baseline','Nombres mencionados, sin ficha confirmada: '+a.possible_names.join(' · ')));
      }
      const linked=state.players.filter(p=>s.player_ids.includes(p.id));
      if(linked.length){
        const group=el('div','news-players');
        for(const p of linked){
          const b=el('button','chip',p.name+' · '+p.roles.join(' / ')+(a.match_methods?.[p.id]==='short_alias'?' · alias':a.match_methods?.[p.id]==='official_excerpt'?' · extracto':a.match_methods?.[p.id]==='official_slug'?' · slug':''));
          b.type='button';b.onclick=()=>detail(p);group.append(b);
        }
        card.append(group);
        if(linked.length===1)card.append(el('p','news-baseline','Estado vigente en el radar: '+statuses[linked[0].status]));
        if(a.metadata_fields?.length)card.append(el('p','news-baseline','La mención en metadatos no confirma que el jugador sea el protagonista del titular.'));
      }
    }else if(s.signal&&!review){
      const flag=badge(s.signal);
      if(s.origin==='feed')flag.textContent='Indicio: '+(statuses[s.signal]||'por revisar');
      card.append(flag);
    }
    card.append(link(s.url,'Leer en la fuente ↗'));
    if(s.origin==='feed'&&!review){const info=el('details','review-reference');info.append(el('summary','','Referencia para revisión editorial'),el('code','',s.id));card.append(info)}
    n.append(card);
  }
  if(!list.length)n.append(el('p','empty-state',f==='review'?'No hay posibles novedades detectadas para revisar.':'No hay noticias en esta categoría.'));
}
let fixtureSignature='', calendarSignature='', previewSignature='';
let countdownNode=null, countdownMatch=null, countdownSignature='', calendarDetailsNode=null, matchInsightsNode=null;
function renderCountdown(now=Date.now()){
  if(!countdownNode)return;
  const remaining=countdownFor(countdownMatch,now),signature=JSON.stringify(remaining);
  countdownNode.hidden=!remaining;
  if(signature===countdownSignature)return;
  countdownSignature=signature;clear(countdownNode);
  if(!remaining)return;
  if(remaining.underMinute){countdownNode.append(el('strong','countdown-soon','Falta menos de un minuto'));return}
  countdownNode.append(el('span','countdown-label','Faltan'));
  const units=el('div','countdown-units');
  for(const [value,label] of [[remaining.days,'días'],[remaining.hours,'h'],[remaining.minutes,'min']]){
    const box=el('div','countdown-unit');
    box.append(el('strong','',String(value).padStart(2,'0')),el('span','',label));units.append(box);
  }
  countdownNode.append(units);
}
function renderCompetitionCalendar(future,pending){
  const n=$('competition-calendar');clear(n);
  const list=el('div','competition-calendar-grid'),more=el('div','competition-calendar-grid');
  for(const [i,m] of [...future,...pending].entries()){
    const card=el('article','calendar-match');
    card.append(matchIdentity(m),el('span','',fixtureDateLabel(m)),
      competitionLabel(m,[m.phase,m.venue||'Estadio por confirmar']),broadcastLabel(m),link(m.source,'Programación oficial ↗'));
    if(m.competitionId!=='liga-primera'&&calendarData.tournaments?.[m.competitionId]){const b=el('button','secondary','Ver fases y programación del torneo');b.type='button';b.onclick=()=>showCompetitionYear(calendarData.season,m.competitionId);card.append(b)}
    (i<6?list:more).append(card);
  }
  if(list.children.length)n.append(list);
  else n.append(el('p','empty-state','Sin próximos encuentros con programación incorporada.'));
  if(more.children.length){const details=el('details','calendar-details');details.append(el('summary','','Ver los '+more.children.length+' partidos restantes'),more);n.append(details)}
  n.append(el('p','muted calendar-coverage',coverageNote(sportingData.calendarCoverage,sportingData.season.year)));
  if(sportingData.calendarCheckedOn)n.append(el('p','muted calendar-checked','Calendario revisado: '+sportingData.calendarCheckedOn.split('-').reverse().join('-')+' · Horas de Chile'));
}
function upcoming(now=Date.now()){return {future:fixturesFor(sportingData,now),pending:undatedFixtures(sportingData)}}
function renderUpcomingCalendar(){
  const {future,pending}=upcoming(),signature=JSON.stringify([future,pending,sportingData.calendarCheckedOn,sportingData.calendarCoverage]);
  if(signature===calendarSignature)return;
  calendarSignature=signature;renderCompetitionCalendar(future,pending);
  renderLeagueFixture($('league-fixture'),calendarData,leagueFixtureSelection);
}
function renderAnalysis(){
  const match=fixturesFor()[0],now=Date.now();
  const signature=JSON.stringify([match,chileDay(now),Math.floor(now/300000),stateRevision,system,mode]);
  if(signature===previewSignature)return;
  const starters=lineup(state.players,mode,slotsFor(system)).starters;
  const preview=buildMatchPreview(h2hCalendars,match,{starters,now});
  renderMatchPreview($('match-preview'),preview,{starters,system,mode,onPlayer:p=>detail(p)});
  previewSignature=signature;
}
function renderFixture(){
  const now=Date.now(),{future,pending}=upcoming(now),match=future[0];
  const signature=JSON.stringify([future,pending,sportingData.calendarCheckedOn,sportingData.calendarCoverage,chileDay(now)]);
  if(signature===fixtureSignature){renderCountdown(now);return}
  const preview=buildMatchPreviewSummary(h2hCalendars,match,{now});
  fixtureSignature=signature;
  const calendarWasOpen=calendarDetailsNode?.open===true;
  const insightsWereOpen=matchInsightsNode?.open===true&&countdownMatch?.id===match?.id;
  countdownMatch=match;countdownNode=null;countdownSignature='';calendarDetailsNode=null;matchInsightsNode=null;
  const n=$('next-match');clear(n);
  const team=(t,id)=>{
    if(t&&!t.crest)return teamIdentity(t,{id,layout:'stack'});
    const box=el('div','match-team'),name=el('strong','',t?.name||'Rival por confirmar');
    const placeholder=()=>el('span','crest-placeholder',t?.short||'?');
    if(t?.crest){
      const img=el('img','team-crest');img.decoding='async';img.src=t.crest;img.alt='Escudo de '+t.name;
      img.onerror=()=>{box.replaceChildren(placeholder(),name)};
      box.append(img);
    }else box.append(placeholder());
    box.append(name);return box;
  };
  const row=el('div','match-teams');
  row.append(team(match?.homeTeam||sportingData.teams.uc,match?.home||'uc'),el('span','match-vs','VS'),team(match?.awayTeam,match?.away));
  n.append(row);
  if(match){
    n.append(el('strong','match-date',fixtureDateLabel(match)),competitionLabel(match,[match.phase,match.venue||'Estadio por confirmar'],'competition-label match-competition'),broadcastLabel(match,{showRights:true}));
    countdownNode=el('div','match-countdown');countdownNode.setAttribute('role','timer');countdownNode.setAttribute('aria-label','Tiempo hasta el próximo partido');
    n.append(countdownNode);renderCountdown(now);
    n.append(link(match.source,'Programación oficial ↗'));
  }else{
    n.append(el('strong','match-date','Fecha y hora por confirmar'),el('p','match-competition','Competición por confirmar'),el('p','muted','Sin encuentro futuro con fecha aproximada en el calendario incorporado.'),link(sportingData.calendarSource,'Consultar calendario ↗'));
  }
  if(future.length>1||pending.length){
    const details=el('details','calendar-details'),list=el('div','calendar-list');
    details.append(el('summary','', 'Ver calendario · '+(future.length+pending.length)+' encuentros'));
    for(const m of [...future,...pending]){
      const card=el('div','calendar-match');
      card.append(matchIdentity(m),el('span','',fixtureDateLabel(m)),competitionLabel(m,[m.phase,m.venue]),broadcastLabel(m),link(m.source,'Fuente oficial ↗'));
      list.append(card);
    }
    details.append(list);details.open=calendarWasOpen;calendarDetailsNode=details;n.append(details);
  }
  if(match){
    const rival=h2hRivals.find(r=>r.id===opponentId(match));
    const insights=el('details','match-insights');
    insights.append(el('summary','','Antecedentes y previa estadística'));
    if(rival)insights.append(createRivalPreview(rivalHistory(h2hCalendars,rival.id),rival,()=>openRivalHistory(rival.id)));
    insights.append(createMatchPreviewLink(preview));insights.open=insightsWereOpen;matchInsightsNode=insights;n.append(insights);
  }
  n.append(el('p','muted calendar-coverage',coverageNote(sportingData.calendarCoverage,sportingData.season.year)));
  if(sportingData.calendarCheckedOn)n.append(el('p','muted calendar-checked','Calendario revisado: '+sportingData.calendarCheckedOn.split('-').reverse().join('-')+' · Horas de Chile'));
}
function renderProfile(n,p,statsOptions={}){
  const bio=profileFor(p),reference=referenceProfileFields(p,bio);
  const fields=el('dl','profile-grid');
  const field=(label,value)=>{const item=el('div','profile-field');item.append(el('dt','',label),el('dd','',value??'Por verificar'));fields.append(item)};
  field('Dorsal 2027',bio.dorsalStatus==='confirmed'?String(bio.dorsal):'Por confirmar');
  field('Dorsal 2026',bio.previousNumber==null?'Sin registro':String(bio.previousNumber)+' · referencia');
  field('Posición',p.roles.map(r=>positionNames[r]||r).join(' / '));
  field('Nacionalidad',nationalityLabel(p.nationality));
  field('Nacimiento',reference.fields.birthDate);
  field('Edad',reference.fields.age);
  field('Altura',reference.fields.heightCm);
  field('Peso',reference.fields.weightKg);
  if(reference.fields.birthCountry)field('País de nacimiento',reference.fields.birthCountry+(reference.apiFields.includes('birthCountry')?' · ref. API':''));
  if(reference.fields.birthPlace)field('Ciudad de nacimiento',reference.fields.birthPlace+(reference.apiFields.includes('birthPlace')?' · ref. API':''));
  field('Pie hábil',bio.preferredFoot);
  field('Contrato',bio.contract);
  n.append(el('h3','detail-section-title','Ficha del jugador'),fields);
  if(bio.source){n.append(link(bio.source,(bio.sourceLabel?'Datos biográficos de referencia · '+bio.sourceLabel:'Datos físicos y dorsal de referencia')+' ↗'));if(bio.sourceNote)n.append(el('p','muted',bio.sourceNote));}
  renderApiProfileEvidence(n,p,bio,reference.ref);
  const evidence=Object.hasOwn(positionEvidence,p.id)?positionEvidence[p.id]:null;
  if(evidence){n.append(el('p','muted','Posición principal según fuente: '+positionNames[evidence.primary]+'. Secundarias: '+evidence.secondary.map(r=>positionNames[r]||r).join(' / ')+'.'),link(evidence.source,'Fuente de posiciones ↗'));}
  n.append(createProfileStatistics(p,{livePlayers:state.players,...statsOptions}));
  if(!official(p))n.append(el('p','muted','La ficha de seguimiento no acredita inscripción en el equipo.'));
}
function renderPortrait(n,p,title,meta){
  const header=el('div','profile-header'), portrait=el('img','profile-portrait'), identity=el('div','profile-identity'); const bio=profileFor(p); portrait.alt=bio.photo?'Fotografía de '+p.name:'Silueta de jugador sin fotografía'; portrait.decoding='async';portrait.src=bio.photo||'players/default.svg'; portrait.onerror=()=>{portrait.onerror=null;portrait.src='players/default.svg';portrait.alt='Silueta de jugador sin fotografía'}; const photoBox=el('div','profile-photo-box');photoBox.append(portrait);identity.append(title,meta);header.append(photoBox,identity);n.append(header);if(bio.photo&&bio.photoSource){const credits=el('details','photo-credits'), toggle=el('summary','photo-credit-toggle','ⓘ'), content=el('div','photo-credit-content');toggle.setAttribute('aria-label','Créditos de fotografía');toggle.title='Créditos de fotografía';content.append(el('strong','','Créditos de fotografía'),link(bio.photoSource,(bio.photoProvider?'':'Fotografía: ')+photoCreditLabel(bio)+' ↗'));const licenseUrl=photoLicenseUrl(bio.photoLicense);if(licenseUrl)content.append(link(licenseUrl,'Licencia '+bio.photoLicense+' ↗'));else if(bio.photoProvider){content.append(el('span','',bio.photoLicense));if(bio.photoTerms)content.append(link(bio.photoTerms,'Condiciones del proveedor ↗'))}if(bio.photoChanges)content.append(el('span','',bio.photoChanges));credits.append(toggle,content);photoBox.append(credits);const fallback=portrait.onerror;portrait.onerror=()=>{fallback();credits.hidden=true};}
}
function detailHistorical(p,scope){
  const n=$('detail-body');clear(n);
  const title=el('h2','',p.name);title.id='detail-title';
  const meta=el('div','detail-meta');meta.append(el('span','status','Plantel '+scope.year),el('span','status',p.roles.map(r=>historicalGroups[r]||r).join(' / ')));
  renderPortrait(n,p,title,meta);
  const grid=el('dl','profile-grid'),bio=profileFor(p),reference=referenceProfileFields(p,bio);
  const fields=[['Posición registrada',p.roles.map(r=>historicalGroups[r]||r).join(' / ')],['Dorsal de referencia',p.number===null?'Sin dato':p.number+' · '+p.numberContext]];
  if(reference.fields.birthDate)fields.push(['Nacimiento',reference.fields.birthDate]);
  if(reference.fields.birthCountry)fields.push(['País de nacimiento',reference.fields.birthCountry+(reference.apiFields.includes('birthCountry')?' · ref. API':'')]);
  if(reference.fields.birthPlace)fields.push(['Ciudad de nacimiento',reference.fields.birthPlace+(reference.apiFields.includes('birthPlace')?' · ref. API':'')]);
  if(bio.source&&bio.previousSeason===Number(scope.year)){
   if(bio.heightCm!=null)fields.push(['Altura de referencia',bio.heightCm+' cm']);
   if(bio.weightKg!=null)fields.push(['Peso de referencia',bio.weightKg+' kg']);
  }
  // Reference measurements from the later API snapshot are not attributed
  // to the historical season and are shown only in the source detail.
  for(const [label,value] of fields){
   const field=el('div','profile-field');field.append(el('dt','',label),el('dd','',value));grid.append(field);
  }
  n.append(el('h3','detail-section-title','Ficha histórica · '+scope.year),grid);
  if(bio.source&&(bio.birthDate||bio.previousSeason===Number(scope.year)))n.append(link(bio.source,'Datos biográficos de referencia'+(bio.sourceLabel?' · '+bio.sourceLabel:'')+' ↗'));
  renderApiProfileEvidence(n,p,bio,reference.ref);
  const sources=el('details','stats-sources');sources.append(el('summary','','Fuentes de la nómina'));
  for(const [i,url] of p.sources.entries())sources.append(link(url,'Fuente '+(i+1)+' ↗'));
  n.append(sources);
  if(p.departureSource)n.append(el('p','muted','Salida comunicada al cierre de 2026.'),link(p.departureSource,'Comunicado oficial ↗'));
  n.append(createProfileStatistics(p,{initialYear:scope.year,initialCompetition:scope.competition,livePlayers:state.players,historical:true}));
  if(!$('details').open)$('details').showModal();
}
function detail(p,statsOptions={}){
  const n=$('detail-body');clear(n);
  const title=el('h2','',p.name);title.id='detail-title';
  const meta=el('div','detail-meta');meta.append(badge(p.status),el('span','status',p.roles.join(' / ')),el('span','status',nationalityLabel(p.nationality)));
  if(p.age_group)meta.append(el('span','status',p.age_group));
  if(p.contradiction)meta.append(el('span','status claim','Versiones cruzadas'));
  renderPortrait(n,p,title,meta);renderProfile(n,p,statsOptions);n.append(el('h3','detail-section-title','Mercado de fichajes'),el('p','muted','Estado revisado: '+date(p.updated_at)),el('p','',p.note),link(p.source_url,'Evidencia del estado ↗'));
  const h=el('div','history');h.append(el('h3','','Historial'));
  const events=state.events.filter(e=>e.player_id===p.id).sort((a,b)=>b.occurred_at.localeCompare(a.occurred_at));
  for(const e of events){const q=el('div','history-entry'),time=el('time','',date(e.occurred_at));time.dateTime=e.occurred_at;q.append(badge(e.status),time,el('p','',e.note),link(e.source_url));h.append(q)}
  if(!events.length)h.append(el('p','muted','Sin movimientos registrados.'));
  n.append(h);
  const related=state.news.filter(s=>s.player_ids.includes(p.id)&&!reviewDismissed(s)&&reviewPriority(s)!=='out_of_scope').sort((a,b)=>b.published_at.localeCompare(a.published_at)).slice(0,6);
  if(related.length){const section=el('div','history');section.append(el('h3','','Noticias vinculadas'),el('p','muted','La coincidencia de noticias no demuestra fuentes independientes ni cambia el estado del jugador.'));for(const story of related){const row=el('div','history-entry');row.append(el('span','status '+(isReviewed(story)?'source-direct':'claim'),isReviewed(story)?'Revisada':'Detectada · por revisar'),el('p','',story.title),el('small','muted',story.source+' · '+date(story.published_at)),link(storyReview(story)?.url||story.url));section.append(row)}n.append(section)}
  if(!$('details').open)$('details').showModal();
}
Object.entries(statuses).forEach(([value,label])=>{let e=el('option','',label);e.value=value;$('status-filter').append(e)});
[...slots.map(s=>s.role),'MO','MC'].forEach(role=>{let e=el('option','',role+' · '+positionNames[role]);e.value=role;$('role-filter').append(e)});
function activateGroup(selector,active){
  document.querySelectorAll(selector).forEach(x=>{x.classList.toggle('active',x===active);x.setAttribute('aria-pressed',String(x===active))});
}
for(const year of seasonsFor()){addOption($('stats-season'),year,year);addOption($('competition-season'),year,year)}
$('competition-season').value=String(calendarData.season);
function refreshCompetitionFilters(){const year=$('competition-season').value;competitionOptions($('results-competition'),year);competitionOptions($('standings-competition'),year,{includeAll:false})}
refreshCompetitionFilters();
for(const rival of h2hRivals)addOption($('h2h-rival'),rival.id,rival.name);
const firstRival=opponentId(fixturesFor()[0]);
$('h2h-rival').value=h2hRivals.some(r=>r.id===firstRival)?firstRival:h2hRivals[0]?.id||'';
addOption($('h2h-season'),'all','Todas las temporadas');
for(const year of h2hCalendars.map(c=>String(c.season)).sort((a,b)=>Number(b)-Number(a)))addOption($('h2h-season'),year,year);
$('h2h-season').value='all';refreshH2hCompetition();
$('h2h-season').addEventListener('change',()=>{refreshH2hCompetition();renderHeadToHead()});
for(const id of ['h2h-rival','h2h-competition'])$(id).addEventListener('change',renderHeadToHead);
$('league-team').value='uc';$('league-venue').value='all';
for(const id of ['league-team','league-venue'])$(id).addEventListener('change',renderLeagueArchive);

$('stats-season').value=String(calendarData.season);
function refreshStatsPositions(){
 const select=$('stats-position'),archive=historicalRosterFor($('stats-season').value),labels=archive?historicalGroups:positionNames;
 select.replaceChildren();addOption(select,'all','Todas las posiciones');
 for(const [role,label] of Object.entries(labels))if(!role.startsWith('MCD-'))addOption(select,role,label);
 select.value=archive?'all':'DC';
}
refreshStatsPositions();$('stats-order').value='name';
competitionOptions($('stats-competition'),$('stats-season').value);
$('stats-season').addEventListener('change',()=>{competitionOptions($('stats-competition'),$('stats-season').value);refreshStatsPositions();renderPlayerComparison()});
for(const id of ['stats-competition','stats-position','stats-order'])$(id).addEventListener('change',renderPlayerComparison);
$('competition-season').addEventListener('change',()=>{refreshCompetitionFilters();renderCompetition()});
for(const id of ['results-competition','standings-competition'])$(id).addEventListener('change',renderCompetition);
$('formation-system').addEventListener('change',()=>{const chosen=$('formation-system').value;if(Object.hasOwn(tacticalRows,chosen)){system=chosen;renderFormation();renderNeeds();dirtyPages.add('analisis')}});
document.querySelectorAll('[data-mode]').forEach(b=>{b.onclick=()=>{mode=b.dataset.mode;activateGroup('[data-mode]',b);renderFormation();renderNeeds();dirtyPages.add('analisis')}});
document.querySelectorAll('[data-view]').forEach(b=>{b.onclick=()=>{view=b.dataset.view;activateGroup('[data-view]',b);renderFormation()}});
function resetPlayerPage(){playerLimit=12;renderTable()}
['player-search','status-filter','role-filter'].forEach(id=>$(id).addEventListener(id==='player-search'?'input':'change',resetPlayerPage));
$('reset-players').onclick=()=>{$('player-search').value='';$('role-filter').value='all';$('status-filter').value='all';resetPlayerPage()};
document.querySelectorAll('[data-stat-filter]').forEach(b=>{b.onclick=()=>{
  $('player-search').value='';$('role-filter').value='all';$('status-filter').value=b.dataset.statFilter;resetPlayerPage();navigate('mercado');
}});
$('more-players').onclick=()=>{playerLimit+=12;renderTable()};
function resetNewsPage(){newsLimit=9;renderNews()}
$('news-filter').onchange=resetNewsPage;
document.querySelectorAll('[data-news]').forEach(b=>{b.onclick=()=>{$('news-filter').value=b.dataset.news;resetNewsPage()}});
$('more-news').onclick=()=>{newsLimit+=9;renderNews()};
$('close-dialog').onclick=()=>$('details').close();
$('details').addEventListener('click',e=>{if(e.target===$('details'))$('details').close()});
const pageRenderers={
  inicio:()=>{renderHome();renderFixture()},
  plantilla:()=>{renderFormation();renderNeeds()},
  mercado:()=>{renderFocus();renderTable();renderMarketMonitor();renderNewsSummary($('market-updates'),5)},
  competicion:()=>{renderUpcomingCalendar();renderCompetition()},
  estadisticas:renderPlayerComparison,
  analisis:renderAnalysis,
  historico:()=>{historyController=mountHistoricalArchive($('historical-archive'));renderHistorySeasons();renderHeadToHead();renderLeagueArchive();renderApiFootballArchive($('api-football-reference'))},
  noticias:renderNews
};
function renderActivePage(){
  const page=activeRoute?.page;
  if(!page)return;
  if(dirtyPages.has(page)){pageRenderers[page]();dirtyPages.delete(page)}
  // A new time window can advance the next fixture without any API changes.
  else if(page==='inicio')renderFixture();
  else if(page==='competicion')renderUpcomingCalendar();
  else if(page==='analisis')renderAnalysis();
}
let activeRoute=null;
function headingFor(route){return $(route.page==='inicio'?'headline':'page-'+route.page)}
function applyNavigation({scroll=true,focus=true}={}){
  const before=activeRoute;
  const route=applyRoute(location.hash,$,document.querySelectorAll('.nav nav a'));
  activeRoute=route;
  // Make the active tab visible in the mobile horizontal menu without page scrolling.
  const tab=[...document.querySelectorAll('.nav nav a')].find(a=>a.getAttribute('aria-current')==='page');
  const nav=tab?.parentElement;
  if(nav?.scrollWidth>nav?.clientWidth&&tab?.getBoundingClientRect&&nav?.getBoundingClientRect){
    const a=tab.getBoundingClientRect(),b=nav.getBoundingClientRect();
    if(a.left<b.left||a.right>b.right)nav.scrollLeft+=a.left+a.width/2-b.left-b.width/2;
  }
  renderActivePage();
  if(route.page==='historico'&&route.target==='enfrentamientos'&&(!before||before.target!==route.target))historyController?.showView('h2h');
  if(route.target==='historial-liga')$('history-legacy').open=true;
  if(focus&&(!before||before.page!==route.page||before.target!==route.target)){
    const target=route.target?$(route.target):headingFor(route);
    if(route.target)target.setAttribute('tabindex','-1');
    target.focus?.({preventScroll:true});
  }
  if(scroll){
    if(route.target)$(route.target).scrollIntoView?.({block:'start',behavior:'instant'});
    else window.scrollTo?.({top:0,behavior:'instant'});
  }
}
function navigate(target){
  const already=String(location.hash).replace(/^#/,'')===target;
  // The browser dispatches hashchange asynchronously; expose the destination now.
  if(!already)location.hash=target;
  applyNavigation();
}
window.addEventListener('hashchange',()=>applyNavigation());
$('skip-link').onclick=e=>{
  e.preventDefault();headingFor(activeRoute||routeForHash(location.hash)).focus?.();
};
document.querySelectorAll('.nav nav a').forEach(a=>a.addEventListener('click',e=>{
  if(e.button===0&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey&&a.getAttribute('href')===location.hash){
    e.preventDefault();applyNavigation();
  }
}));
function showConnection(connected){
  const info=connectionLabel(state.ingestion,connected,hadLiveData);
  $('sync').className='sync '+info.className;
  $('sync').replaceChildren(el('i'),document.createTextNode(' '+info.label));
  $('ingestion-date').textContent=connected&&state.ingestion?.last_checked_at?info.detail+': '+date(state.ingestion.last_checked_at):!connected&&hadLiveData?info.detail+' · '+date(state.ingestion?.last_checked_at||state.editorial_at):info.detail;
}
render();applyNavigation({focus:false});
async function load(){
  if(loading)return;loading=true;
  try{
    const res=await fetch('./api/state',{cache:'no-store'});if(!res.ok)throw Error('API no disponible');
    const data=await res.json();
    if(!Array.isArray(data.players)||!data.players.length||!Array.isArray(data.events)||!Array.isArray(data.news)||!data.editorial_at)throw Error('API sin datos');
    const signature=JSON.stringify(data);
    if(signature!==lastSignature){state={...data,players:enrichPlayers(data.players)};lastSignature=signature;render()}
    hadLiveData=true;showConnection(true);
  }catch{showConnection(false)}finally{loading=false;renderActivePage()}
}
load();
setInterval(()=>{if(!document.hidden)load()},300000);
// This clock only updates local presentation; it never executes API requests.
setInterval(()=>{if(!document.hidden&&activeRoute?.page==='inicio')renderFixture()},30000);
document.addEventListener?.('visibilitychange',()=>{if(!document.hidden)load()});
window.addEventListener('online',()=>load());
