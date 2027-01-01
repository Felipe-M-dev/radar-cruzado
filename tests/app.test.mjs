import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fixtureFor,fixturesFor} from '../public/sports.mjs';
import {sportingData} from '../public/sports-data.mjs';
import {fixtureDateLabel,coverageNote} from '../public/calendar.mjs';
import {calendarData} from '../public/calendar-data.mjs';
import {resultsFor,standingsFor} from '../public/competition.mjs';
import {availableCalendars,opponentId,rivalHistory} from '../public/head-to-head.mjs';
import {buildMatchPreview} from '../public/match-preview.mjs';
import {routes} from '../public/navigation.mjs';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const seed=JSON.parse(readFileSync(new URL('./fixtures/editorial_baseline.json',import.meta.url),'utf8'));
class Element {
  constructor(tag='div'){this.tagName=tag;this.children=[];this.dataset={};this.attrs={};this.style={};this.hidden=false;this.open=false;this.value='';this.className='';this._text='';this.listeners={};}
  set textContent(s){this._text=String(s);this.children=[]}
  get textContent(){return this._text+this.children.map(c=>c.textContent).join('')}
  append(...children){this.children.push(...children)}
  replaceChildren(...children){this._text='';this.children=children}
  setAttribute(k,v){this.attrs[k]=String(v)}
  removeAttribute(k){delete this.attrs[k]}
  getAttribute(k){return this.attrs[k]}
  addEventListener(k,fn){this.listeners[k]=fn}
  showModal(){this.open=true}
  close(){this.open=false}
  get classList(){return {toggle:(c,yes)=>{const classes=new Set(this.className.split(/\s+/).filter(Boolean));if(yes)classes.add(c);else classes.delete(c);this.className=[...classes].join(' ')}}}
}
const walk=(node,fn)=>[...(fn(node)?[node]:[]),...node.children.flatMap(n=>walk(n,fn))];
const byClass=(node,c)=>walk(node,n=>n.className.split(/\s+/).includes(c));

