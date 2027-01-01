import {tacticalPresentation} from './tactical-lineups.mjs';
import {apiMatchDetails as data} from './api-match-details-data.mjs';
import {apiFootballArchive as archive} from './api-football-data.mjs';
import {matchPortraitFor,lineupAnnotations,eventBadgeGroups,eventMinute,matchEventKinds} from './match-lineup-reference.mjs';
import {photoCreditLabel,photoLicenseUrl} from './players-data.mjs';
import {matchTeamComparison,comparisonText} from './match-team-comparison.mjs';
import {individualGroups,individualLabels,individualText,matchPlayerPerformance} from './match-player-performance.mjs';
import {detailedFixtures,detailedPlayers,sortDetailedPlayers,metricText,collectiveSummary,detailMetrics,teamMetrics,referenceDiscrepancies} from './api-match-details.mjs';

const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
const option=(select,value,label)=>{const o=el('option','',label);o.value=String(value);select.append(o)};
const fmt=(v,digits=1)=>v==null?'—':v.toLocaleString('es-CL',{maximumFractionDigits:digits});
const date=iso=>new Intl.DateTimeFormat('es-CL',{dateStyle:'medium',timeZone:'America/Santiago'}).format(new Date(iso));
const positions={G:'ARQ',D:'DEF',M:'VOL',F:'DEL'};
const names=new Map(data.players.map(p=>[p.id,p.name]));
const eventLabels={Goal:'Gol',Card:'Tarjeta',subst:'Cambio',Var:'VAR'};
const detailsLabels={'Normal Goal':'Gol','Own Goal':'Autogol','Penalty':'Penal','Yellow Card':'Amarilla','Red Card':'Roja','Goal cancelled':'Gol anulado','Penalty confirmed':'Penal confirmado','Penalty cancelled':'Penal anulado','Card upgrade':'Revisión de tarjeta'};
const valueCell=(v,m)=>{const x=el('span','api-detail-value',v);const label=m.known+'/'+m.total+' con dato';x.setAttribute('title',label);if(!m.complete&&m.total>0)x.append(el('small','muted',label));return x};

