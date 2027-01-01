import {UC,scoredFixture} from './historical-archive.mjs';
import {createHistoricalSearch,historicalSearchStatus} from './historical-search.mjs';

const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n};
const button=(name,fn)=>{const b=el('button','api-detail-link',name);b.type='button';b.addEventListener('click',fn);return b};
const fmt=new Intl.DateTimeFormat('es-CL',{dateStyle:'medium',timeZone:'America/Santiago'});
const date=m=>Number.isFinite(Date.parse(m.date??''))?fmt.format(new Date(m.date)):'Sin fecha';
const baseFilters=()=>({query:'',year:'all',team:String(UC),competition:'all',page:1});
const matchFilters=()=>({...baseFilters(),rival:'all',locality:'all',result:'all',detailOnly:false,player:null});
export const createSearchState=()=>({mode:'players',players:baseFilters(),matches:matchFilters()});

function field(parent,label,input){
 const f=el('label','dc-history-field');input.setAttribute('aria-label',label);f.append(el('span','',label),input);parent.append(f);return input;
}
function options(input,opts,value){
 input.replaceChildren();
 for(const [v,t] of opts){const o=el('option','',t);o.value=String(v);input.append(o)}
 input.value=String(value);
}
function selection(parent,label,opts,value,change){
 const input=field(parent,label,el('select'));options(input,opts,value);input.addEventListener('change',()=>change(input.value));return input;
}
const count=(n,s,p)=>n+' '+(n===1?s:p);
export function renderHistoricalSearch(root,{data,catalog,state,table,teamName,teamBadge,competitionName,phase,playerLabel,scoreCard,matchDetailButton}){
 const engine=createHistoricalSearch(data,catalog,{teamName,competitionName,phase});
 const nav=el('div','dc-history-subtabs dc-search-subtabs'),controls=el('div','dc-search-controls'),results=el('div','dc-search-results');
 nav.setAttribute('role','group');nav.setAttribute('aria-label','Tipo de búsqueda histórica');
 const modes=[['players','Buscar jugadores'],['matches','Buscar partidos']],modeButtons=new Map();
 for(const [k,label] of modes){const b=button(label,()=>{state.mode=k;renderMode()});nav.append(b);modeButtons.set(k,b)}
 const header=el('div','dc-search-heading');
 header.append(el('h3','','Busca en el archivo 2018–2026'),el('p','muted','Primera División y otras competiciones de la UC registradas. Por defecto, Universidad Católica; cambia el equipo para explorar todo el archivo.'));
 root.replaceChildren(header,nav,controls,results);
 if(data.coverage.conflicts.length||data.coverage.missingDetails)root.append(el('p','dc-history-warning','Cobertura: '+data.coverage.conflicts.length+' IDs de partidos contradictorios excluidos; '+data.coverage.missingDetails+' fichas listadas no conciliadas.'));
 const teamOpts=[['all','Todos los equipos'],...engine.teamIds.map(v=>[v,teamName(v)])];
 const compOpts=[['all','Todas las competiciones'],...engine.competitionIds.map(v=>[v,competitionName(v)])];
 const seasonOpts=[['all','Todas las temporadas'],...data.years.map(y=>[y,y])];
 function renderMode(){
   const key=state.mode,isPlayers=key==='players',s=state[key];
   for(const [k,b] of modeButtons)b.setAttribute('aria-pressed',String(k===key));
   controls.replaceChildren();results.replaceChildren();
   if(!teamOpts.some(([v])=>String(v)===String(s.team)))s.team='all';
   if(!compOpts.some(([v])=>String(v)===String(s.competition)))s.competition='all';
   if(!seasonOpts.some(([v])=>String(v)===String(s.year)))s.year='all';
   const searchRow=el('div','dc-search-query'),input=el('input','dc-search-input');
   input.type='search';input.autocomplete='off';input.value=s.query;
   input.placeholder=isPlayers?'Ej. Fernando Zampedri, Valdés':'Ej. Colo-Colo, 3-1, San Carlos de Apoquindo';
   field(searchRow,isPlayers?'Nombre del jugador':'Equipo, fecha, marcador o estadio',input);
   searchRow.append(button('Restablecer filtros',()=>{state[key]=isPlayers?baseFilters():matchFilters();renderMode()}));controls.append(searchRow);
   const filters=el('div','dc-search-filters');controls.append(filters);
   function change(k,v){s[k]=v;s.page=1;update()}
   selection(filters,'Temporada de búsqueda',seasonOpts,s.year,v=>change('year',v));
   let rivalSelect,localSelect,resultSelect;
   const localOpts=[['all','Cualquier localía'],['home','Local'],['away','Visita']];
   const resultOpts=()=>[['all','Todos los resultados'],['final','Con marcador final válido'],['pending','Sin marcador final válido'],...(s.team!=='all'?[['win','Victoria'],['draw','Empate'],['loss','Derrota']]:[])];
   function rivals(){return [['all','Todos los rivales'],...engine.teamIds.filter(id=>String(id)!==s.team).map(id=>[id,teamName(id)])]}
   function applyTeamFilter(v){
     s.team=v;s.page=1;
     if(!isPlayers){
       if(s.rival===v||v==='all')s.rival='all';
       if(v==='all'){s.locality='all';if(['win','draw','loss'].includes(s.result))s.result='all'}
       options(rivalSelect,rivals(),s.rival);rivalSelect.disabled=v==='all';
       localSelect.value=s.locality;localSelect.disabled=v==='all';
       options(resultSelect,resultOpts(),s.result);
     }
     update();
   }
   selection(filters,'Equipo de búsqueda',teamOpts,s.team,applyTeamFilter);
   selection(filters,'Competición de búsqueda',compOpts,s.competition,v=>change('competition',v));
   if(isPlayers)controls.append(el('p','muted','Equipos y temporadas según nóminas o registros estadísticos del archivo; no implican minutos jugados.'));
   if(!isPlayers){
     if(s.rival===s.team||s.team==='all')s.rival='all';
     if(s.team==='all'){s.locality='all';if(['win','draw','loss'].includes(s.result))s.result='all'}
     rivalSelect=selection(filters,'Rival de búsqueda',rivals(),s.rival,v=>change('rival',v));rivalSelect.disabled=s.team==='all';
     localSelect=selection(filters,'Localía de búsqueda',localOpts,s.locality,v=>change('locality',v));localSelect.disabled=s.team==='all';
     resultSelect=selection(filters,'Resultado de búsqueda',resultOpts(),s.result,v=>change('result',v));
     const extra=el('div','dc-search-extra'),checkbox=el('input');checkbox.type='checkbox';checkbox.checked=!!s.detailOnly;
     const checked=el('label','dc-search-check');checked.append(checkbox,el('span','','Solo partidos con ficha'));checkbox.addEventListener('change',()=>change('detailOnly',checkbox.checked));extra.append(checked);
     if(s.player!=null){
       const selected=engine.getPlayer(s.player);
       if(!selected)s.player=null;
       else{
         const chip=el('div','dc-search-player-filter');chip.append(el('span','','En nómina: '+selected.name),button('Quitar jugador',()=>{s.player=null;s.page=1;renderMode()}));extra.append(chip);
       }
     }
     controls.append(extra,el('p','muted','Marcador en orden local–visita. Victoria, empate y derrota se aplican al equipo seleccionado.'));
     if(s.player!=null)controls.append(el('p','muted','Se incluyen titulares y suplentes inscritos en la ficha del encuentro. No equivale a partidos jugados; el filtro de equipo se aplica a la nómina del jugador.'));
   }
   input.addEventListener('input',()=>change('query',input.value));
   const summary=el('p','dc-search-summary'),pagination=el('div','dc-history-pagination'),list=el('div','dc-search-list');
   summary.setAttribute('role','status');
   const pageText=el('span'),prev=button('Anterior',()=>{s.page--;update()}),next=button('Siguiente',()=>{s.page++;update()});
   pagination.append(prev,pageText,next);results.append(summary,list,pagination);
   const perPage=isPlayers?15:12;
   function goToSquads(p){
     state.matches={...matchFilters(),team:s.team,year:s.year,competition:s.competition,player:p.id,detailOnly:true};
     state.mode='matches';renderMode();
     modeButtons.get('matches')?.focus?.();
   }
   function playerRows(page){
     return table(['Jugador','Equipos','Temporadas registradas','Nóminas'],page.map(p=>{
       const clubs=[...new Set(p.affiliations.map(a=>a[1]))].sort((a,b)=>teamName(a).localeCompare(teamName(b),'es'));
       const years=p.affiliations.length?[...new Set(p.affiliations.map(a=>a[0]))].sort((a,b)=>b-a):p.years.filter(y=>s.year==='all'||y===Number(s.year));
       const teamList=el('div','dc-search-clubs');for(const id of clubs)teamList.append(teamBadge(id));if(!clubs.length)teamList.append(el('span','muted','Sin equipo identificado en el filtro'));
       const roster=p.affiliations.some(a=>(a[3]&2)!==0),action=roster?button('Ver partidos en nómina',()=>goToSquads(p)):el('span','muted','Sin nóminas en el filtro');
       return {values:[playerLabel(p.id,p.name,years[0]),teamList,years.join(' · ')||'—',action]};
     }),'Resultados de búsqueda de jugadores');
   }
   function matchRows(page){
     const cards=el('div','api-reference-matches dc-search-matches');
     for(const m of page){
       const card=el('article','api-reference-match dc-history-match dc-search-match'),top=el('div','dc-history-match-top');
       top.append(el('small','muted',date(m)+' · '+historicalSearchStatus(m)));
       if(s.team!=='all'&&scoredFixture(m)){
         const local=m.home===Number(s.team),a=local?m.goals.home:m.goals.away,b=local?m.goals.away:m.goals.home,k=a>b?'V':a===b?'E':'D';
         const chip=el('span','dc-history-result dc-history-result-'+k,k);chip.setAttribute('aria-label',({V:'Victoria',E:'Empate',D:'Derrota'})[k]);top.append(chip);
       }
       const valid=scoredFixture(m);
       card.append(top,scoreCard({...m,hg:valid?m.goals.home:null,ag:valid?m.goals.away:null}),el('p','muted dc-history-match-meta','Temporada '+m.season+' · '+competitionName(m.competition)+' · '+phase(m.round||'Sin fase')));
       if(m.venue?.name)card.append(el('p','muted dc-history-match-meta',m.venue.name));
       if(m.status?.short==='PEN'&&m.penalty?.home!=null&&m.penalty?.away!=null)card.append(el('p','muted dc-history-match-meta','Penales: '+m.penalty.home+' – '+m.penalty.away));
       if(!valid)card.append(el('small','muted','Sin marcador final válido'));
       card.append(matchDetailButton(m));cards.append(card);
     }
     return cards;
   }
   function update(){
     const rows=isPlayers?engine.searchPlayers(s):engine.searchMatches(s),pages=Math.max(1,Math.ceil(rows.length/perPage));
     s.page=Math.max(1,Math.min(s.page,pages));
     const start=(s.page-1)*perPage,shown=rows.slice(start,start+perPage);
     summary.textContent=count(rows.length,isPlayers?'jugador encontrado':'partido encontrado',isPlayers?'jugadores encontrados':'partidos encontrados')+(rows.length?' · '+(start+1)+'–'+Math.min(start+perPage,rows.length)+' de '+rows.length:'');
     if(!rows.length)list.replaceChildren(el('p','muted dc-search-empty','No hay coincidencias para estos filtros. Prueba otra búsqueda o selecciona todos los equipos.'));
     else list.replaceChildren(isPlayers?playerRows(shown):matchRows(shown));
     pagination.hidden=pages<=1;pageText.textContent=s.page+' / '+pages;prev.disabled=s.page===1;next.disabled=s.page===pages;
   }
   update();
 }
 renderMode();
}