test('frontend renders seed and responds to formation, market, news and details controls',async()=>{
  const ids=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new Element()]));
  assert.equal(Object.keys(ids).length,[...html.matchAll(/id="([^"]+)"/g)].length);
  for(const id of ['player-search','status-filter','role-filter','news-filter'])ids[id].value=id==='player-search'?'':id==='news-filter'?'current':'all';
  const groups={};
  for(const key of ['mode','view','news','stat-filter']){
    groups['[data-'+key+']']=[...html.matchAll(new RegExp('data-'+key+'="([^"]+)"','g'))].map(m=>{
      const b=new Element('button');b.dataset[key==='stat-filter'?'statFilter':key]=m[1];return b;
    });
  }
  groups['.nav nav a']=[...html.match(/<nav aria-label="Secciones">([\s\S]*?)<\/nav>/)[1].matchAll(/href="([^"]+)"/g)].map(m=>{const a=new Element('a');a.setAttribute('href',m[1]);return a});
  const assertPage=page=>{
    assert.deepEqual(routes.filter(r=>!ids['view-'+r].hidden),[page]);
    assert.deepEqual(groups['.nav nav a'].filter(a=>a.getAttribute('aria-current')==='page').map(a=>a.getAttribute('href')),['#'+page]);
  };
  const windowEvents={};
  globalThis.document={getElementById:id=>ids[id],createElement:tag=>new Element(tag),createTextNode:s=>{const n=new Element('#text');n.textContent=s;return n},querySelectorAll:s=>groups[s]||[]};
  globalThis.window={RADAR_SEED:seed,addEventListener:(type,handler)=>{windowEvents[type]=handler}};
  globalThis.location={hash:''};
  globalThis.fetch=async()=>({ok:false});
  const timer=globalThis.setInterval,intervals={};globalThis.setInterval=(fn,ms)=>{intervals[ms]=fn;return 0};
  const realNow=Date.now;Date.now=()=>Date.parse('2026-12-27T12:00:00Z');
  try{
    await import('../public/app.mjs');
    await Promise.resolve();
    assertPage('inicio');
    // Opening Inicio must not build expensive, invisible views.
    for(const id of ['pitch-players','needs','focus','player-table','match-preview','player-stats-comparison','league-history-results','competition-results','news-list'])assert.equal(ids[id].children.length,0,id);
    assert.equal(byClass(ids['home-news'],'home-news-row').length,3);
    assert.match(ids['home-result'].textContent,/Resultado oficial/);
    assert.match(ids['home-result'].textContent,/2026/);
    for(const page of routes){location.hash='#'+page;windowEvents.hashchange();assertPage(page)}
    location.hash='#historial-liga';windowEvents.hashchange();assertPage('historico');assert.equal(ids['historial-liga'].open,true);assert.equal(ids['history-legacy'].open,true);
    assert.match(ids['api-football-reference'].textContent,/Temporada 2024/);
    assert.match(ids['api-football-reference'].textContent,/Referencia · API-Football/);
    location.hash='#analisis-previo';windowEvents.hashchange();assertPage('analisis');
    location.hash='#recomendaciones';windowEvents.hashchange();assertPage('plantilla');
    location.hash='#calendario';windowEvents.hashchange();assertPage('competicion');
    location.hash='#no-existe';windowEvents.hashchange();assertPage('inicio');
    location.hash='';windowEvents.hashchange();assertPage('inicio');
    assert.equal(ids['count-official'].textContent,'2');
    assert.equal(byClass(ids['pitch-players'],'marker').length,11);
    assert.ok(byClass(ids['pitch-players'],'formation-tone-agreement').length>0);
    // A confirmed signing must retain its status when selected as a starter.
    const starters=byClass(ids['pitch-players'],'marker-main');
    for(const player of ['Luis Pavez','Thiago Servín']){
      const card=starters.find(b=>b.title.startsWith(player+' · '));
      assert.ok(card,player);
      assert.equal(byClass(card,'starter-status')[0]?.textContent,'Refuerzo oficial');
      assert.ok(card.className.includes('formation-tone-confirmed'));
    }
    const regular=starters.find(b=>b.title.startsWith('Fernando Zampedri · '));
    assert.ok(regular);
    assert.equal(byClass(regular,'starter-status').length,0);

    for(const b of byClass(ids['pitch-players'],'alternative'))assert.equal(b.className.split(' ').filter(c=>c.startsWith('formation-tone-')).length,1);
    assert.match(readFileSync(new URL('../public/styles.css',import.meta.url),'utf8'),/#view-plantilla \.marker-main \.starter-status\{flex:0 0 100%/);
    assert.doesNotMatch(readFileSync(new URL('../public/styles.css',import.meta.url),'utf8'),/#view-plantilla \.alternative\{[^}]*background:#fff/);
    assert.equal(ids['pending-count'].textContent,'6');
    assert.match(ids.pending.textContent,/Vicente Reyes/);
    assert.match(ids.pending.textContent,/González Metilli/);
    assert.match(ids.pending.textContent,/Once proyectado/);
    const next=fixtureFor();
    if(next){
      assert.ok(ids['next-match'].textContent.includes(next.homeTeam.name));
      assert.ok(ids['next-match'].textContent.includes(next.awayTeam.name));
      assert.ok(ids['next-match'].textContent.includes(fixtureDateLabel(next)));
      assert.equal(byClass(ids['next-match'],'team-crest').length,[next.homeTeam,next.awayTeam].filter(t=>t.crest).length);
    }else assert.match(ids['next-match'].textContent,/Fecha y hora por confirmar/);
    assert.ok(ids['next-match'].textContent.includes(coverageNote(sportingData.calendarCoverage,sportingData.season.year)));
    assert.ok(ids['next-match'].textContent.includes('Calendario revisado:'));
    if(fixturesFor().length>1)assert.equal(byClass(ids['next-match'],'calendar-details').length,1);
    assert.ok(byClass(ids['competition-calendar'],'calendar-match').length>=fixturesFor().length);
    assert.ok(ids['competition-calendar'].textContent.includes(coverageNote(sportingData.calendarCoverage,sportingData.season.year)));

    const fixtureRoot=ids['league-fixture'];
    assert.equal(byClass(fixtureRoot,'league-fixture-match').length,8);
    assert.equal(byClass(fixtureRoot,'league-fixture-uc').length,1);
    const jornada=walk(fixtureRoot,n=>n.getAttribute('aria-label')==='Jornada Liga de Primera')[0];
    const equipo=walk(fixtureRoot,n=>n.getAttribute('aria-label')==='Equipo Liga de Primera')[0];
    assert.equal(jornada.children.length,31);
    assert.equal(equipo.children.length,17);
    jornada.value='11';jornada.listeners.change();
    assert.equal(byClass(fixtureRoot,'league-fixture-match').length,8);
    equipo.value='uc';equipo.listeners.change();
    assert.equal(byClass(fixtureRoot,'league-fixture-match').length,1);
    assert.match(fixtureRoot.textContent,/Universidad de Chile/);
    jornada.value='all';jornada.listeners.change();
    assert.equal(byClass(fixtureRoot,'league-fixture-match').length,30);
    jornada.value='1';equipo.value='all';equipo.listeners.change();

    const historyButtons=walk(ids['history-seasons'],n=>n.tagName==='button');
    historyButtons.find(b=>b.textContent==='Resultados y clasificación').onclick();assertPage('competicion');
    assert.equal(ids['competition-season'].value,'2026');
    ids['competition-season'].value='2027';ids['competition-season'].listeners.change();
    historyButtons.find(b=>b.textContent==='Plantel y estadísticas').onclick();assertPage('estadisticas');
    assert.equal(ids['stats-season'].value,'2026');
    ids['stats-season'].value='2027';ids['stats-season'].listeners.change();
    assert.equal(byClass(ids['competition-results'],'result-metric').length,4);
    if(next)assert.equal(ids['h2h-rival'].value,opponentId(next));
    assert.equal(ids['h2h-season'].value,'all');
    ids['h2h-rival'].value='la-serena';ids['h2h-rival'].listeners.change();
    ids['h2h-season'].value='2026';ids['h2h-season'].listeners.change();
    assert.equal(byClass(ids['h2h-results'],'h2h-match').length,2);
    assert.match(ids['h2h-results'].textContent,/GF 5 · GC 5/);
    assert.match(ids['h2h-results'].textContent,/Temporadas consultadas: 2026/);
    assert.equal(walk(ids['h2h-results'],n=>n.tagName==='a'&&n.href.startsWith('https://')).length,2);
    ids['h2h-season'].value='2027';ids['h2h-season'].listeners.change();
    assert.match(ids['h2h-results'].textContent,/Sin enfrentamientos con resultado oficial verificado/);
    ids['h2h-competition'].value='sudamericana';ids['h2h-competition'].listeners.change();
    ids['h2h-rival'].value='colo-colo';ids['h2h-rival'].listeners.change();
    assert.match(ids['h2h-results'].textContent,/Colo-Colo/i);
    ids['h2h-season'].value='2026';ids['h2h-season'].listeners.change();
    assert.equal(ids['h2h-competition'].value,'all');
    if(next){
      const preview=byClass(ids['next-match'],'h2h-preview')[0];
      const totals=rivalHistory(availableCalendars(),opponentId(next)).total;
      if(totals.played)assert.ok(preview.textContent.includes(totals.played+' PJ · V '+totals.wins+' · E '+totals.draws+' · D '+totals.losses));
      else assert.match(preview.textContent,/Sin antecedentes verificados/);
      byClass(preview,'h2h-open')[0].onclick();
      assert.equal(globalThis.location.hash,'enfrentamientos');assertPage('historico');
      assert.equal(ids['h2h-rival'].value,opponentId(next));
      assert.equal(ids['h2h-season'].value,'all');
      const analysis=ids['match-preview'];
      assert.match(analysis.textContent,/Forma reciente/);
      assert.match(analysis.textContent,/Once de referencia/);
      assert.equal(byClass(analysis,'preview-player').length,11);
      const expected=buildMatchPreview(availableCalendars(),next);
      const mini=byClass(ids['next-match'],'fixture-analysis-link')[0];
      assert.equal(byClass(mini,'preview-link')[0].href,'#analisis-previo');
      if(expected.forecast?.available){
        const reference=byClass(analysis,'preview-probabilities').find(n=>n.className.split(' ').includes('reference'));
        assert.deepEqual(byClass(reference,'preview-probability').map(n=>n.children[0].textContent),Object.values(expected.forecast.rounded).map(n=>n+'%'));
        assert.match(analysis.textContent,/Referencia experimental V7.8/);
        if(expected.league){
          assert.equal(byClass(analysis,'league-form-row').length,2);
          assert.equal(byClass(analysis,'preview-team-venue').length,4);
        }else assert.match(analysis.textContent,/Sin serie reciente independiente/);
        if(expected.alternative){
          const alternative=byClass(analysis,'preview-probabilities').find(n=>n.className.split(' ').includes('alternative'));
          assert.deepEqual(byClass(alternative,'preview-probability').map(n=>n.children[0].textContent),Object.values(expected.alternative.rounded).map(n=>n+'%'));
          assert.match(analysis.textContent,/Escenario alternativo V7.9/);
        }
        assert.match(analysis.textContent,/Fernando Zampedri/);
      }else assert.match(analysis.textContent,/Estimación no disponible/);
      location.hash='#plantilla';windowEvents.hashchange();assertPage('plantilla');
      ids['formation-system'].value='4-3-3';ids['formation-system'].listeners.change();
      location.hash='#analisis';windowEvents.hashchange();assertPage('analisis');
      assert.match(analysis.textContent,/4-3-3 · Proyección/);
      assert.equal(byClass(analysis,'preview-player').length,11);
      location.hash='#plantilla';windowEvents.hashchange();
      ids['formation-system'].value='4-2-3-1';ids['formation-system'].listeners.change();
      location.hash='#analisis';windowEvents.hashchange();
      assert.match(analysis.textContent,/4-2-3-1 · Proyección/);
    }

    assert.ok(html.includes('href="#analisis-previo"'));
    assert.equal(ids['league-team'].children.length,16);
    assert.equal(byClass(ids['league-history-results'],'league-match').length,30);
    assert.match(ids['league-history-results'].textContent,/GF 61 · GC 41/);
    ids['league-team'].value='la-serena';ids['league-team'].listeners.change();
    assert.match(ids['league-history-results'].textContent,/GF 44 · GC 45/);
    ids['league-venue'].value='away';ids['league-venue'].listeners.change();
    assert.equal(byClass(ids['league-history-results'],'league-match').length,15);
    assert.match(ids['league-history-results'].textContent,/GF 21 · GC 26/);
    assert.equal(byClass(ids['match-preview'],'evaluation-row').length,3);
    assert.match(ids['match-preview'].textContent,/75 de 240 partidos comparables/);
    assert.match(ids['match-preview'].textContent,/Se conserva V7.8 como referencia/);
    assert.equal(byClass(ids['match-preview'],'evaluation-result').length,10);
    assert.match(ids['player-stats-comparison'].textContent,/Temporada aún no iniciada/);
    assert.match(ids['player-stats-comparison'].textContent,/Fernando Zampedri/);
    ids['stats-position'].value='POR';ids['stats-position'].listeners.change();
    assert.match(ids['player-stats-comparison'].textContent,/Vicente Bernedo/);
    assert.doesNotMatch(ids['player-stats-comparison'].textContent,/Vicente Reyes/);
    ids['stats-competition'].value='sudamericana';ids['stats-competition'].listeners.change();
    assert.match(ids['player-stats-comparison'].textContent,/VI/);

    const results=resultsFor(calendarData);
    assert.equal(byClass(ids['competition-results'],'result-metric')[0].children[0].textContent,String(results.length));
    if(!results.length)assert.match(ids['competition-results'].textContent,/Sin resultados oficiales incorporados/);
    ids['results-competition'].value='sudamericana';ids['results-competition'].listeners.change();
    assert.equal(byClass(ids['competition-results'],'result-metric')[0].children[0].textContent,String(resultsFor(calendarData,'sudamericana').length));
    ids['standings-competition'].value='supercopa';ids['standings-competition'].listeners.change();
    assert.equal(byClass(ids['cup-progress'],'cup-stage').length,2);
    const tournament=byClass(ids['cup-progress'],'tournament-schedule')[0];
    assert.equal(byClass(tournament,'calendar-match').length,3);
    assert.match(tournament.textContent,/Coquimbo Unido/);
    assert.match(tournament.textContent,/Ganador semifinal 1/);
    assert.match(tournament.textContent,/hora por confirmar/);
    ids['standings-competition'].value='sudamericana';ids['standings-competition'].listeners.change();
    const continental=standingsFor(calendarData,'sudamericana');
    if(continental.status==='not_applicable')assert.match(ids['competition-standings'].textContent,/Sin tabla en esta fase/);
    assert.equal(ids['cup-progress-panel'].hidden,false);
    assert.equal(byClass(ids['cup-progress'],'cup-stage').length,7);
    assert.match(ids['cup-progress'].textContent,/Playoff de octavos/);
    assert.match(ids['cup-progress'].textContent,/Definición pendiente/);
    ids['standings-competition'].value='liga-primera';ids['standings-competition'].listeners.change();
    if(standingsFor(calendarData,'liga-primera').status==='pending')assert.match(ids['competition-standings'].textContent,/Clasificación pendiente de publicación/);
    assert.equal(ids['cup-progress-panel'].hidden,true);
    ids['competition-season'].value='2026';ids['competition-season'].listeners.change();
    assert.equal(byClass(ids['competition-results'],'result-metric')[0].children[0].textContent,'55');
    assert.equal(byClass(ids['venue-performance'],'venue-card').length,2);
    assert.deepEqual(byClass(ids['venue-performance'],'venue-card-top').map(n=>n.children[0].textContent),['Local','Visitante']);
    assert.match(ids['venue-performance'].textContent,/sedes neutrales/);
    assert.match(ids['venue-performance'].textContent,/27 PJ/);
    ids['results-competition'].value='liga-primera';ids['results-competition'].listeners.change();
    assert.match(ids['venue-performance'].textContent,/60%/);
    assert.ok(ids['results-competition'].children.some(n=>n.value==='libertadores'));
    assert.match(ids['competition-standings'].textContent,/Clasificación final/);
    assert.match(ids['competition-standings'].textContent,/240 resultados oficiales/);
    ids['standings-competition'].value='libertadores';ids['standings-competition'].listeners.change();
    assert.match(ids['competition-standings'].textContent,/12 resultados oficiales/);
    ids['standings-competition'].value='liga-primera';ids['standings-competition'].listeners.change();
    ids['competition-season'].value='2027';ids['competition-season'].listeners.change();
    assert.ok(!ids['results-competition'].children.some(n=>n.value==='libertadores'));
    ids['stats-season'].value='2026';ids['stats-season'].listeners.change();
    ids['stats-competition'].value='liga-primera';ids['stats-competition'].listeners.change();
    assert.equal(ids['stats-position'].value,'all');
    assert.match(ids['player-stats-comparison'].textContent,/Plantel 2026 · 45 futbolistas documentados/);
    assert.match(ids['player-stats-comparison'].textContent,/Gary Medel/);
    assert.doesNotMatch(ids['player-stats-comparison'].textContent,/Vicente Reyes/);
    ids['stats-position'].value='DEL';ids['stats-position'].listeners.change();
    assert.match(ids['player-stats-comparison'].textContent,/28/);
    assert.doesNotMatch(ids['player-stats-comparison'].textContent,/Gary Medel/);
    const graph=ids['performance-compare'],peers=walk(graph,n=>n.tagName==='select');
    assert.equal(peers.length,3);
    peers[0].value='zampedri';peers[1].value='giani';peers[2].value='goals';peers[2].listeners.change();
    assert.match(graph.textContent,/Fernando Zampedri30/);
    assert.match(graph.textContent,/Total parcial/);
    assert.equal(byClass(graph,'peer-bar').length,2);
    assert.ok(byClass(graph,'peer-bar').some(b=>b.className.includes('partial')));
    peers[1].value='zampedri';peers[1].listeners.change();
    assert.match(graph.textContent,/Selecciona dos jugadores distintos/);
    ids['stats-order'].value='goals';ids['stats-order'].listeners.change();
    assert.equal(byClass(ids['player-stats-comparison'],'stats-player')[0].textContent,'Fernando Zampedri');
    ids['stats-position'].value='all';ids['stats-position'].listeners.change();
    byClass(ids['player-stats-comparison'],'stats-player').find(x=>x.textContent==='Gary Medel').onclick();
    assert.match(ids['detail-body'].textContent,/Ficha histórica · 2026/);
    assert.match(ids['detail-body'].textContent,/Estadísticas UC · 2026/);
    assert.match(ids['detail-body'].textContent,/Comparar temporadas/);
    assert.match(ids['detail-body'].textContent,/2027 · Sin registro en plantel/);
    assert.doesNotMatch(ids['detail-body'].textContent,/Mercado de fichajes/);
    assert.equal(byClass(ids['detail-body'],'profile-portrait')[0].src,'players/medel.webp');
    assert.match(ids['detail-body'].textContent,/Datos de referencia · API-Football/);
    assert.match(ids['detail-body'].textContent,/03\/08\/1987/);
    ids['close-dialog'].onclick();
    byClass(ids['player-stats-comparison'],'stats-player').find(x=>x.textContent==='Fernando Zampedri').onclick();
    assert.equal(byClass(ids['detail-body'],'profile-portrait')[0].src,'players/zampedri.webp');
    const timeline=byClass(ids['detail-body'],'player-timeline')[0];
    assert.ok(timeline);assert.equal(byClass(timeline,'timeline-point').length,30);
    let points=byClass(timeline,'timeline-point');
    const latestMinutes=points.findLastIndex(b=>!b.title.includes('Sin dato'));
    assert.ok(latestMinutes>=0);
    assert.equal(points.findIndex(b=>b.attrs['aria-pressed']==='true'),latestMinutes);
    const measure=byClass(timeline,'performance-select')[0];measure.value='goals';measure.listeners.change();
    points=byClass(timeline,'timeline-point');
    const expectedIndex=points[latestMinutes].title.includes('Sin dato')?points.findLastIndex(b=>!b.title.includes('Sin dato')):latestMinutes;
    assert.equal(points.findIndex(b=>b.attrs['aria-pressed']==='true'),expectedIndex);
    assert.match(timeline.textContent,/15 de 30 partidos conocidos con dato/);
    assert.ok(byClass(timeline,'timeline-value').some(b=>b.textContent==='—'));
    const choice=points.find(b=>b.title.includes('Goles: Sin dato')),choiceIndex=points.indexOf(choice);
    choice.onclick();assert.equal(choice.attrs['aria-pressed'],'true');
    assert.match(byClass(timeline,'timeline-match-detail')[0].textContent,/Goles: —/);
    assert.equal(byClass(timeline,'timeline-position')[0].textContent,'Partido '+(choiceIndex+1)+' de 30');
    const [prevArrow,nextArrow]=byClass(timeline,'timeline-arrow');
    assert.equal(prevArrow.attrs['aria-label'],'Partido anterior');assert.equal(nextArrow.attrs['aria-label'],'Partido siguiente');
    points[0].onclick();assert.equal(prevArrow.disabled,true);prevArrow.onclick();
    assert.equal(points[0].attrs['aria-pressed'],'true');
    nextArrow.onclick();assert.equal(points[1].attrs['aria-pressed'],'true');assert.equal(prevArrow.disabled,false);
    points.at(-1).onclick();assert.equal(nextArrow.disabled,true);nextArrow.onclick();
    assert.equal(points.at(-1).attrs['aria-pressed'],'true');
    prevArrow.onclick();assert.equal(points.at(-2).attrs['aria-pressed'],'true');
    const scroll=byClass(timeline,'timeline-scroll')[0],selected=points.at(-2);
    scroll.clientWidth=200;scroll.scrollWidth=1800;scroll.scrollLeft=0;scroll.scrollTop=12;
    scroll.getBoundingClientRect=()=>({left:20});
    selected.getBoundingClientRect=()=>({left:1530-scroll.scrollLeft,width:56});
    timeline.open=true;timeline.listeners.toggle();
    assert.equal(scroll.scrollLeft,1438);assert.equal(scroll.scrollTop,12);

    assert.match(ids['detail-body'].textContent,/2027 · No iniciada/);
    ids['close-dialog'].onclick();
    ids['stats-season'].value='2027';ids['stats-season'].listeners.change();
    assert.match(ids['player-stats-comparison'].textContent,/Temporada aún no iniciada/);
    assert.doesNotMatch(ids['player-stats-comparison'].textContent,/Gary Medel/);

    assert.equal(byClass(ids['pitch-players'],'shirt').find(x=>x.textContent==='9')?.textContent,'9');
    assert.ok(byClass(ids['pitch-players'],'marker').some(n=>n.dataset.role==='MO'));
    assert.ok(byClass(ids['pitch-players'],'marker').some(n=>n.dataset.role==='MCD-I'));
    assert.match(ids.needs.textContent,/4-2-3-1/);
    assert.match(ids.needs.textContent,/con PJ completos · sin ajuste/);
    assert.doesNotMatch(ids['pitch-players'].textContent,/Por reforzar/);
    ids['formation-system'].value='4-3-3';ids['formation-system'].listeners.change();
    assert.equal(byClass(ids['pitch-players'],'marker').length,11);
    assert.match(ids.needs.textContent,/4-3-3/);
    const mcd=byClass(ids['pitch-players'],'marker').find(n=>n.dataset.role==='MCD');
    assert.match(mcd.textContent,/Jhojan Valencia/);
    assert.match(ids.pending.textContent,/Pablo Ruiz/);
    groups['[data-mode]'].find(b=>b.dataset.mode==='rumors').onclick();
    assert.match(ids['pitch-players'].textContent,/Pablo Ruiz/);
    groups['[data-mode]'].find(b=>b.dataset.mode==='projected').onclick();
    groups['[data-view]'].find(b=>b.dataset.view==='list').onclick();
    assert.equal(ids.pitch.hidden,true);assert.equal(ids['position-list'].hidden,false);
    assert.equal(byClass(ids['position-list'],'position-row').length,11);
    groups['[data-mode]'].find(b=>b.dataset.mode==='confirmed').onclick();
    assert.doesNotMatch(ids['position-list'].textContent,/Pablo Ruiz/);
    assert.match(ids.needs.textContent,/Vigente \/ oficial/);
    ids['formation-system'].value='4-2-3-1';ids['formation-system'].listeners.change();
    assert.equal(byClass(ids['position-list'],'position-row').length,11);
    assert.match(ids.needs.textContent,/4-2-3-1/);
    groups['[data-view]'].find(b=>b.dataset.view==='once').onclick();
    assert.match(ids.pitch.className,/compact/);assert.equal(ids.pitch.hidden,false);
    assert.equal(byClass(ids['pitch-players'],'starter-status').filter(n=>n.textContent==='Refuerzo oficial').length,2);

    groups['[data-stat-filter]'].find(b=>b.dataset.statFilter==='oficial').onclick();
    assert.equal(ids['player-table'].children.length,2);assert.equal(location.hash,'mercado');assertPage('mercado');
    ids['reset-players'].onclick();assert.equal(ids['player-table'].children.length,12);
    ids['more-players'].onclick();assert.equal(ids['player-table'].children.length,24);
    ids['player-search'].value='pablo';ids['player-search'].listeners.input();
    assert.equal(ids['player-table'].children.length,1);
    location.hash='#plantilla';windowEvents.hashchange();assertPage('plantilla');
    assert.equal(ids['formation-system'].value,'4-2-3-1');assert.match(ids.pitch.className,/compact/);
    location.hash='#mercado';windowEvents.hashchange();assertPage('mercado');
    assert.equal(ids['player-search'].value,'pablo');assert.equal(ids['player-table'].children.length,1);
    const thumbnails=byClass(ids['player-table'],'player-thumbnail');
    assert.equal(thumbnails.length,1);
    assert.equal(thumbnails[0].src,'players/ruiz.webp');
    thumbnails[0].onerror();
    assert.equal(thumbnails[0].src,'players/default.svg');
    assert.equal(thumbnails[0].onerror,null);
    byClass(ids['player-table'],'player-link')[0].onclick();assert.equal(ids.details.open,true);
    assert.match(ids['detail-body'].textContent,/Pablo Ruiz/);
    assert.match(ids['detail-body'].textContent,/Comodoro de Rivadavia/);
    assert.match(ids['detail-body'].textContent,/Real Salt Lake/);
    assert.match(ids['detail-body'].textContent,/Ficha del jugador/);
    assert.match(ids['detail-body'].textContent,/Estadísticas UC · 2027/);
    assert.equal(byClass(ids['detail-body'],'profile-stat').length,7);
    assert.equal(byClass(ids['detail-body'],'profile-rate').length,2);
    ids['close-dialog'].onclick();assert.equal(ids.details.open,false);
    groups['[data-news]'].find(b=>b.dataset.news==='all').onclick();
    assert.equal(byClass(ids['news-list'],'news-card').length,9);
    assert.match(ids.sync.textContent,/Demostración/);
    // A new API revision updates only the visible route; the others refresh on entry.
    location.hash='#noticias';windowEvents.hashchange();assertPage('noticias');
    const oldHome=ids['home-news'].children[0],fresh=JSON.parse(JSON.stringify(seed));
    fresh.players.find(p=>p.id==='salinas').status='oficial';
    const news=fresh.news.find(s=>s.origin==='editorial');news.title='Noticia de validación de actualización';news.published_at='2026-12-27T11:59:00Z';
    const longEvidence='https://www.cooperativa.cl/noticias/'+ 'ruta-muy-larga-'.repeat(15)+'articulo.html';news.summary='Comprobada en '+longEvidence+'; acceso directo pendiente.';
    const detected={...news,id:'feed-new',origin:'feed',title:'Novedad detectada de mercado',published_at:'2026-12-27T12:00:00Z',signal:'',assessment:null,player_ids:[]};
    fresh.news.unshift(detected,{...detected,id:'feed-out',title:'Noticia ajena al mercado',published_at:'2026-12-27T12:01:00Z',assessment:{priority:'out_of_scope',claim:'unclear',source_type:'press',version:3}},{...detected,id:'feed-old',title:'Noticia anterior al corte',published_at:'2026-12-25T12:00:00Z'});
    const reviewed={...detected,id:'feed-'+ 'a'.repeat(32),title:'Noticia revisada sin cambio',published_at:'2026-12-27T11:58:00Z'};
    fresh.news.unshift(reviewed);
    fresh.news_reviews=[{id:reviewed.id,title:reviewed.title,source:reviewed.source,published_at:reviewed.published_at,reviewed_at:'2026-12-27T12:00:00Z',decision:'sin_cambio',url:'https://example.test/articulo',note:'Comprobada sin cambio del plantel'}];
    groups['[data-news]'].find(b=>b.dataset.news==='current').onclick();
    globalThis.fetch=async()=>({ok:true,json:async()=>fresh});
    await windowEvents.online();
    assert.match(ids['news-list'].textContent,/Noticia de validación de actualización/);
    assert.ok(byClass(ids['news-list'],'inline-evidence').some(a=>a.href===longEvidence&&a.textContent==='cooperativa.cl ↗'));
    assert.ok(!ids['news-list'].textContent.includes(longEvidence));
    assert.match(ids['news-list'].textContent,/; acceso directo pendiente/);
    assert.match(ids['news-list'].textContent,/Novedad detectada de mercado/);
    assert.doesNotMatch(ids['news-list'].textContent,/Noticia ajena al mercado|Noticia anterior al corte/);
    assert.match(ids['news-list'].textContent,/Noticia revisada sin cambio/);
    assert.match(ids['news-list'].textContent,/Comprobada sin cambio del plantel/);
    assert.equal(byClass(ids['editorial-queue'],'editorial-group').length,1);
    assert.match(ids['editorial-queue'].textContent,/Novedad detectada de mercado/);
    assert.doesNotMatch(ids['editorial-queue'].textContent,/Noticia revisada sin cambio|Noticia ajena al mercado|Noticia anterior al corte/);
    const editorialGroup=byClass(ids['editorial-queue'],'editorial-group')[0];
    editorialGroup.open=true;

    groups['[data-news]'].find(b=>b.dataset.news==='review').onclick();
    assert.match(ids['news-list'].textContent,/Novedad detectada de mercado/);
    assert.doesNotMatch(ids['news-list'].textContent,/Noticia revisada sin cambio/);
    assert.equal(byClass(ids['editorial-queue'],'editorial-group')[0],editorialGroup);
    assert.equal(editorialGroup.open,true);
    groups['[data-news]'].find(b=>b.dataset.news==='editorial').onclick();
    assert.match(ids['news-list'].textContent,/Noticia revisada sin cambio/);
    assert.doesNotMatch(ids['news-list'].textContent,/Novedad detectada de mercado/);
    groups['[data-news]'].find(b=>b.dataset.news==='current').onclick();

    assert.equal(ids['home-news'].children[0],oldHome);
    location.hash='#inicio';windowEvents.hashchange();assertPage('inicio');
    assert.match(ids['home-news'].textContent,/Noticia de validación de actualización/);
    assert.ok(byClass(ids['home-news'],'inline-evidence').some(a=>a.href===longEvidence));
    assert.ok(!ids['home-news'].textContent.includes(longEvidence));
    assert.match(ids['home-news'].textContent,/Novedad detectada de mercado/);
    assert.match(ids['home-news'].textContent,/Detectada · por revisar/);
    assert.doesNotMatch(ids['home-news'].textContent,/Noticia ajena al mercado|Noticia anterior al corte/);
    assert.notEqual(ids['home-news'].children[0],oldHome);
    const refreshedHome=ids['home-news'].children[0];
    location.hash='#mercado';windowEvents.hashchange();assertPage('mercado');
    assert.match(ids['market-updates'].textContent,/Novedad detectada de mercado/);
    assert.ok(byClass(ids['market-updates'],'inline-evidence').some(a=>a.href===longEvidence));
    assert.match(ids['market-updates'].textContent,/Detectada · por revisar/);
    assert.doesNotMatch(ids['market-updates'].textContent,/Noticia ajena al mercado|Noticia anterior al corte/);
    location.hash='#plantilla';windowEvents.hashchange();assertPage('plantilla');
    groups['[data-view]'].find(b=>b.dataset.view==='depth').onclick();
    const salinas=byClass(ids['pitch-players'],'alternative').find(b=>b.title.startsWith('Francisco Salinas · '));
    assert.ok(salinas);
    assert.equal(byClass(salinas,'alternative-status')[0]?.textContent,'Refuerzo oficial');
    assert.ok(salinas.className.includes('formation-tone-confirmed'));
    location.hash='#inicio';windowEvents.hashchange();assert.equal(ids['home-news'].children[0],refreshedHome);
    // Local countdown changes only on the visible home, preserving expanded controls.
    const first=fixturesFor()[0];
    if(first?.status==='scheduled'){
      const clock=byClass(ids['next-match'],'match-countdown')[0];
      const insights=byClass(ids['next-match'],'match-insights')[0];insights.open=true;
      const oldClock=clock.textContent;
      const originalNow=Date.now();
      Date.now=()=>originalNow+60000;intervals[30000]();
      assert.notEqual(clock.textContent,oldClock);
      assert.equal(byClass(ids['next-match'],'match-insights')[0],insights);assert.equal(insights.open,true);
      globalThis.document.hidden=true;
      const paused=clock.textContent;Date.now=()=>originalNow+120000;intervals[30000]();
      assert.equal(clock.textContent,paused);
      globalThis.document.hidden=false;
      Date.now=()=>Date.parse(first.kickoff)-20000;intervals[30000]();
      assert.match(ids['next-match'].textContent,/Falta menos de un minuto/);
      Date.now=()=>Date.parse(first.kickoff);intervals[30000]();
      const following=fixturesFor()[0];
      if(following){
        assert.ok(ids['next-match'].textContent.includes(fixtureDateLabel(following)));
        assert.ok(!ids['next-match'].textContent.includes('Falta menos de un minuto'));
      }else assert.match(ids['next-match'].textContent,/Fecha y hora por confirmar/);
      assert.equal(ids['home-news'].children[0],refreshedHome);
    }
  }finally{globalThis.setInterval=timer;Date.now=realNow}
});

test('individual statistics UI shows verified metrics, partial totals, filters and source links',async()=>{
  const {createProfileStatistics,renderComparison}=await import('../public/player-stats-ui.mjs');
  const {buildPlayerScope}=await import('../public/player-stats.mjs');
  const previous=globalThis.document;globalThis.document={createElement:t=>new Element(t)};
  try{
    const player={id:'zampedri',name:'Fernando Zampedri',roles:['DC'],status:'vigente'};
    const source='https://www.campeonatochileno.cl/match/example/';
    const match={id:'sample',home:'uc',away:'la-serena',competitionId:'liga-primera',competition:'Liga de Primera',phase:'Prueba',status:'played',kickoff:'2027-03-01T22:00:00Z',date:null,venue:null,source,result:{homeGoals:2,awayGoals:1,homePenalties:null,awayPenalties:null,confirmedOn:'2027-03-01',source}};
    const calendar={...structuredClone(calendarData),fixtures:[match,{...match,id:'sample-cup',competitionId:'copa-chile',competition:'Copa Chile'}],checkedOn:'2027-03-02'};
    const record={fixtureId:'sample',checkedOn:'2027-03-02',sources:[source],appearanceCoverage:'partial',disciplineComplete:false,players:[{playerId:'zampedri',matches:1,starts:1,minutes:90,goals:2,assists:null,yellow:0,red:0,cleanSheets:null,saves:null,goalsConceded:null}]};
    const data={schemaVersion:1,checkedOn:'2027-03-02',seasons:{2027:{matches:[record]}}};
    const now=Date.parse('2027-03-03T15:00:00Z');
    const root=createProfileStatistics(player,{calendar,data,now});
    assert.match(root.textContent,/2\*Goles/);assert.match(root.textContent,/—Asistencias/);
    assert.equal(walk(root,n=>n.tagName==='a')[0].href,source);
    const selects=walk(root,n=>n.tagName==='select');selects[1].value='liga-primera';selects[1].listeners.change();
    assert.equal(byClass(root,'profile-stat')[3].children[0].textContent,'2');
    assert.equal(byClass(root,'profile-rate')[0].children[0].textContent,'2,00');
    const comparison=new Element();let selected;
    renderComparison(comparison,[player],buildPlayerScope({calendar,data,now,competition:'liga-primera'}),'DC',p=>{selected=p});
    assert.match(comparison.textContent,/2,00/);byClass(comparison,'stats-player')[0].onclick();assert.equal(selected,player);
    assert.equal(byClass(comparison,'ranking-card').length,6);
    assert.match(comparison.textContent,/450 minutos documentados/);
    assert.ok(byClass(comparison,'ranking-avatar').some(img=>img.src==='players/zampedri.webp'));
    assert.ok(byClass(comparison,'podium-1').length>0);
    selected=null;byClass(comparison,'ranking-player')[0].onclick();assert.equal(selected,player);
  }finally{globalThis.document=previous}
});


test('rankings hide reference markers while the detailed table and footer preserve provenance',async()=>{
  const {renderComparison}=await import('../public/player-stats-ui.mjs');
  const {buildPlayerScope}=await import('../public/player-stats.mjs');
  const previous=globalThis.document;globalThis.document={createElement:t=>new Element(t)};
  try{
    const scope=buildPlayerScope({year:2026,competition:'liga-primera',reference:true,now:Date.parse('2026-12-29T22:00:00Z')});
    const root=new Element();
    renderComparison(root,[],scope,'all',()=>{});
    const rankings=byClass(root,'player-rankings')[0],values=byClass(rankings,'ranking-value');
    assert.ok(values.some(v=>v.textContent==='2405'));
    assert.ok(values.every(v=>!v.textContent.includes('†')));
    assert.ok(values.some(v=>v.title?.includes('referencia no oficial')));
    assert.match(byClass(root,'player-stats-table')[0].textContent,/2405†/);
    assert.match(byClass(root,'stats-legend')[0].textContent,/† Fuente estadística de referencia/);
    assert.match(root.children.at(-1).textContent,/Datos estadísticos de referencia · metodología y fuentes/);
  }finally{globalThis.document=previous}
});

test('historical cumulative cards display partial leaders without reference symbols, and reveal more rows',async()=>{
 const {renderComparison}=await import('../public/player-stats-ui.mjs');
 const {buildPlayerScope}=await import('../public/player-stats.mjs');
 const previous=globalThis.document;globalThis.document={createElement:t=>new Element(t)};
 try{
  const scope=buildPlayerScope({year:2026,competition:'all',reference:true,now:Date.parse('2026-12-29T22:00:00Z')});
  const root=new Element();let selected;
  renderComparison(root,[],scope,'all',p=>{selected=p});
  const cards=byClass(root,'ranking-card'),assists=cards[1],minutes=cards[2],starts=cards[3];
  assert.match(byClass(assists,'ranking-row')[0].textContent,/Justo Giani≥ 13/);
  assert.match(assists.textContent,/Matías Palavecino≥ 12/);
  assert.match(byClass(assists,'ranking-provisional')[0].textContent,/Clasificación provisional/);
  assert.match(byClass(minutes,'ranking-row')[0].textContent,/Fernando Zampedri≥ 2450/);
  assert.match(byClass(starts,'ranking-row')[0].textContent,/Jhojan Valencia≥ 35/);
  const more=byClass(assists,'ranking-partial')[0];
  assert.match(more.textContent,/Ver 12 más/);
  assert.ok(byClass(more,'ranking-player').some(x=>x.textContent==='Eugenio Mena'));
  byClass(more,'ranking-player').find(x=>x.textContent==='Eugenio Mena').onclick();assert.equal(selected.id,'mena');
  assert.ok(byClass(root,'ranking-value').every(v=>!v.textContent.includes('†')));
  assert.ok(cards.slice(4).every(c=>byClass(c,'ranking-row').length===0));
 }finally{globalThis.document=previous}
});

test('timeline reveals its selected point horizontally and clamps both ends without vertical scrolling',async()=>{
 const {revealTimelinePoint,createPlayerTimeline}=await import('../public/performance-ui.mjs');
 const scroll={clientWidth:200,clientLeft:2,scrollWidth:800,scrollLeft:0,scrollTop:25,getBoundingClientRect:()=>({left:10})};
 const point={getBoundingClientRect:()=>({left:500-scroll.scrollLeft,width:56})};
 revealTimelinePoint(scroll,point);assert.equal(scroll.scrollLeft,416);assert.equal(scroll.scrollTop,25);
 revealTimelinePoint(scroll,{getBoundingClientRect:()=>({left:1000,width:56})});assert.equal(scroll.scrollLeft,600);
 revealTimelinePoint(scroll,{getBoundingClientRect:()=>({left:-1000,width:56})});assert.equal(scroll.scrollLeft,0);
 scroll.clientWidth=0;scroll.scrollLeft=12;revealTimelinePoint(scroll,point);assert.equal(scroll.scrollLeft,12);

 const {buildPlayerScope}=await import('../public/player-stats.mjs');
 const previous=globalThis.document;globalThis.document={createElement:t=>new Element(t)};
 try{
  const player={id:'zampedri',name:'Fernando Zampedri',roles:['DC'],status:'vigente'};
  const source='https://www.campeonatochileno.cl/match/example/';
  const fixtures=[1,2,3].map(i=>({id:'sample-'+i,home:'uc',away:'la-serena',competitionId:'liga-primera',competition:'Liga de Primera',phase:'Prueba',status:'played',kickoff:'2027-03-0'+i+'T22:00:00Z',date:null,venue:null,source,result:{homeGoals:2,awayGoals:1,homePenalties:null,awayPenalties:null,confirmedOn:'2027-03-0'+i,source}}));
  const calendar={...structuredClone(calendarData),fixtures,checkedOn:'2027-03-04'};
  const records=[{playerId:'zampedri',matches:1,starts:1,minutes:90,goals:1,assists:null,yellow:0,red:0,cleanSheets:null,saves:null,goalsConceded:null},{playerId:'zampedri',matches:1,starts:0,minutes:0,goals:null,assists:null,yellow:0,red:0,cleanSheets:null,saves:null,goalsConceded:null}].map((p,i)=>({fixtureId:'sample-'+(i+1),checkedOn:'2027-03-04',sources:[source],appearanceCoverage:'partial',disciplineComplete:false,players:[p]}));
  const data={schemaVersion:1,checkedOn:'2027-03-04',seasons:{2027:{matches:records}}};
  const scope=buildPlayerScope({calendar,data,now:Date.parse('2027-03-05T15:00:00Z'),competition:'liga-primera'});
  const graph=createPlayerTimeline(player,scope),metric=byClass(graph,'performance-select')[0],selected=()=>byClass(graph,'timeline-point').findIndex(b=>b.attrs['aria-pressed']==='true');
  assert.equal(selected(),1); // zero minutes is an accredited value; the latest result without a row is unknown
  metric.value='goals';metric.listeners.change();assert.equal(selected(),0);
  metric.value='assists';metric.listeners.change();assert.equal(selected(),0); // no verified assists; retain selection
  assert.match(graph.textContent,/No hay valores por partido verificados/);
  const unknownGraph=createPlayerTimeline(player,{...scope,records:new Map()});
  assert.equal(byClass(unknownGraph,'timeline-point').findIndex(b=>b.attrs['aria-pressed']==='true'),2);
  assert.match(byClass(unknownGraph,'timeline-match-detail')[0].textContent,/Minutos: —/);
 }finally{globalThis.document=previous}
});
