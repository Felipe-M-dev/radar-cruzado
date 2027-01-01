import {leagueRounds,fixtureDay,defaultLeagueRound,filterLeagueRounds} from './league-fixture.mjs';
import {fixtureDateLabel,localDayLabel} from './calendar.mjs';
import {validResult} from './competition.mjs';
import {teamIdentity} from './team-identity.mjs';
const el=(tag,cls='',text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(text);return n};
const option=(value,text)=>{const n=el('option','',text);n.value=String(value);return n};
function filter(label,choices,selected){
 const field=el('label','league-fixture-field'),select=el('select');
 select.setAttribute('aria-label',label);
 for(const [value,text] of choices)select.append(option(value,text));
 select.value=String(selected);field.append(el('span','',label),select);return {field,select};
}
function roundHeading(matches){
 const dates=new Set(matches.map(fixtureDay));
 if(dates.size===1&&matches.every(m=>m.status==='weekend')&&fixtureDay(matches[0]))return 'Fin de semana del '+localDayLabel(fixtureDay(matches[0]));
 return '';
}
function matchRow(m,data,common,now){
 const row=el('div','league-fixture-match'+([m.home,m.away].includes('uc')?' league-fixture-uc':''));
 const verified=validResult(m,data,now),score=verified?m.result.homeGoals+' – '+m.result.awayGoals:'vs.';
 const left=teamIdentity(m.homeTeam,{id:m.home}),right=teamIdentity(m.awayTeam,{id:m.away});
 row.append(left,el('strong','league-fixture-score',score),right);
 if(!common){
  const status=m.status==='cancelled'?'Cancelado':m.status==='played'&&!verified?'Resultado pendiente':fixtureDateLabel(m);
  row.append(el('small','league-fixture-date',status));
 }
 return row;
}
export function renderLeagueFixture(root,data,selection={},now=Date.now()){
 root.replaceChildren();
 const rounds=leagueRounds(data);
 if(!rounds.length){root.append(el('p','muted','Fixture pendiente'));return}
 const ids=[...new Set(rounds.flatMap(r=>r.matches.flatMap(m=>[m.home,m.away])))].sort((a,b)=>data.teams[a].name.localeCompare(data.teams[b].name,'es'));
 const selectedRound=selection.round??defaultLeagueRound(rounds,now),selectedTeam=ids.includes(selection.team)?selection.team:'all';
 const filters=el('div','league-fixture-filters');
 const jornada=filter('Jornada Liga de Primera',[['all','Todas las fechas'],...rounds.map(r=>[r.round,'Fecha '+r.round+(r.round<=15?' · Primera rueda':' · Segunda rueda')])],selectedRound);
 const equipo=filter('Equipo Liga de Primera',[['all','Todos los equipos'],...ids.map(id=>[id,data.teams[id].name])],selectedTeam);
 filters.append(jornada.field,equipo.field);
 const controls=el('div','league-fixture-controls'),prev=el('button','secondary','‹ Anterior'),next=el('button','secondary','Siguiente ›');
 prev.type=next.type='button';controls.append(prev,next);
 const content=el('div','league-fixture-rounds');content.setAttribute('aria-live','polite');
 const draw=()=>{
  selection.round=jornada.select.value;selection.team=equipo.select.value;
  const visible=filterLeagueRounds(rounds,selection.round,selection.team);
  content.replaceChildren();
  prev.disabled=selection.round==='all'||Number(selection.round)<=rounds[0].round;
  next.disabled=selection.round==='all'||Number(selection.round)>=rounds.at(-1).round;
  for(const r of visible){
   const section=el('section','league-fixture-round'),header=el('div','league-fixture-round-heading'),matches=el('div','league-fixture-matches'),common=roundHeading(r.matches);
   header.append(el('h3','','Fecha '+r.round),el('span','muted',common));
   if(common)header.append(el('small','muted','Día y hora por confirmar'));
   for(const m of r.matches)matches.append(matchRow(m,data,common,now));
   section.append(header,matches);content.append(section);
  }
 };
 jornada.select.addEventListener('change',draw);equipo.select.addEventListener('change',draw);
 prev.onclick=()=>{jornada.select.value=String(Number(jornada.select.value)-1);draw()};
 next.onclick=()=>{jornada.select.value=String(Number(jornada.select.value)+1);draw()};
 const credits=el('details','league-fixture-credits'),a=el('a','','Escudo de San Luis: Patricio Villarroel / David C. S., Wikimedia Commons'),license=el('a','','CC BY-SA 4.0');
 a.href=data.teams['san-luis']?.source||'https://commons.wikimedia.org/wiki/File:LOGO_SAN_LUIS_DE_QUILLOTA_OFICIAL.png';license.href='https://creativecommons.org/licenses/by-sa/4.0/';
 a.target=license.target='_blank';a.rel=license.rel='noopener noreferrer';
 credits.append(el('summary','','Información del calendario'),el('p','muted','240 encuentros · fechas de jornada sujetas a programación y reprogramación.'),a,el('span','muted',' · '),license,el('span','muted',' · imagen reducida a 250 px.'));
 root.append(filters,controls,content,credits);draw();
}
