import {tacticalPresentation} from './tactical-lineups.mjs';
import {UC,LEAGUE,display,stat,createArchiveLoader,selectFixtures,standingsMessages,adaptHistoricalDetail,historicalFixtures,scoredFixture,historyBalance,historicalRosterRows} from './historical-archive.mjs';
import {createMatchDetailRenderer} from './api-match-details-ui.mjs';
import {referenceClub,referencePhase} from './api-football-ui.mjs';
import {teamIdentity,matchIdentity} from './team-identity.mjs';
import {matchPortraitFor} from './match-lineup-reference.mjs';
import {careerYears,careerFixtureBounds,auditCareerRow} from './historical-player-career.mjs';
import {renderHistoricalPlayerProfile} from './historical-player-profile-ui.mjs';
import {renderHistoricalPlayerComparison,createPlayerComparisonState} from './historical-player-comparison-ui.mjs';
import {renderHistoricalSearch,createSearchState} from './historical-search-ui.mjs';
import {renderHistoricalRecords} from './historical-records-ui.mjs';
import {initialCoachState} from './historical-coaches.mjs';
import {renderHistoricalCoaches,renderHistoricalCoachProfile} from './historical-coaches-ui.mjs';
import {renderHistoricalSeasonComparison} from './historical-season-comparison-ui.mjs';

