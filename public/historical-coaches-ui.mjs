import {UC} from './historical-archive.mjs';
import {coachDirectory,coachProfile,coachFilterOptions,resolveCoach,initialCoachState} from './historical-coaches.mjs';
import {coachPortrait} from './historical-coach-portraits.mjs';
const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
const button=(label,fn)=>{const b=el('button','api-detail-link',label);b.type='button';b.addEventListener('click',fn);return b};
const pct=v=>v==null?'—':new Intl.NumberFormat('es-CL',{minimumFractionDigits:1,maximumFractionDigits:1}).format(v)+'%';
const decimal=v=>v==null?'—':new Intl.NumberFormat('es-CL',{maximumFractionDigits:2}).format(v);
const date=iso=>iso?new Intl.DateTimeFormat('es-CL',{dateStyle:'short',timeZone:'America/Santiago'}).format(new Date(iso)):'—';
const dateOnly=iso=>iso?iso.split('-').reverse().join('-'):'—';
const metrics=[['PJ','played'],['V','wins'],['E','draws'],['D','losses'],['GF','gf'],['GC','ga'],['V %','winRate'],['Rend. %','pointsRate']];
const stats=b=>[b.played,b.wins,b.draws,b.losses,b.gf,b.ga,pct(b.winRate),pct(b.pointsRate)];
const panel=title=>{const n=el('section','dc-coach-panel');if(title)n.append(el('h4','',title));return n};
function select(parent,label,options,value,change){
 const f=el('label','dc-history-field'),s=el('select');s.setAttribute('aria-label',label);
 for(const [v,t] of options){const o=el('option','',t);o.value=String(v);s.append(o)}
 s.value=String(value);s.addEventListener('change',()=>change(s.value));f.append(el('span','',label),s);parent.append(f);return s;
}
function textField(parent,label,value,change){
 const f=el('label','dc-history-field'),s=el('input','dc-search-input');s.type='search';s.value=value;s.placeholder='Nombre o apellido';s.setAttribute('aria-label',label);
 s.addEventListener('input',()=>change(s.value));f.append(el('span','',label),s);parent.append(f);return s;
}
function portrait(coach,cls=''){
 const ref=coachPortrait(coach),img=el('img','dc-coach-photo'+(cls?' '+cls:''));img.src=ref?.src||'players/default.svg';img.alt='';img.loading='lazy';
 if(ref?.position)img.style.objectPosition=ref.position;
 if(ref?.author)img.title=ref.author+' · '+ref.license+' · '+ref.date;
 img.onerror=()=>{img.onerror=null;img.src='players/default.svg';img.title=''};return img;
}
function externalLink(label,href){const a=el('a','',label);a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a}
function portraitCredit(coach){
 const ref=coachPortrait(coach),p=el('p','muted');
 if(ref?.author){p.append(el('span','','Fotografía de referencia · '+ref.author+' · '+dateOnly(ref.date)+' · '),externalLink('Wikimedia Commons',ref.source),el('span','',' · '),externalLink(ref.license,ref.licenseUrl),el('span','',' · '+ref.changes));}
 else p.textContent=ref?'Fotografía de referencia · API-Football':'Sin retrato disponible';
 return p;
}
function label(c,open,team,year,competition){
 const n=el('span','dc-history-player dc-coach-label'),b=button(c.name,()=>open(c.id,b,team,year,competition));n.append(portrait(c),b);return n;
}
function kpis(b){
 const grid=el('div','dc-history-metrics dc-coach-kpis');
 for(const [title,value,tone] of [['Partidos',b.played],['Victorias',b.wins,'win'],['Empates',b.draws,'draw'],['Derrotas',b.losses,'loss'],['Victorias %',pct(b.winRate)],['Rendimiento',pct(b.pointsRate)]]){
   const cell=el('div','dc-history-metric '+(tone||''));cell.append(el('strong','',value),el('span','',title));grid.append(cell);
 }
 return grid;
}
function bar(b){
 const n=el('div','dc-history-balance-bar');n.setAttribute('aria-label',b.wins+' victorias, '+b.draws+' empates y '+b.losses+' derrotas');
 for(const [k,v] of [['win',b.wins],['draw',b.draws],['loss',b.losses]])if(v){const s=el('span',k);s.style.flexGrow=String(v);n.append(s)}
 return n;
}
function filters(root,data,state,teamName,competitionName,changed,prefix=''){
 const options=coachFilterOptions(data),teams=options.teams.sort((a,b)=>teamName(a).localeCompare(teamName(b),'es'));
 const fields=el('div','dc-coach-filters');
 const set=(key,value)=>{state[key]=value;changed()};
 select(fields,prefix+'Temporada DT',[['all','Todas las temporadas'],...options.years.map(y=>[y,y])],state.year,v=>set('year',v));
 select(fields,prefix+'Equipo DT',[['all','Todos los equipos'],...teams.map(t=>[t,teamName(t)])],state.club,v=>set('club',v));
 select(fields,prefix+'Competición DT',[['all','Todas las competiciones'],['league','Primera División · fase regular'],...options.competitions.map(t=>[t,competitionName(t)])],state.competition,v=>set('competition',v));
 root.append(fields);
}
function pagination(content,state,length,limit,render){
 const pages=Math.max(1,Math.ceil(length/limit));state.page=Math.min(Math.max(1,state.page),pages);
 if(pages===1)return;
 const nav=el('div','dc-history-pagination'),prev=button('Anterior',()=>{state.page--;render()}),next=button('Siguiente',()=>{state.page++;render()});
 prev.disabled=state.page<=1;next.disabled=state.page>=pages;nav.append(prev,el('span','',state.page+' / '+pages),next);content.append(nav);
}
function formations(p){
 const n=panel('Formaciones informadas');
 n.append(el('p','muted',p.balance.formations+'/'+p.balance.played+' partidos con sistema informado válido. No certifica las posiciones reales.'));
 if(!p.formations.length){n.append(el('p','muted','Sin formación informada.'));return n}
 for(const f of p.formations){const row=el('div','dc-coach-formation'),track=el('div','dc-coach-track'),fill=el('span');fill.style.width=(100*f.played/p.balance.formations)+'%';track.append(fill);row.append(el('strong','',f.key),track,el('span','',f.played+' · '+pct(100*f.played/p.balance.formations)));n.append(row)}
 return n;
}
export function renderHistoricalCoaches(root,{data,state=initialCoachState(),table,teamName,teamBadge,competitionName,openCoach}){
 const heading=el('div','dc-search-heading');heading.append(el('h3','','Entrenadores del archivo'),el('p','muted','Resultados 2018–2026 por DT informado en la ficha. Incluye clubes rivales; no representa la totalidad de su carrera.'));
 const tabs=el('div','dc-history-subtabs'),controls=el('div','dc-search-controls'),target=el('div','dc-coach-content');
 tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Vistas de entrenadores');
 root.replaceChildren(heading,tabs,controls,target);
 function drawTabs(){
   tabs.replaceChildren();
   for(const [key,title] of [['directory','Directorio'],['compare','Comparar entrenadores']]){
     const b=button(title,()=>{state.mode=key;draw()});b.setAttribute('aria-pressed',String(state.mode===key));tabs.append(b);
   }
 }
 function draw(){
   drawTabs();controls.replaceChildren();
   filters(controls,data,state,teamName,competitionName,()=>{state.page=1;render()});
   if(state.mode==='directory'){
     const row=el('div','dc-coach-query');textField(row,'Buscar entrenador',state.query,v=>{state.query=v;state.page=1;render()});
     select(row,'Ordenar entrenadores',[['played','Partidos'],['wins','Victorias'],['winRate','% de victorias'],['pointsRate','Rendimiento'],['name','Nombre']],state.sort,v=>{state.sort=v;state.page=1;render()});controls.append(row);
   }
   render();
 }
 function render(){
   const d=coachDirectory(data,state,state.mode==='directory'?state.query:'',state.mode==='directory'?state.sort:'played');
   target.replaceChildren(el('p','dc-search-summary',d.list.length+' '+(d.list.length===1?'entrenador':'entrenadores')+' · '+d.assigned+' de '+d.teamMatches+' asignaciones con DT identificado'));
   if(state.mode==='directory'){
     if(!d.list.length){target.append(el('p','dc-search-empty','No hay entrenadores para los filtros seleccionados.'));return}
     const limit=15;state.page=Math.min(Math.max(1,state.page),Math.ceil(d.list.length/limit));
     target.append(table(['Entrenador','Club(es)',...metrics.map(x=>x[0])],d.list.slice((state.page-1)*limit,state.page*limit).map(r=>({values:[
       label(r.coach,openCoach,state.club,state.year,state.competition),[...new Set(r.rows.map(a=>a.team))].map(t=>teamName(t)).join(' · '),...stats(r)
     ]})),'Directorio de entrenadores'));
     pagination(target,state,d.list.length,limit,render);
   }else{
     if(d.list.length<2){target.append(el('p','dc-search-empty','Selecciona un ámbito con al menos dos DT para compararlos.'));return}
     const ids=d.list.map(r=>r.coach.id);
     if(!ids.includes(Number(state.a)))state.a=ids[0];if(!ids.includes(Number(state.b))||state.a===state.b)state.b=ids.find(i=>i!==state.a);
     const opts=d.list.map(r=>[r.coach.id,r.coach.name]);const fields=el('div','dc-coach-pair');
     select(fields,'Entrenador A',opts,state.a,v=>{state.a=Number(v);render()});select(fields,'Entrenador B',opts,state.b,v=>{state.b=Number(v);render()});target.append(fields);
     const a=coachProfile(data,state.a,state),b=coachProfile(data,state.b,state);
     const pair=el('div','dc-coach-pair');
     for(const p of [a,b]){
       const card=panel('');card.append(label(p.coach,openCoach,state.club,state.year,state.competition),kpis(p.balance),bar(p.balance),el('p','muted','GF '+p.balance.gf+' · GC '+p.balance.ga));pair.append(card);
     }
     target.append(pair);
     const c=panel('Comparación directa');const indicators=[['Partidos','played'],['Victorias','wins'],['Empates','draws'],['Derrotas','losses'],['% de victorias','winRate'],['Rendimiento','pointsRate'],['GF','gf'],['GC','ga'],['GF por partido','gfRate'],['GC por partido','gaRate'],['Vallas invictas','clean']];
     c.append(table(['Indicador',a.coach.name,b.coach.name,'Diferencia A – B'],indicators.map(([name,key])=>{const x=a.balance[key],y=b.balance[key],rate=key==='winRate'||key==='pointsRate';return {values:[name,rate?pct(x):decimal(x),rate?pct(y):decimal(y),x==null||y==null?'—':(x-y>0?'+':'')+decimal(x-y)+(rate?' pp':'')]}}),'Comparación de entrenadores'));
     if(Math.min(a.balance.played,b.balance.played)<10)c.append(el('p','dc-history-warning','Muestra baja: al menos un entrenador tiene menos de 10 partidos en el ámbito seleccionado.'));
     target.append(c);const forms=el('div','dc-coach-pair');forms.append(formations(a),formations(b));target.append(forms);
   }
   target.append(el('p','muted','Rendimiento = puntos obtenidos ÷ puntos posibles (3 por victoria, 1 por empate; no es una tabla de posiciones). Las tandas de penales no cambian el V/E/D. Solo encuentros del archivo con marcador final. Créditos de retratos en cada perfil.'));
 }
 draw();
}
export function renderHistoricalCoachProfile(root,{data,id,club='all',year='all',competition='all',table,teamName,teamBadge,competitionName,matchDetailButton}){
 const c=resolveCoach(data,id);
 if(!c){root.replaceChildren(el('p','muted','Entrenador sin perfil en el archivo.'));return}
 const header=el('div','dc-coach-profile-header'),bio=el('div');bio.append(el('h2','',c.name),el('p','muted',[c.nationality,c.birth?.date?'Nacimiento: '+dateOnly(c.birth.date):null,c.birth?.place,c.birth?.country!==c.nationality?c.birth?.country:null].filter(Boolean).join(' · ')||'Datos biográficos no informados'),
   portraitCredit(c),el('p','muted','Datos biográficos: API-Football · ID '+c.sourceIds.join(', ')));
 header.append(portrait(c,'large'),bio);
 const state={club:String(club??'all'),year:String(year??'all'),competition:String(competition??'all'),page:1};
 // Preserve the context; the user can broaden filters to the full archive.
 const controls=el('div','dc-search-controls'),target=el('div','dc-coach-content');
 const career=el('details','api-reference-group');career.append(el('summary','','Trayectoria informada por el proveedor ('+c.career.length+' registros)'));
 const careerName=r=>teamName(r.team,r.name);
 if(c.career.length)career.append(table(['Club / selección','Inicio','Fin',...(c.sourceIds.length>1?['ID fuente']:[])],c.career.map(r=>({values:[careerName(r),dateOnly(r.start),r.end?dateOnly(r.end):'Sin fecha de fin',...(c.sourceIds.length>1?[r.sourceIds.join(', ')]:[])]})),'Trayectoria informada'));
 else career.append(el('p','muted','Sin trayectoria biográfica informada.'));
 career.append(el('p','muted','Trayectoria del proveedor, incluso fuera del archivo chileno; las fechas pueden ser aproximadas, incompletas o contradictorias. Sin fecha de fin no significa cargo vigente.'));
 root.replaceChildren(header,career,controls,target);
 filters(controls,data,state,teamName,competitionName,()=>{state.page=1;render()},'Perfil · ');
 function groupTable(title,name,groups,namer){
   const p=panel(title);if(!groups.length){p.append(el('p','muted','Sin registros para estos filtros.'));return p}
   p.append(table([name,...metrics.map(x=>x[0])],groups.map(r=>({values:[namer(r.key),...stats(r)]})),title));return p;
 }
 function render(){
   const p=coachProfile(data,c.id,state);
   target.replaceChildren(el('h3','','Rendimiento en el archivo'),kpis(p.balance),bar(p.balance),el('p','muted','GF '+p.balance.gf+' · GC '+p.balance.ga+' · GF/PJ '+decimal(p.balance.gfRate)+' · GC/PJ '+decimal(p.balance.gaRate)));
   if(!p.rows.length){target.append(el('p','dc-search-empty','No hay partidos atribuidos a este DT en el ámbito seleccionado.'));return}
   if(c.sourceIds.length>1)target.append(el('p','dc-history-warning','Identidad unificada mediante IDs '+c.sourceIds.join(' y ')+'. Se conservan los IDs originales de cada partido y de la trayectoria.'));
   target.append(groupTable('Rendimiento por temporada','Temporada',p.seasons,y=>y));
   target.append(groupTable('Rendimiento por club','Club',p.clubs,teamBadge));
   target.append(groupTable('Por competición','Competición',p.competitions,competitionName),groupTable('Por localía','Localía',p.homeAway,v=>v),formations(p));
   const matches=panel('Partidos registrados'),limit=15;state.page=Math.min(Math.max(1,state.page),Math.ceil(p.rows.length/limit));
   matches.append(el('p','muted',p.rows.length+' partidos · marcador desde el punto de vista del club que dirigía.'));
   matches.append(table(['Fecha','Club','Rival','Marcador','Sistema','Ficha'],p.rows.slice((state.page-1)*limit,state.page*limit).map(r=>({values:[date(r.match.date),teamBadge(r.team),teamBadge(r.rival),r.gf+' – '+r.ga+' · '+r.result,r.formation||'—',matchDetailButton(r.match)]})),'Partidos del entrenador'));
   pagination(matches,state,p.rows.length,limit,render);target.append(matches,el('p','muted','Balance por entrenador informado en la ficha, no certifica su presencia efectiva. Rendimiento sobre 3 puntos posibles por partido; los penales no cambian V/E/D.'));
 }
 render();
}
