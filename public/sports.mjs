import {playerPhotos} from "./players-data.mjs";
import {sportingData} from './sports-data.mjs';
import {pendingStatus} from './engine.mjs';

export function pendingOverview(players, starters) {
  const picked = new Set(starters.map(s => s.player?.id));
  return players.filter(pendingStatus).map(p => ({...p, inProjectedXI: picked.has(p.id)}));
}

export function ageAt(birthDate, date) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(birthDate||'')||!/^\d{4}-\d{2}-\d{2}$/.test(date||''))return null;
  const [y,m,d]=birthDate.split('-').map(Number), [ay,am,ad]=date.split('-').map(Number);
  if(birthDate>date)return null;
  return ay-y-((am<m||(am===m&&ad<d))?1:0);
}

export function profileFor(player, data=sportingData){
  const bio=data.profiles[player.id]||{};
  // Only a number explicitly assigned for this season is presented as confirmed.
  const valid=n=>Number.isInteger(n)&&n>=1&&n<=99;
  const confirmed=valid(bio.number)&&bio.numberSeason===data.season.year;
  const previous=!confirmed&&valid(bio.previousNumber)&&bio.previousSeason===data.season.year-1;
  const dorsal=confirmed?bio.number:previous?bio.previousNumber:null;
  return {...bio,...playerPhotos[player.id],dorsal,dorsalStatus:confirmed?'confirmed':previous?'reference':'unknown',
    age:ageAt(bio.birthDate,data.checkedOn)};
}
export const statLabels={matches:'Partidos',starts:'Titularidades',minutes:'Minutos',goals:'Goles',assists:'Asistencias',yellow:'Amarillas',red:'Rojas',cleanSheets:'Vallas invictas',saves:'Atajadas',goalsConceded:'Goles recibidos'};
export function statsFor(player,data=sportingData){
  const keys=['matches','starts','minutes','goals','assists','yellow','red'];
  if(player.roles.includes('POR'))keys.push('cleanSheets','saves','goalsConceded');
  const row=data.season.statistics[player.id];
  return keys.map(key=>({key,label:statLabels[key],value:Number.isInteger(row?.[key])&&row[key]>=0?row[key]:data.season.status==='not_started'?0:null}));
}
export function fixturesFor(data=sportingData,now=Date.now()){
  const matches=Array.isArray(data.fixtures)?data.fixtures:data.nextMatch?[data.nextMatch]:[];
  return matches.filter(match=>{
    const time=Date.parse(match?.kickoff);
    return match&&data.teams[match.home]&&data.teams[match.away]&&match.home!==match.away&&
      [match.home,match.away].includes('uc')&&Number.isFinite(time)&&time>now&&
      typeof match.competition==='string'&&match.competition.trim()&&/^https:\/\//.test(match.source||'');
  }).sort((a,b)=>Date.parse(a.kickoff)-Date.parse(b.kickoff))
    .map(match=>({...match,homeTeam:data.teams[match.home],awayTeam:data.teams[match.away]}));
}
export function fixtureFor(data=sportingData,now=Date.now()){
  return fixturesFor(data,now)[0]||null;
}
