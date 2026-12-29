import {apiFootballArchive as archive} from './api-football-data.mjs';
const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
const add=(select,value,label)=>{const o=el('option','',label);o.value=String(value);select.append(o)};
const display=v=>v==null?'—':String(v);
const teamName=id=>Number(id)===archive.team?'Universidad Católica':archive.teams[id]||String(id);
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
    for(const v of values)tr.append(el('td','',display(v)));body.append(tr);
  }t.append(head,body);wrap.append(t);return wrap;
}
function renderMatchList(root,competition,team){
  root.replaceChildren();
  const matches=referenceMatches(archive,competition,team),s=referenceSummary(matches,team);
  const metrics=el('div','result-metrics');
  for(const [label,value] of [['Partidos',s.played],['Victorias',s.wins],['Empates',s.draws],['Derrotas',s.losses]]){
    const card=el('div','result-metric');card.append(el('strong','',value),el('small','',label));metrics.append(card);
  }
  root.append(metrics,el('p','result-goals','GF '+s.gf+' · GC '+s.ga));
  const list=el('div','api-reference-matches');
  const render=m=>{
    const row=el('div','api-reference-match');
    row.append(el('small','muted',dateLabel(m.date)+' · '+archive.competitions[m.competition]+' · '+m.round),
      el('span','',teamName(m.home)+' — '+teamName(m.away)),
      el('strong','',m.hg+' – '+m.ag+(m.penalties?' (pen. '+m.penalties.join('–')+')':'')));
    return row;
  };
  for(const m of matches.slice(0,5))list.append(render(m));root.append(list);
  if(matches.length>5){const details=el('details','results-history');details.append(el('summary','','Ver los '+(matches.length-5)+' partidos anteriores'));for(const m of matches.slice(5))details.append(render(m));root.append(details)}
  if(!matches.length)root.append(el('p','muted','No hay partidos en este alcance del archivo de referencia.'));
}
function playerTable(rows,label){
  return table(['Jugador','Posición',...Object.values(metricLabels),'ID API'],rows.map(p=>({values:[p.name,positionLabels[p.position]||'—',...Object.keys(metricLabels).map(k=>p.metrics[k]),p.id]})),label);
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
  const update=()=>{
    const isLeague=competition.value==='265';
    team.disabled=!isLeague;if(!isLeague)team.value=String(archive.team);
    renderMatchList(scores,competition.value,team.value);
  };
  competition.addEventListener('change',update);team.addEventListener('change',update);
  selectors.append(competition,team);root.append(el('h3','','Resultados'),selectors,scores);update();
  const standings=el('details','api-reference-group');
  standings.append(el('summary','','Tabla Primera División '+archive.season),
    table(['Pos.','Equipo','PJ','PG','PE','PP','GF','GC','DG','Pts'],archive.standings.map(r=>({
      values:[r.rank,teamName(r.team),r.played,r.wins,r.draws,r.losses,r.gf,r.ga,r.gd,r.points],highlight:r.team===archive.team
    })),'Tabla de referencia Primera División '+archive.season));
  root.append(standings);
  const players=el('details','api-reference-group'),sort=el('select'),playerContent=el('div');
  players.append(el('summary','','Estadísticas individuales · Liga '+archive.season),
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
  renderPlayers();root.append(players);
  const source=el('a','competition-source','Fuente: API-Football ↗');source.href=archive.source;source.target='_blank';source.rel='noopener noreferrer';root.append(source);
}