export function renderMatchDetailSection(root,{table,teamName,teamBadge,scoreCard,playerLabel,phase}){
 const wrapper=el('details','api-reference-group api-match-detail-section');
 const filters=el('div','api-reference-filters'),scope=el('select'),sort=el('select'),summary=el('div'),rank=el('div');
 wrapper.append(el('summary','','Estadísticas por partido · temporada 2024'));
 wrapper.append(el('p','muted','Referencia API-Football: alineaciones, goles, cambios y estadísticas por encuentro. No sustituye datos oficiales.'));
 scope.setAttribute('aria-label','Competición de estadísticas por partido');sort.setAttribute('aria-label','Ordenar estadísticas por partido');
 option(scope,'all','Todas las competiciones UC');
 for(const [id,label] of Object.entries(archive.competitions))option(scope,id,label);
 for(const [id,label] of Object.entries(detailMetrics))option(sort,id,label);
 scope.value='all';sort.value='goals';filters.append(scope,sort);
 wrapper.append(filters,summary,el('h3','','Rendimiento individual'),rank);
 const foot=el('p','muted','≥ = acumulado parcial. — = sin dato suficiente. La cobertura parcial se indica debajo de cada valor. Minutos reportados por la API (pueden incluir descuentos); G/90 requiere minutos completos y al menos 450. Asistencias: valores explícitos y eventos documentados, sin sumar dos veces; los nulos no son cero. Tarjetas de la tabla: estadísticas de participantes, no todos los eventos disciplinarios.');
 wrapper.append(foot);
 const discrepancies=referenceDiscrepancies(),audit=el('details','api-reference-group');
 audit.append(el('summary','','Contraste de endpoints · '+discrepancies.length+' jugadores con diferencias'),
   el('p','muted','Liga 2024: solo coincidencias de ID exacto y métricas completas por encuentro. Las diferencias requieren revisión; los totales no se combinan.'),
   table(['Jugador','Métrica','Total del proveedor','Por partido'],discrepancies.flatMap(p=>p.differences.map(d=>({values:[p.name,detailMetrics[d.key]||d.key,d.season,d.matches]}))),'Diferencias entre endpoints API-Football'));
 wrapper.append(audit);
 const matchSelect=el('select'),matchContent=el('div','api-match-detail-content'),explorer=el('div','api-reference-group api-match-picker');
 const openButton=el('button','api-match-open','Abrir ficha del partido');openButton.type='button';
 explorer.append(el('h3','','Ficha de partido'));
 matchSelect.setAttribute('aria-label','Partido de referencia 2024');explorer.append(matchSelect,openButton);wrapper.append(explorer);
 const dialog=el('dialog','api-match-dialog'),heading=el('h2','','Ficha del partido'),close=el('button','api-match-close','×');
 heading.id='api-match-dialog-title';dialog.setAttribute('aria-labelledby',heading.id);dialog.setAttribute('aria-modal','true');
 close.type='button';close.setAttribute('aria-label','Cerrar ficha del partido');
 const top=el('div','api-match-dialog-top');top.append(heading,close);dialog.append(top,matchContent);
 let opener=null;
 close.addEventListener('click',()=>dialog.close());
 dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close()});
 dialog.addEventListener('close',()=>{matchContent.replaceChildren();opener?.focus?.({preventScroll:true});opener=null});
 openButton.addEventListener('click',()=>openMatch(Number(matchSelect.value),openButton));
 function renderRanking(){
   const list=detailedFixtures(scope.value),rows=detailedPlayers(list);
   const appearances=rows.reduce((a,p)=>a+p.metrics.played.value,0);
   const minutes=rows.reduce((a,p)=>a+p.metrics.minutes.known,0);
   const goals=rows.reduce((a,p)=>a+p.metrics.goals.value,0);
   const assists=rows.reduce((a,p)=>a+(p.metrics.assists.value??0),0);
   const stats=el('div','result-metrics');
   for(const [label,v] of [['Partidos',list.length],['Jugadores utilizados',rows.filter(p=>p.metrics.played.value>0).length],['Goles conciliados',goals],['Asistencias registradas',assists]]){
     const card=el('div','result-metric');card.append(el('strong','',v),el('small','',label));stats.append(card);
   }
   summary.replaceChildren(stats,el('p','muted','Minutos: '+minutes+'/'+appearances+' participaciones con dato · '+list.filter(m=>Object.keys(m.teamStats).length).length+'/'+list.length+' partidos con estadísticas colectivas.'));
   const collective=el('div','api-detail-collective'),aggregate=collectiveSummary(list);
   for(const [k,label] of Object.entries(teamMetrics)){
     const m=aggregate[k],card=el('div','api-detail-metric');
     card.append(el('small','muted',label),el('strong','',fmt(m.value)+(k==='possession'&&m.value!=null?'%':'')),el('small','muted',m.known+'/'+m.total+' PJ'));collective.append(card);
   }
   summary.append(el('h3','','Promedios colectivos por partido con dato'),collective);
   const keys=['played','starts','goals','assists','minutes','goals90',...Object.keys(detailMetrics).filter(k=>!['played','starts','goals','assists','minutes','goals90'].includes(k))];
   const listRows=sortDetailedPlayers(rows.filter(p=>p.metrics.played.value>0),sort.value).map(p=>({values:[playerLabel(p),...keys.map(k=>valueCell(metricText(p.metrics[k],k),p.metrics[k]))]}));
   rank.replaceChildren(table(['Jugador',...keys.map(k=>detailMetrics[k])],listRows,'Rendimiento por partido UC 2024'));
   const unused=rows.filter(p=>p.metrics.played.value===0);
   if(unused.length)rank.append(el('p','muted','Convocados sin participación en este alcance: '+unused.map(p=>p.name).join(', ')+'.'));
 }
 const renderDetail=createMatchDetailRenderer({table,teamName,teamBadge,scoreCard,phase,competitionName:id=>archive.competitions[id]});
 function renderMatch(id){return renderDetail(detailedFixtures().find(x=>x.id===id),matchContent)}
 function openMatch(id,trigger){
   if(!renderMatch(id))return;
   opener=trigger;
   if(!dialog.open)dialog.showModal();
   dialog.scrollTop=0;close.focus?.({preventScroll:true});
 }

 function updateScope(preferred){
   const list=detailedFixtures(scope.value);matchSelect.replaceChildren();
   for(const m of list){const f=m.fixture;option(matchSelect,m.id,date(f.date)+' · '+teamName(f.home)+' '+f.hg+'–'+f.ag+' '+teamName(f.away))}
   matchSelect.value=String(list.find(m=>m.id===preferred)?.id??list[0]?.id??'');
   renderRanking();openButton.disabled=!list.length;
 }
 scope.addEventListener('change',()=>updateScope());sort.addEventListener('change',renderRanking);
 root.append(wrapper,dialog);updateScope();
 return {selectFixture(id,trigger){openMatch(id,trigger)}};
}