const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
const button=(label,fn)=>{const b=el('button','api-detail-link',label);b.type='button';b.addEventListener('click',fn);return b};
const option=(s,v,t)=>{const o=el('option','',t);o.value=String(v);s.append(o)};
const select=label=>{const s=el('select');s.setAttribute('aria-label',label);return s};
const date=iso=>iso?new Intl.DateTimeFormat('es-CL',{dateStyle:'medium',timeZone:'America/Santiago'}).format(new Date(iso)):'Sin fecha';
const statuses={FT:'Finalizado',AET:'Tras prórroga',PEN:'Por penales',NS:'Programado',CANC:'Cancelado',PST:'Aplazado',AWD:'Adjudicado',WO:'No disputado',INT:'Interrumpido',ABD:'Abandonado'};
const rankLabels={topscorers:'Goleadores',topassists:'Asistencias',topyellowcards:'Amarillas',topredcards:'Rojas'};
const rankMetric={topscorers:['goals','total'],topassists:['goals','assists'],topyellowcards:['cards','yellow'],topredcards:['cards','red']};
const mounts=new WeakMap();
const views=[['summary','Resumen'],['matches','Partidos'],['standings','Clasificación'],['roster','Plantel'],['players','Estadísticas'],['h2h','Enfrentamientos'],['compare','Comparar temporadas'],['records','Récords'],['search','Buscar'],['playerComparison','Comparar jugadores'],['coaches','Entrenadores']];
const positions={Goalkeeper:'Arquero',Defender:'Defensa',Midfielder:'Volante',Attacker:'Delantero'};
function table(headers,rows,label){
 const wrap=el('div','api-reference-scroll'),t=el('table','api-reference-table'),head=el('thead'),body=el('tbody'),r=el('tr');
 wrap.tabIndex=0;wrap.setAttribute('aria-label',label);t.setAttribute('aria-label',label);
 for(const h of headers){const cell=el('th','',h);cell.setAttribute('scope','col');r.append(cell)}head.append(r);
 for(const row of rows){const tr=el('tr',row.highlight?'api-reference-uc':'');for(const v of row.values){const td=el('td');if(v&&typeof v==='object')td.append(v);else td.textContent=display(v);tr.append(td)}body.append(tr)}
 t.append(head,body);wrap.append(t);return wrap;
}
function dialogFor(root,title,cls=''){
 const d=el('dialog','api-match-dialog'+(cls?' '+cls:'')),head=el('div','api-match-dialog-top'),body=el('div','api-match-detail-content');
 const heading=el('h2','',title),close=el('button','api-match-close','×');close.type='button';close.setAttribute('aria-label','Cerrar '+title);d.setAttribute('aria-label',title);d.setAttribute('aria-modal','true');
 head.append(heading,close);d.append(head,body);root.append(d);
 let opener=null,revision=0;
 close.addEventListener('click',()=>d.close());
 d.addEventListener('click',e=>{if(e.target===d)d.close()});
 d.addEventListener('close',()=>{revision++;body.replaceChildren();opener?.focus?.({preventScroll:true});opener=null});
 return {body,close(){if(d.open)d.close()},async open(trigger,render){const r=++revision;opener=trigger;body.replaceChildren(el('p','muted','Cargando…'));if(!d.open)d.showModal();d.scrollTop=0;close.focus?.();
   try{await render(body,()=>r===revision&&d.open)}catch{if(r===revision&&d.open)body.replaceChildren(el('p','muted','No se pudo cargar la ficha. Cierra y vuelve a intentarlo.'))}
 }};
}
export function mountHistoricalArchive(root,load=createArchiveLoader()){
 if(!root)return;
 if(mounts.has(root))return mounts.get(root);
 let openView=null,pendingView='summary',pendingRival=null,loading=false;
 const controller={showView(view,rival=null){if(!views.some(([k])=>k===view))return;pendingView=view;if(rival!=null)pendingRival=rival;if(openView){const selected=pendingRival;pendingRival=null;return openView(view,selected)}else if(!loading)begin()}};
 mounts.set(root,controller);
 const host=el('div','dc-history-body'),loadButton=button('Reintentar carga del archivo',begin);
 loadButton.hidden=true;
 root.append(host,loadButton);
 async function begin(){
   if(loading)return;loading=true;loadButton.hidden=true;
   host.replaceChildren(el('p','muted','Cargando archivo histórico…'));
   try{const [index,catalog]=await Promise.all([load('index'),load('catalog')]);start(index,catalog)}
   catch{host.replaceChildren(el('p','muted','Archivo ampliado no disponible. Puedes consultar los registros de referencia anteriores.'));loadButton.hidden=false}
   finally{loading=false}
 }
 begin();return controller;
 function start(index,catalog){
   const map=kind=>new Map(catalog[kind].map(x=>[x.id,x.names[0]]));
   const teams=map('teams'),competitions=map('leagues'),players=map('players');
   const club=(id,fallback)=>referenceClub(id,teams.get(id)||fallback||'Equipo '+id);
   const teamName=(id,fallback)=>club(id,fallback).team.name;
   const compName=id=>({527:'Supercopa de Chile',1220:'Copa de la Liga'})[id]||competitions.get(id)||'Competición '+id;
   const badge=id=>{const c=club(id);return teamIdentity(c.team,{id:c.id})};
   const score=m=>{const h=club(m.home),a=club(m.away);return matchIdentity({home:h.id,away:a.id,homeTeam:h.team,awayTeam:a.team},m.hg!=null&&m.ag!=null?m.hg+' – '+m.ag:'VS','club-match api-reference-score')};
   const matchDialog=dialogFor(root,'Ficha del partido'),profileDialog=dialogFor(root,'Perfil histórico del jugador','dc-career-dialog'),coachDialog=dialogFor(root,'Perfil histórico del entrenador','dc-career-dialog');
   const playerCatalog=new Map(catalog.players.map(p=>[p.id,p]));
   const renderDetail=createMatchDetailRenderer({table,teamName,teamBadge:badge,scoreCard:score,phase:r=>referencePhase(r||'Sin fase'),competitionName:compName,openPlayer:showPlayer,openCoach:showCoach});
   const filters=el('div','dc-history-filters'),year=select('Temporada histórica'),team=select('Equipo histórico'),comp=select('Competición histórica'),output=el('div','dc-history-output');
   const tabs=el('div','dc-history-tabs'),tabButtons=new Map();
   tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Vistas del histórico');
   for(const [key,label] of views){const b=button(label,()=>switchView(key));b.className='dc-history-tab';tabButtons.set(key,b);tabs.append(b)}
   const field=(label,input)=>{const f=el('label','dc-history-field');f.append(el('span','',label),input);return f};
   const yearField=field('Temporada',year),teamField=field('Equipo',team),compField=field('Competición',comp);
   const scope=select('Período de enfrentamientos'),rival=select('Rival histórico'),scopeField=field('Período',scope),rivalField=field('Rival',rival);
   option(scope,'all','Todas las temporadas');option(scope,'year','Temporada seleccionada');scope.value='all';
   for(const s of index.seasons)option(year,s.season,s.season);
   year.value=String(index.seasons[0].season);
   filters.append(yearField,teamField,compField,scopeField,rivalField);
   const heading=el('h2','dc-history-season-title'),source=el('p','muted dc-history-source','Fuente: API-Football · archivo de referencia 2018–2026. Primera División y otras competiciones de la UC disponibles.');
   output.setAttribute('aria-live','polite');
   host.replaceChildren(heading,filters,tabs,output,source);
   let season=null,revision=0,page=1,view=pendingView,preferredTeam=String(UC),preferredComp='all',preferredRival=pendingRival,statsSort='minutes',statsView='players',searchText='';
   const comparisonState={scope:'league',metric:'winRate',a:index.seasons[0].season,b:index.seasons[1]?.season??index.seasons[0].season};
   const recordsState={year:'all',competition:'league',view:'team',metric:'g',minRival:5,a:null,b:null};
   const historicalSearchState=createSearchState();
   const playerComparisonState=createPlayerComparisonState(index.seasons.map(s=>s.season));
   const coachState=initialCoachState();
   function controls(){
     const h2h=view==='h2h',compare=view==='compare';
     filters.hidden=compare||view==='records'||view==='search'||view==='playerComparison'||view==='coaches';
     for(const [key,b] of tabButtons)b.setAttribute('aria-pressed',String(key===view));
     teamField.hidden=compField.hidden=view==='standings'||(view==='players'&&statsView==='rankings');
     if(team.children[0])team.children[0].disabled=h2h;
     scopeField.hidden=rivalField.hidden=!h2h;yearField.hidden=h2h&&scope.value==='all';
     heading.textContent=view==='coaches'?'Entrenadores históricos':view==='playerComparison'?'Comparación de jugadores':view==='search'?'Buscador histórico':view==='records'?'Récords históricos':compare?'Comparación histórica':h2h?'Historial de enfrentamientos':'Temporada '+year.value;
   }
   function switchView(next,rivalId=null){
     view=next;page=1;searchText='';if(rivalId!=null){preferredRival=rivalId;preferredTeam=String(UC);preferredComp='all';scope.value='all';if(season){team.value=String(UC);comp.value='all'}}
     if(season&&view!=='h2h'&&view!=='compare'&&view!=='records'&&view!=='search'&&view!=='playerComparison'&&view!=='coaches'){setSeasonTeams(season);updateCompetitions(season.fixtures)}
     controls();if(season)return render();
   }
   pendingRival=null;openView=switchView;controls();
   function showPlayer(id,name,trigger,contextYear){
     if(!Number.isSafeInteger(id)||id<=0)return;
     const years=careerYears(index.seasons.map(s=>s.season),playerCatalog.get(id)?.seasons,contextYear);
     const open=()=>profileDialog.open(trigger,(body,current)=>renderHistoricalPlayerProfile(body,{
       id,name:name||players.get(id)||'Jugador '+id,years,load,current,onRetry:open,
       teamName,teamBadge:badge,competitionName:compName,table
     }));
     return open();
   }
   function showCoach(id,trigger,club='all',year='all',competition='all'){
     if(!Number.isSafeInteger(id)||id<=0)return;
     return coachDialog.open(trigger,async(body,current)=>{
       const data=await load('coaches');if(!current())return;
       renderHistoricalCoachProfile(body,{data,id,club,year,competition,table,teamName,teamBadge:badge,competitionName:compName,matchDetailButton:m=>matchDetailButton(m,()=>coachDialog.close())});
     });
   }
   const playerLabel=(id,name,contextYear=season?.season)=>{
     const label=el('span','dc-history-player'),img=el('img','api-lineup-portrait'),p=matchPortraitFor(id);
     img.src=p?.photo.photo||'players/default.svg';img.alt='';img.loading='lazy';img.onerror=()=>{img.onerror=null;img.src='players/default.svg'};
     const b=button(name||players.get(id)||'Jugador '+id,()=>showPlayer(id,name,b,contextYear));
     if(!Number.isSafeInteger(id)||id<=0)b.disabled=true;
     label.append(img,b);return label;
   };
   function setOptions(s,ids,allLabel,name,preferred){
     s.replaceChildren();option(s,'all',allLabel);for(const id of ids)option(s,id,name(id));
     s.value=ids.some(id=>String(id)===String(preferred))?String(preferred):'all';
   }
   const sortedTeams=ids=>[...new Set(ids)].sort((a,b)=>teamName(a).localeCompare(teamName(b),'es'));
   const currentRows=()=>selectFixtures(historicalFixtures([season]).rows,team.value,comp.value);
   function setSeasonTeams(s){
     const ids=sortedTeams(s.fixtures.flatMap(m=>[m.home,m.away]));
     setOptions(team,ids,'Todos los equipos',teamName,preferredTeam);
     if(preferredTeam!=='all'&&team.value==='all'&&ids.includes(UC))team.value=String(UC);
   }
   function updateCompetitions(rows,preferred=preferredComp){
     setOptions(comp,[...new Set(selectFixtures(rows,team.value,'all').map(m=>m.competition))].sort((a,b)=>a===LEAGUE?-1:b===LEAGUE?1:compName(a).localeCompare(compName(b),'es')),'Todas las competiciones',compName,preferred);
   }
   async function changeYear(){
     const r=++revision,y=Number(year.value);season=null;controls();output.replaceChildren(el('p','muted','Cargando temporada…'));
     // Keep controls stable while requests are in flight; late responses cannot replace a newer season.
     try{const s=await load('season',y);if(r!==revision)return;season=s;
       setSeasonTeams(s);
       updateCompetitions(s.fixtures);page=1;await render();
     }catch{if(r===revision)output.replaceChildren(el('p','muted','No se pudo cargar la temporada.'),button('Reintentar',changeYear))}
   }
   function matchDetailButton(m,beforeOpen){
     if(!m.detail)return el('span','muted','Sin ficha');
     const b=button('Ver ficha del partido',()=>{beforeOpen?.();return matchDialog.open(b,async(body,current)=>{const d=await load('detail',m.season,m.id);if(!current())return;const adapted=adaptHistoricalDetail(d);const needsReference=adapted.lineups.some(l=>{const p=tacticalPresentation(l,m.id,{season:m.season,individualStats:adapted.individualStats});return !['reviewed','provider'].includes(p.kind)&&!p.sourceLines&&!p.note});adapted.positionContext={season:m.season,individualStats:adapted.individualStats};if(needsReference){let reference=null;try{reference=await load('positionReference',m.season)}catch{/* Match positions still available offline. */}adapted.positionContext={season:m.season,reference,individualStats:adapted.individualStats}}if(current())renderDetail(adapted,body)})});return b;
   }
   function matchCard(m){
     const card=el('article','api-reference-match dc-history-match'),top=el('div','dc-history-match-top');
     top.append(el('small','muted',date(m.date)+' · '+(statuses[m.status?.short]||display(m.status?.short))));
     if(team.value!=='all'&&scoredFixture(m)&&(m.home===Number(team.value)||m.away===Number(team.value))){
       const result=historyBalance([m],team.value),k=result.wins?'V':result.draws?'E':'D',chip=el('span','dc-history-result dc-history-result-'+k,k);
       chip.setAttribute('aria-label',({V:'Victoria',E:'Empate',D:'Derrota'})[k]);top.append(chip);
     }
     card.append(top,score({...m,hg:m.goals?.home,ag:m.goals?.away}),el('p','muted dc-history-match-meta',(view==='h2h'?'Temporada '+m.season+' · ':'')+compName(m.competition)+' · '+referencePhase(m.round||'Sin fase')));
     if(m.venue?.name)card.append(el('p','muted dc-history-match-meta',m.venue.name));
     if(m.status?.short==='PEN'&&m.score?.penalty?.home!=null&&m.score?.penalty?.away!=null)card.append(el('p','muted dc-history-match-meta','Penales: '+m.score.penalty.home+' – '+m.score.penalty.away));
     if(m.detail)card.append(matchDetailButton(m));
     return card;
   }
   function metrics(items){const grid=el('div','dc-history-metrics');for(const [label,value,tone] of items){const c=el('div','dc-history-metric'+(tone?' '+tone:''));c.append(el('strong','',display(value)),el('span','',label));grid.append(c)}return grid}
   function balanceBlock(rows,teamId){
     const b=historyBalance(rows,teamId),wrap=el('div','dc-history-balance');
     wrap.append(metrics([['Partidos',b.played],['Victorias',b.wins,'win'],['Empates',b.draws,'draw'],['Derrotas',b.losses,'loss'],['GF',b.gf],['GC',b.ga]]));
     if(b.played){const bar=el('div','dc-history-balance-bar');bar.setAttribute('aria-label',b.wins+' victorias, '+b.draws+' empates, '+b.losses+' derrotas');
       for(const [k,n] of [['win',b.wins],['draw',b.draws],['loss',b.losses]])if(n){const part=el('span',k);part.style.flexGrow=String(n);bar.append(part)}
       wrap.append(bar)}
     return wrap;
   }
   function matchList(rows,limit=24,paginate=true){
     const wrap=el('div'),list=el('div','api-reference-matches dc-history-matches'),total=Math.max(1,Math.ceil(rows.length/limit));
     page=Math.min(Math.max(1,page),total);
     for(const m of rows.slice(paginate?(page-1)*limit:0,paginate?page*limit:limit))list.append(matchCard(m));
     if(!rows.length)list.append(el('p','muted','Sin partidos para estos filtros.'));
     wrap.append(list);
     if(paginate&&total>1){const nav=el('div','dc-history-pagination'),prev=button('Anterior',()=>{page--;render()}),next=button('Siguiente',()=>{page++;render()});prev.disabled=page<=1;next.disabled=page>=total;nav.append(prev,el('span','',page+' / '+total),next);wrap.append(nav)}
     return wrap;
   }
   async function render(){
     if(!season)return;
     const s=season,r=++revision;
     controls();
     if(view==='summary'){
       const rows=currentRows(),completed=rows.filter(scoredFixture),selected=team.value!=='all';
       const title=el('h3','',selected?teamName(Number(team.value)):'Todos los equipos');
       output.replaceChildren(title,el('p','muted',rows.length+' encuentros registrados · '+completed.length+' con marcador final'));
       if(selected)output.append(balanceBlock(rows,team.value));
       else output.append(metrics([['Encuentros',rows.length],['Con marcador final',completed.length],['Goles',completed.reduce((sum,m)=>sum+m.goals.home+m.goals.away,0)]]));
       if(selected&&(comp.value==='all'||comp.value===String(LEAGUE))){
         const found=s.standings.flat().filter(t=>t.team.id===Number(team.value));
         if(found.length===1){const t=found[0],card=el('div','dc-history-standing-summary');card.append(el('h3','','Primera División'),metrics([['Posición',t.rank==null?null:t.rank+'°'],['Puntos',t.points],['PJ',t.all?.played]]),el('p','muted',standingsMessages[s.standingsState]||'Tabla de referencia del proveedor.'),button('Ver clasificación',()=>switchView('standings')));output.append(card)}
       }
       output.append(el('h3','','Últimos partidos'),matchList(completed,4,false),button('Ver todos los partidos',()=>switchView('matches')));
     }else if(view==='matches'){
       const rows=currentRows();
       output.replaceChildren(el('h3','','Partidos'),el('p','muted',rows.length+' encuentros · '+rows.filter(scoredFixture).length+' con marcador final'),matchList(rows));
     }else if(view==='coaches'){
       output.replaceChildren(el('p','muted','Cargando entrenadores históricos…'));
       try{const data=await load('coaches');if(r!==revision)return;
         renderHistoricalCoaches(output,{data,state:coachState,table,teamName,teamBadge:badge,competitionName:compName,openCoach:showCoach});
       }catch{if(r===revision)output.replaceChildren(el('p','muted','No se pudieron cargar los entrenadores.'),button('Reintentar',render))}
     }else if(view==='playerComparison'){
       output.replaceChildren(el('p','muted','Cargando comparador de jugadores…'));
       try{const data=await load('playerComparison');if(r!==revision)return;
         renderHistoricalPlayerComparison(output,{data,state:playerComparisonState,table,teamName,teamBadge:badge,competitionName:compName,playerLabel});
       }catch{if(r===revision)output.replaceChildren(el('p','muted','No se pudo cargar el comparador de jugadores.'),button('Reintentar',render))}
     }else if(view==='search'){
       output.replaceChildren(el('p','muted','Cargando buscador histórico…'));
       try{const data=await load('search');if(r!==revision)return;
         renderHistoricalSearch(output,{data,catalog,state:historicalSearchState,table,teamName,teamBadge:badge,competitionName:compName,phase:referencePhase,playerLabel,scoreCard:score,matchDetailButton});
       }catch{if(r===revision)output.replaceChildren(el('p','muted','No se pudo cargar el buscador histórico.'),button('Reintentar',render))}
     }else if(view==='records'){
       output.replaceChildren(el('p','muted','Cargando récords del archivo…'));
       try{const data=await load('records');if(r!==revision)return;
         renderHistoricalRecords(output,{data,state:recordsState,table,teamName,teamBadge:badge,competitionName:compName,playerName:id=>players.get(id)||'Jugador '+id,playerLabel,matchDetailButton,openCoach:showCoach});
       }catch{if(r===revision)output.replaceChildren(el('p','muted','No se pudieron cargar los récords históricos.'),button('Reintentar',render))}
     }else if(view==='compare'){
       output.replaceChildren(el('p','muted','Cargando temporadas para comparar…'));
       const years=index.seasons.map(v=>v.season);
       const all=await Promise.allSettled(years.map(y=>y===s.season?s:load('season',y)));
       if(r!==revision)return;
       renderHistoricalSeasonComparison(output,{seasons:all.flatMap(x=>x.status==='fulfilled'?[x.value]:[]),years,competitionName:compName,table,onRetry:render,state:comparisonState});
     }else if(view==='h2h'){
       output.replaceChildren(el('p','muted','Cargando enfrentamientos…'));
       const years=scope.value==='all'?index.seasons.map(v=>v.season):[s.season];
       const all=await Promise.allSettled(years.map(y=>y===s.season?s:load('season',y)));
       if(r!==revision)return;
       const loaded=all.flatMap(x=>x.status==='fulfilled'?[x.value]:[]),{rows,conflicts}=historicalFixtures(loaded);
       // A head-to-head is always a comparison between two concrete clubs.
       const availableTeams=sortedTeams(rows.flatMap(m=>[m.home,m.away]));
       setOptions(team,availableTeams,'Seleccionar equipo',teamName,preferredTeam);
       if(team.value==='all')team.value=String(availableTeams.includes(UC)?UC:availableTeams[0]??'all');
       if(team.children[0])team.children[0].disabled=true;
       const base=Number(team.value),teamRows=selectFixtures(rows,team.value,'all');
       updateCompetitions(rows);
       // Keep the selected opponent across competition filters, including zero-match results.
       const opponents=sortedTeams(teamRows.map(m=>m.home===base?m.away:m.home));
       const requested=[...teams.keys()].find(id=>id!==base&&(String(id)===String(preferredRival)||club(id).id===preferredRival));
       if(requested!=null&&!opponents.includes(requested))opponents.push(requested);
       rival.replaceChildren();for(const id of sortedTeams(opponents))option(rival,id,teamName(id));
       rival.value=String(requested??(opponents.includes(2315)?2315:opponents[0]??''));rival.disabled=!opponents.length;
       const games=selectFixtures(teamRows,team.value,comp.value).filter(m=>m.home===Number(rival.value)||m.away===Number(rival.value)),valid=games.filter(scoredFixture);
       output.replaceChildren(el('h3','',opponents.length?teamName(base)+' vs '+teamName(Number(rival.value)):'Sin rivales disponibles'),el('p','muted','Temporadas consultadas: '+(loaded.map(x=>x.season).join(', ')||'ninguna')+' · '+valid.length+' partidos con marcador final. Cobertura del archivo, no de toda la historia del club.'));
       if(loaded.length<years.length)output.append(el('p','dc-history-warning','Cobertura incompleta: '+(years.length-loaded.length)+' temporadas no disponibles.'),button('Reintentar',render));
       if(conflicts.length)output.append(el('p','dc-history-warning',conflicts.length+' identificadores de partido con datos contradictorios excluidos del conjunto.'));
       output.append(balanceBlock(games,team.value));
       const splits=el('div','dc-history-splits');for(const [label,subset] of [['Local',games.filter(m=>m.home===base)],['Visitante',games.filter(m=>m.away===base)]]){const b=historyBalance(subset,team.value),card=el('div','dc-history-split');card.append(el('h4','',label),el('strong','',b.played?Math.round(b.wins/b.played*100)+'%':'—'),el('p','muted',b.played+' PJ · '+b.wins+' V · '+b.draws+' E · '+b.losses+' D'),el('p','muted','GF '+b.gf+' · GC '+b.ga));splits.append(card)}
       output.append(splits,el('p','muted','Localía según el fixture; los penales no cambian el balance de victorias, empates y derrotas.'),el('h3','','Enfrentamientos registrados'),matchList(games));
     }else if(view==='standings'){
       output.replaceChildren(el('p','muted',standingsMessages[s.standingsState]||'Tabla de referencia del proveedor.'));
       for(const group of s.standings){
         if(group[0]?.group)output.append(el('h4','',group[0].group));
         output.append(table(['Pos.','Equipo','PJ','PG','PE','PP','GF','GC','DG','Pts'],group.map(t=>({highlight:t.team.id===UC,values:[t.rank,badge(t.team.id),t.all.played,t.all.win,t.all.draw,t.all.lose,t.all.goals.for,t.all.goals.against,t.goalsDiff,t.points]})),'Tabla del proveedor'));
       }
       if(s.standingsReview.length){const detail=el('details','api-reference-group');detail.append(el('summary','',s.standingsReview.length+' filas con diferencias'),table(['Equipo','Métrica','Tabla','Resultados listados'],s.standingsReview.flatMap(r=>Object.entries(r.differences).map(([k,v])=>({values:[teamName(r.team),({played:'PJ',win:'PG',draw:'PE',lose:'PP',gf:'GF',ga:'GC'})[k],v.table,v.finalFixtures]}))),'Revisión de tabla'));output.append(detail)}
     }else if(view==='players'&&statsView==='rankings'){
       output.replaceChildren(statsControls(),el('p','muted','Orden original del proveedor para Primera División. No se recalculan posiciones.'));
       for(const [k,label] of Object.entries(rankLabels)){
         const group=el('details','api-reference-group'),rows=s.rankings[k]?.rows??[];
         group.append(el('summary','',label),table(['Pos.','Jugador','Equipo',label],rows.flatMap(row=>row.statistics.length?row.statistics.map(v=>({values:[row.rank,playerLabel(row.player.id,row.player.name),badge(v.team.id),stat(v.metrics,...rankMetric[k])]})):[{values:[row.rank,playerLabel(row.player.id,row.player.name),'—','—']}]),label));output.append(group);
       }
     }else if(view==='roster'){
       output.replaceChildren(el('p','muted','Cargando plantel histórico…'));
       try{const d=await load('players',s.season);if(r!==revision)return;
         const rows=historicalRosterRows(d.rows.filter(v=>(team.value==='all'||v.team===Number(team.value))&&(comp.value==='all'||v.competition===Number(comp.value))));
         const target=el('div'),search=el('input','dc-history-search');search.type='search';search.placeholder='Buscar jugador';search.setAttribute('aria-label','Buscar jugador histórico');search.value=searchText;
         function update(){
           const filtered=rows.filter(v=>(players.get(v.player)||'Jugador '+v.player).toLocaleLowerCase('es').includes(searchText.toLocaleLowerCase('es'))).sort((a,b)=>(players.get(a.player)||'').localeCompare(players.get(b.player)||'','es'));
           const total=Math.max(1,Math.ceil(filtered.length/36));page=Math.min(page,total);
           const cards=el('div','dc-history-roster');for(const v of filtered.slice((page-1)*36,page*36)){
             const card=el('article','dc-history-roster-card');card.append(playerLabel(v.player),el('p','muted',teamName(v.team)+' · '+(v.positions.map(p=>positions[p]||p).join(' / ')||'Posición sin dato')),el('p','muted',v.competitions.map(compName).join(' · ')));cards.append(card)}
           target.replaceChildren(el('p','muted',filtered.length+' jugadores registrados'),cards);
           if(total>1){const nav=el('div','dc-history-pagination'),prev=button('Anterior',()=>{page--;update()}),next=button('Siguiente',()=>{page++;update()});prev.disabled=page<=1;next.disabled=page>=total;nav.append(prev,el('span','',page+' / '+total),next);target.append(nav)}
         }
         search.addEventListener('input',()=>{searchText=search.value;page=1;update()});output.replaceChildren(el('p','muted','Jugadores registrados por el proveedor en la temporada; no equivale a una nómina oficial completa.'),search,target);update();
       }catch{if(r===revision)output.replaceChildren(el('p','muted','No se pudo cargar el plantel.'),button('Reintentar',render))}
     }else{
       output.replaceChildren(el('p','muted','Cargando estadísticas de jugadores…'));
       try{const d=await load('players',s.season);if(r!==revision)return;
         const rows=d.rows.filter(v=>(team.value==='all'||v.team===Number(team.value))&&(comp.value==='all'||v.competition===Number(comp.value)));
         const sort=select('Orden de estadísticas'),target=el('div'),calendar=careerFixtureBounds([s]);
         const checked=rows.map(v=>({...v,audit:auditCareerRow(v,s.season,calendar)}));
         for(const [k,v] of [['minutes','Minutos'],['appearences','Partidos'],['goals','Goles'],['assists','Asistencias']])option(sort,k,v);
         function update(){const get=(v,k)=>v.audit.values[({appearences:'played',lineups:'starts'})[k]||k];
           const ordered=checked.slice().sort((a,b)=>(get(a,sort.value)==null)-(get(b,sort.value)==null)||(get(b,sort.value)??0)-(get(a,sort.value)??0)||a.player-b.player);
           const total=Math.max(1,Math.ceil(ordered.length/50));page=Math.min(page,total);
           target.replaceChildren(table(['Jugador','Equipo','Competición','PJ','Tit.','Min.','G','A','Observación'],ordered.slice((page-1)*50,page*50).map(v=>({highlight:v.team===UC,values:[playerLabel(v.player),badge(v.team),compName(v.competition),get(v,'appearences'),get(v,'lineups'),get(v,'minutes'),get(v,'goals'),get(v,'assists'),v.audit.review||'—']})),'Estadísticas de temporada'));
           const nav=el('div','dc-history-pagination'),prev=button('Anterior',()=>{page--;update()}),next=button('Siguiente',()=>{page++;update()});prev.disabled=page<=1;next.disabled=page>=total;nav.append(prev,el('span','',page+' / '+total),next);target.append(nav);
         }
         sort.value=statsSort;sort.addEventListener('change',()=>{statsSort=sort.value;page=1;update()});output.replaceChildren(statsControls(),el('p','muted',rows.length+' registros por jugador, equipo y competición. Sin acumulación entre competiciones. — = sin dato; registros en conflicto o incompatibles con el calendario quedan excluidos. No se certifican cifras oficiales.'),sort,target);update();
       }catch{if(r===revision)output.replaceChildren(el('p','muted','No se pudieron cargar las estadísticas.'),button('Reintentar',render))}
     }
   }
   function statsControls(){const g=el('div','dc-history-subtabs');g.setAttribute('role','group');g.setAttribute('aria-label','Tipo de estadísticas');for(const [k,label] of [['players','Por jugador'],['rankings','Rankings de liga']]){const b=button(label,()=>{statsView=k;page=1;render()});b.setAttribute('aria-pressed',String(k===statsView));g.append(b)}return g}
   year.addEventListener('change',changeYear);
   team.addEventListener('change',()=>{preferredTeam=team.value;preferredRival=null;preferredComp='all';if(season&&view!=='h2h'&&view!=='compare'&&view!=='records'&&view!=='search'&&view!=='playerComparison')updateCompetitions(season.fixtures);page=1;render()});
   comp.addEventListener('change',()=>{preferredComp=comp.value;page=1;render()});
   scope.addEventListener('change',()=>{page=1;render()});
   rival.addEventListener('change',()=>{preferredRival=rival.value;page=1;render()});
   changeYear();
 }
}