// Shared match presentation; the caller supplies the selected archive and club labels.
export function createMatchDetailRenderer({table,teamName,teamBadge,scoreCard,phase,competitionName,openPlayer,openCoach}){
 function playerName(p,name,cls,tag,year){
   if(typeof openPlayer!=='function'||!Number.isSafeInteger(p.id)||p.id<=0)return el(tag,cls,name);
   const b=el('button',cls+' dc-career-player-link',name);b.type='button';
   b.setAttribute('aria-label','Ver perfil histórico de '+name);b.setAttribute('title','Ver perfil histórico de '+name);
   b.addEventListener('click',()=>openPlayer(p.id,name,b,year));return b;
 }
 function portrait(p,used){
   const match=matchPortraitFor(p.id),img=el('img','api-lineup-portrait');
   img.src=match?.photo.photo||'players/default.svg';img.alt='';img.loading='lazy';img.decoding='async';
   img.onerror=()=>{img.onerror=null;img.src='players/default.svg'};
   if(match){used.set(match.localId,{name:names.get(p.id)||p.name,photo:match.photo});img.setAttribute('title',photoCreditLabel(match.photo));}
   return img;
 }
 const scoringKinds=new Set(['goal','ownGoal','assist']);
 const scoringIcons={goal:'goal',ownGoal:'own-goal',assist:'assist'};
 function eventSymbol(kind,minute){
   const label=matchEventKinds[kind].label+(minute?' · '+minute:'');
   const change=kind==='out'||kind==='in';
   const text=change?matchEventKinds[kind].code+(minute&&minute!=='Sin minuto'?' '+minute:''):'';
   const badge=el('span','api-lineup-badge event-'+kind+(change?' api-event-change':' api-event-symbol'),text);
   badge.setAttribute('role','img');badge.setAttribute('aria-label',label);badge.setAttribute('title',label);
   if(scoringKinds.has(kind)){
     const icon=el('img','api-event-icon');icon.src='match-icons/'+scoringIcons[kind]+'.svg';icon.alt='';icon.setAttribute('aria-hidden','true');badge.append(icon);
   }
   return badge;
 }
 function badges(p,team,annotations,{onFace=false,onPitch=false}={}){
   const list=el('span',onFace?'api-pitch-score-icons':'api-lineup-badges');
   const groups=eventBadgeGroups(annotations.get(team+':'+p.id));
   for(const b of groups){
     if(onFace&&!scoringKinds.has(b.kind)||onPitch&&scoringKinds.has(b.kind))continue;
     for(const minute of b.minutes)list.append(eventSymbol(b.kind,minute));
   }
   return list;
 }
 function eventLegend(){
   const legend=el('div','muted api-lineup-legend'),items=el('div','api-event-legend-items');
   for(const [kind,info] of Object.entries(matchEventKinds)){
     const entry=el('span','api-event-legend-item');entry.append(eventSymbol(kind),el('span','',info.label));items.append(entry);
   }
   legend.append(items,el('p','','Un símbolo por evento registrado. Los goles y asistencias van sobre el retrato; las tarjetas y los cambios debajo del nombre. La cronología conserva el detalle.'));
   return legend;
 }
 function playerIdentity(p,team,annotations,used,{compact=false,year}={}){
   const box=el('span','api-lineup-identity'),label=el('span','api-lineup-identity-text');
   const full=team===archive.team?(names.get(p.id)||p.name):p.name;
   label.append(playerName(p,compact?p.name:full,'api-lineup-full-name','span',year),badges(p,team,annotations));
   box.append(portrait(p,used),label);return box;
 }
 function creditsForMatch(used){
   const box=el('details','api-reference-group api-match-photo-credits');
   box.append(el('summary','','Créditos de fotografías · '+used.size+' jugadores'));
   for(const {name,photo} of used.values()){
     const row=el('p','muted'),source=el('a','',name+' · '+photoCreditLabel(photo));
     source.href=photo.photoSource;source.target='_blank';source.rel='noopener noreferrer';row.append(source);
     const url=photoLicenseUrl(photo.photoLicense),terms=url||photo.photoTerms;
     if(terms){const a=el('a','',' · '+(url?photo.photoLicense:'Condiciones del proveedor'));a.href=terms;a.target='_blank';a.rel='noopener noreferrer';row.append(a)}
     if(photo.photoProvider)row.append(el('span','',' · '+photo.photoLicense));
     if(photo.photoChanges)row.append(el('span','',' · '+photo.photoChanges));
     box.append(row);
   }
   return box;
 }
 function lineupPanel(lineup,annotations,used,presentation,year){
   const panel=el('section','api-pitch-panel');
   const title=el('div','api-pitch-title'),name=el('h3','',teamName(lineup.team));
   const formation=presentation.formation||lineup.formation;
   title.append(name,el('strong','api-pitch-formation',formation?(presentation.kind==='estimated'?formation+(presentation.sourceLines?' · líneas contrastadas':' · estimada'):['grouped','conflict'].includes(presentation.kind)?formation+' · informada':formation):'Sin formación'));
   const header=el('div','api-pitch-header'),coach=el('p','muted api-pitch-coach','DT: ');
   if(typeof openCoach==='function'&&Number.isSafeInteger(lineup.coachId)&&lineup.coachId>0){
     const link=el('button','api-detail-link',lineup.coach||'Entrenador');link.type='button';link.setAttribute('aria-label','Ver perfil del entrenador '+(lineup.coach||lineup.coachId));
     link.addEventListener('click',()=>openCoach(lineup.coachId,link,lineup.team,year));coach.append(link);
   }else coach.textContent='DT: '+(lineup.coach||'—');
   header.append(title,coach);panel.append(header);
   const {rows,kind,sources}=presentation,className=lineup.team===archive.team?'api-pitch-player uc':'api-pitch-player rival';
   if(rows){
     const pitch=el('div','api-pitch');pitch.setAttribute('aria-label',kind==='grouped'?'Jugadores agrupados por posición general de '+teamName(lineup.team):kind==='estimated'?(presentation.sourceLines?'Formación con líneas contrastadas de ':'Formación estimada de ')+teamName(lineup.team):'Formación '+lineup.formation+' de '+teamName(lineup.team));
     for(const cls of ['api-pitch-box top','api-pitch-box bottom','api-pitch-midline','api-pitch-circle']){const line=el('div',cls);line.setAttribute('aria-hidden','true');pitch.append(line)}
     const layer=el('div','api-pitch-rows api-pitch-lines-'+rows.length);
     for(const players of rows.slice().reverse()){
       const row=el('div','api-pitch-row');
       for(const p of players){
         const marker=el('div',className);marker.setAttribute('title',p.name+' · '+(p.number??'—'));
         const face=el('span','api-pitch-face');face.append(portrait(p,used),el('span','api-pitch-dorsal',p.number??'—'),badges(p,lineup.team,annotations,{onFace:true}));
         marker.append(face,playerName(p,p.name,'api-pitch-name','span',year),badges(p,lineup.team,annotations,{onPitch:true}));row.append(marker);
       }
       layer.append(row);
     }
     pitch.append(layer);panel.append(pitch);
     if(kind==='grouped')header.append(el('p','muted api-pitch-note',presentation.referenceGroups?'Sin distribución táctica fiable · agrupación por posición general de referencia, sin bandas ni formación.':'Cuadrícula incompatible · agrupación por posición general, no representa bandas ni esquema táctico.'));
     if(kind==='estimated'){
       const note=el('p','muted api-pitch-note',presentation.note||((presentation.earlyGrid?'Cuadrícula histórica no fiable. ':'')+'Formación estimada por posiciones de referencia ('+presentation.roleCoverage+'/11 con posición'+(presentation.specificCoverage?', '+presentation.specificCoverage+' con rol específico':'')+'). La ubicación y las bandas son orientativas, no verificadas.'));
       header.append(note);
       if(sources.length){
         const refs=el('details','api-pitch-note muted');refs.append(el('summary','',presentation.sourceLines||presentation.note?'Fuentes de la formación':'Fuentes de posiciones de referencia'));
         for(const source of sources){const p=el('p');const a=el('a','',source.label);a.href=source.url;a.target='_blank';a.rel='noopener noreferrer';p.append(a);refs.append(p)}
         header.append(refs);
       }
     }
     if(kind==='provider'&&year>=2023)header.append(el('p','muted api-pitch-note','Cuadrícula de API-Football · referencia sin contraste independiente.'));
     if(kind==='reviewed'){
       const note=el('p','muted api-pitch-note',(presentation.note||'Formación contrastada')+' · ');
       for(const [i,source] of sources.entries()){
         if(i)note.append(el('span','',' · '));
         const a=el('a','',source.label);a.href=source.url;a.target='_blank';a.rel='noopener noreferrer';note.append(a);
       }
       header.append(note);
     }
   }else{
     const list=el('div','api-pitch-unavailable');
     list.append(el('p','muted',kind==='conflict'?'Cuadrícula incompatible · once inicial sin ubicación táctica verificable':'Once inicial · sin ubicación táctica verificable'));
     for(const p of lineup.players.filter(p=>p.started)){const row=el('div','api-detail-lineup-row');row.append(el('strong','',p.number??'—'),playerIdentity(p,lineup.team,annotations,used,{compact:true,year}));list.append(row)}
     panel.append(list);
   }
   return panel;
 }
 function lineupList(lineup,annotations,used,year){
   const block=el('section','api-detail-lineup');block.append(el('h4','',teamName(lineup.team)));
   for(const [label,rows] of [['Once inicial',lineup.players.filter(p=>p.started)],['Suplentes',lineup.players.filter(p=>!p.started)]]){
     block.append(el('h5','',label));
     for(const p of rows){
       const row=el('div','api-detail-lineup-row');
       row.append(el('strong','',p.number??'—'),playerIdentity(p,lineup.team,annotations,used,{year}),el('small','muted',p.started?(positions[p.position]||'—'):(p.played?'Ingresó':'No ingresó')));block.append(row);
     }
   }
   return block;
 }
 function eventDescription(e){
   const label=e.type==='subst'?'Sale '+(e.player||'—')+' · Entra '+(e.other||'—'):(e.player||'—')+(e.other?' · '+e.other:'');
   return (e.type==='subst'?'Cambio':detailsLabels[e.detail]||eventLabels[e.type]||e.type)+' · '+label;
 }
 function eventTimeline(m){
   const f=m.fixture,list=el('div','api-match-timeline'),header=el('div','api-match-timeline-head');
   header.append(el('strong','',teamName(f.home)),el('small','muted','Min.'),el('strong','',teamName(f.away)));list.append(header);
   const ordered=m.events.slice().sort((a,b)=>(a.minute??-1)-(b.minute??-1)||(a.extra??0)-(b.extra??0));
   for(const e of ordered){
     const row=el('div','api-match-timeline-row'),home=el('div','api-match-event home'),away=el('div','api-match-event away');
     const target=e.team===f.home?home:e.team===f.away?away:home;
     const kind=e.type==='Goal'?' goal':e.type==='Card'?(e.detail==='Red Card'?' red':' yellow'):e.type==='subst'?' substitution':'';
     target.className+=kind;target.textContent=(e.team!==f.home&&e.team!==f.away?'Equipo no identificado · ':'')+eventDescription(e);
     row.append(home,el('strong','api-match-minute',e.minute==null?'—':eventMinute(e)),away);list.append(row);
   }
   if(!ordered.length)list.append(el('p','muted','Sin eventos informados.'));
   return list;
 }
 function collectiveComparison(m){
   const section=el('section','api-team-comparison'),f=m.fixture;
   section.append(el('h3','','Estadísticas colectivas'));
   const comparison=matchTeamComparison(m);
   if(!comparison.available){section.append(el('p','muted','Sin bloque colectivo informado para este encuentro.'));return section;}
   const teams=[f.home,f.away],header=el('div','api-comparison-header');
   for(const id of teams){
     const cell=el('div','api-comparison-team '+(id===archive.team?'uc':'rival'));
     cell.append(teamBadge?teamBadge(id):el('strong','',teamName(id)));header.append(cell);
   }
   section.append(header);
   for(const group of comparison.groups){
     const block=el('div','api-comparison-group');block.append(el('h4','',group.label));
     for(const row of group.rows){
       const line=el('div','api-comparison-row'),values=el('div','api-comparison-values');
       const texts=row.values.map(v=>comparisonText(v,row.kind));
       values.append(el('strong','api-comparison-value home',texts[0]),el('span','api-comparison-label',row.label),el('strong','api-comparison-value away',texts[1]));
       line.append(values);
       if(row.complete){
         const bars=el('div','api-comparison-bars');bars.setAttribute('aria-hidden','true');
         for(const [i,id] of teams.entries()){
           const track=el('span','api-comparison-track '+(i===0?'home':'away')),fill=el('span','api-comparison-fill '+(id===archive.team?'uc':'rival'));
           fill.setAttribute('style','width:'+row.widths[i].toFixed(2)+'%');track.append(fill);bars.append(track);
         }
         line.append(bars);
       }else line.className+=' incomplete';
       block.append(line);
     }
     section.append(block);
   }
   section.append(el('p','muted api-comparison-note','Comparación disponible en '+comparison.complete+'/'+comparison.total+' métricas. — = sin dato informado. Las barras de conteos y xG se escalan al mayor valor de cada pareja; los porcentajes usan una escala de 0 a 100 %. Fuente: API-Football.'));
   return section;
 }
 function individualPerformance(m){
   const section=el('section','api-player-performance'),filters=el('div','api-reference-filters api-performance-filters');
   const team=el('select'),category=el('select'),coverage=el('p','muted api-performance-coverage'),body=el('div','api-performance-body');
   team.setAttribute('aria-label','Equipo de estadísticas individuales');
   category.setAttribute('aria-label','Categoría de estadísticas individuales');
   for(const l of m.lineups)option(team,l.team,teamName(l.team));
   for(const [key,group] of Object.entries(individualGroups))option(category,key,group.label);
   team.value=String(m.lineups.some(l=>l.team===archive.team)?archive.team:m.lineups[0]?.team??'');category.value='summary';filters.append(team,category);
   section.append(el('h3','','Estadísticas individuales'),filters,coverage,body);
   function update(){
     const group=individualGroups[category.value]||individualGroups.summary;
     const performance=matchPlayerPerformance(m,Number(team.value),category.value);
     coverage.textContent=performance.available
       ?'Minutos: '+performance.minutesKnown+'/'+performance.total+' · Nota API: '+performance.ratingKnown+'/'+performance.total+' participantes con dato.'
       :'Sin bloque individual informado para este encuentro. Se muestran los goles y asistencias registrados en eventos.';
     const rows=performance.rows.map(p=>{
       const label=el('span','api-performance-player'),info=el('span','api-performance-player-info');
       info.append(playerName(p,p.name,'','strong',m.fixture.season),el('small','muted',(p.started?'Titular':'Suplente ingresado')+' · '+(positions[p.position]||'—')));
       label.append(el('span','api-performance-number',p.number??'—'),portrait(p,new Map()),info);
       return {values:[label,...group.keys.map(key=>{
         const value=individualText(p.values[key],key);
         return key==='rating'&&value!=='—'?el('strong','api-performance-rating',value):value;
       })]};
     });
     const label='Estadísticas individuales · '+teamName(Number(team.value))+' · '+group.label;
     body.replaceChildren(rows.length?table(['Jugador',...group.keys.map(k=>individualLabels[k])],rows,label):el('p','muted','Sin participantes en esta categoría.'));
     if(performance.unmatched.length){
       body.append(el('p','muted api-performance-unmatched','Registro sin correspondencia de ID en la alineación: '+performance.unmatched.map(p=>p.name+' (ID '+p.sourceStatsId+')').join(', ')+'. No se atribuyen sus estadísticas a otro jugador.'));
     }
   }
   team.addEventListener('change',update);category.addEventListener('change',update);update();
   section.append(el('p','muted api-performance-note','— = sin dato informado. Goles y asistencias: eventos registrados; tarjetas: valores del bloque individual, no todos los eventos disciplinarios. Nota API: calificación del proveedor (no evaluación propia). Los porcentajes se calculan cuando numerador y denominador están informados y el denominador es positivo. Fuente: API-Football.'));
   return section;
 }
 return function renderMatch(m,matchContent){
   if(!m)return false;
   const f=m.fixture,score=scoreCard(f),info=el('div','api-detail-match-info');
   info.append(score,el('p','muted',date(f.date)+' · '+competitionName(f.competition)+' · '+phase(f.round)));
   const venue=el('p','api-match-venue');
   venue.append(el('span','api-match-venue-label','Estadio: '),el('strong','',m.venue?.name||'No informado'));
   if(m.venue?.city)venue.append(el('span','api-match-venue-city',' · '+m.venue.city));
   info.append(venue);
   if(f.penalties)info.append(el('p','','Penales: '+f.penalties.join(' – ')));
   const lineups=[f.home,f.away].map(t=>m.lineups.find(l=>l.team===t));
   const pitches=el('div','api-match-pitches'),blocks=el('div','api-detail-lineups'),annotations=lineupAnnotations(m),used=new Map();
   const presentations=lineups.map(l=>l?tacticalPresentation(l,m.id,m.positionContext):null);
   if(presentations.every(p=>p?.rows))pitches.className+=' api-pitches-paired';
   for(const [i,l] of lineups.entries()){
     if(l){pitches.append(lineupPanel(l,annotations,used,presentations[i],f.season));blocks.append(lineupList(l,annotations,used,f.season))}
     else pitches.append(el('p','muted',teamName([f.home,f.away][i])+' · Alineación no informada'));
   }
   const content=[info,pitches,el('p','muted api-pitch-note','Posiciones esquemáticas según la cuadrícula de API-Football, salvo correcciones contrastadas indicadas. Las formaciones estimadas o sin contraste pueden contener errores; las agrupaciones no son una táctica. Los retratos son de referencia y pueden ser de otra temporada.'),
     eventLegend()];
   if(used.size)content.push(creditsForMatch(used));
   content.push(collectiveComparison(m),
     el('h3','','Eventos del encuentro'),eventTimeline(m),el('h3','','Alineaciones y suplentes'),blocks);
   content.push(individualPerformance(m));
   matchContent.replaceChildren(...content);return true;
 }
}
