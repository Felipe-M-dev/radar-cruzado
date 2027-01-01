// V10.5 · Search derived from local archive, joined strictly by provider IDs.
import {historicalFixtures,scoredFixture} from './historical-archive.mjs';
const id=v=>Number.isSafeInteger(v)&&v>0;
const uniq=v=>[...new Set(v)];
const text=v=>typeof v==='string'?v.trim():'';
const names=v=>uniq(v.map(text).filter(Boolean));
const collator=new Intl.Collator('es',{sensitivity:'base'});
const sortNames=(a,b)=>collator.compare(a,b);
const fixtureSignature=m=>JSON.stringify([m.id,m.season,m.home,m.away,m.competition,m.round,m.date,m.status?.short,m.played,m.goals?.home,m.goals?.away]);
const evidence={stats:1,lineup:2};

export function buildHistoricalSearch(seasons,playerSeasons,catalog,profiles,readDetail){
 const entries=new Map(),profileMap=new Map();
 const years=uniq(seasons.map(s=>s.season)).sort((a,b)=>b-a),validYears=new Set(years);
 for(const p of profiles){
   if(!id(p.id)||!p.profile)continue;
   if(profileMap.has(p.id)){profileMap.set(p.id,null);continue}
   profileMap.set(p.id,p.profile);
 }
 function getPlayer(pid){
   if(!entries.has(pid))entries.set(pid,{id:pid,names:new Set(),years:new Set(),affiliations:new Map()});
   return entries.get(pid);
 }
 for(const p of catalog.players??[]){
   if(!id(p.id))continue;
   const e=getPlayer(p.id);
   for(const n of names(p.names??[]))e.names.add(n);
   for(const year of p.seasons??[])if(validYears.has(year))e.years.add(year);
 }
 function addAffiliation(pid,year,team,comp,flag){
   if(!id(pid)||!id(team)||!id(comp)||!validYears.has(year))return;
   const e=getPlayer(pid),key=[year,team,comp].join(':');
   const a=e.affiliations.get(key)??[year,team,comp,0];a[3]|=flag;
   e.affiliations.set(key,a);e.years.add(year);
 }
 for(const s of playerSeasons)for(const p of s.rows??[])addAffiliation(p.player,s.season,p.team,p.competition,evidence.stats);
 const {rows,conflicts}=historicalFixtures(seasons),seen=new Map(),excluded=new Set(conflicts);
 for(const s of seasons)for(const m of s.fixtures){
   if(!id(m.id))continue;
   const sig=fixtureSignature({...m,season:m.season??s.season});
   if((seen.has(m.id)&&seen.get(m.id)!==sig)||(m.season!=null&&m.season!==s.season))excluded.add(m.id);
   seen.set(m.id,sig);
 }
 let details=0,rosters=0,missingDetails=0;
 const matches=[];
 for(const m of rows){
   if(excluded.has(m.id)||!id(m.home)||!id(m.away)||m.home===m.away||!id(m.competition)||!validYears.has(m.season))continue;
   const lineups=[];
   let available=false;
   if(m.detail){
     const d=readDetail(m);
     if(d?.match&&fixtureSignature(d.match)===fixtureSignature(m)){
       available=true;details++;
       const blocks=(d.lineups??[]).filter(l=>l.team===m.home||l.team===m.away);
       // Only a unique block per team. Repeated IDs in a roster or on both
       // sides do not prove a player-club association.
       const all=blocks.filter(b=>blocks.filter(x=>x.team===b.team).length===1).map(b=>({team:b.team,players:[...(b.startXI??[]),...(b.substitutes??[])]}));
       const flat=blocks.flatMap(b=>[...(b.startXI??[]),...(b.substitutes??[])].filter(p=>id(p.id)).map(p=>p.id));
       const counts=new Map();for(const pid of flat)counts.set(pid,(counts.get(pid)??0)+1);
       for(const b of all){
         const players=b.players.filter(p=>id(p.id)&&counts.get(p.id)===1);
         if(!players.length)continue;
         lineups.push([b.team,players.map(p=>p.id).sort((a,b)=>a-b)]);
         for(const p of players){
           addAffiliation(p.id,m.season,b.team,m.competition,evidence.lineup);
           if(text(p.name))getPlayer(p.id).names.add(text(p.name));
         }
       }
       if(lineups.length)rosters++;
     }else missingDetails++;
   }
   const {home,away,season,competition,round,date,goals,played,venue,score,status}=m;
   matches.push({id:m.id,season,home,away,competition,round,date,played,goals,status:{short:status?.short},venue,penalty:score?.penalty??null,detail:available,lineups});
 }
 const players=[...entries.values()].filter(e=>e.names.size||e.affiliations.size).map(e=>{
   const profile=profileMap.get(e.id),full=[text(profile?.firstname),text(profile?.lastname)].filter(Boolean).join(' ');
   const aliases=names([...e.names,text(profile?.name),full]);
   // Use the complete captured name if available; never use a current club or
   // position from the profile as historical affiliation evidence.
   const name=full||aliases.sort((a,b)=>b.length-a.length||sortNames(a,b))[0]||'Jugador '+e.id;
   return {id:e.id,name,aliases:names([name,...aliases]),years:[...e.years].sort((a,b)=>b-a),
     affiliations:[...e.affiliations.values()].sort((a,b)=>b[0]-a[0]||a[1]-b[1]||a[2]-b[2])};
 }).sort((a,b)=>a.id-b.id);
 return {schemaVersion:1,years,players,matches,coverage:{conflicts:[...excluded].sort((a,b)=>a-b),details,rosters,missingDetails}};
}

export function normalizeSearch(value){return String(value??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()}
const tokenize=s=>normalizeSearch(s).split(' ').filter(Boolean);
const allTokenMatch=(tokens,words)=>tokens.every(t=>words.some(w=>t.length<=2?w===t:w.includes(t)));
const shortDate=new Intl.DateTimeFormat('es-CL',{timeZone:'America/Santiago',day:'2-digit',month:'2-digit',year:'numeric'});
const longDate=new Intl.DateTimeFormat('es-CL',{timeZone:'America/Santiago',day:'numeric',month:'long',year:'numeric'});
const dateKey=m=>{
 if(!Number.isFinite(Date.parse(m.date??'')))return null;
 const p=Object.fromEntries(shortDate.formatToParts(new Date(m.date)).map(x=>[x.type,x.value]));
 return [Number(p.year),Number(p.month),Number(p.day)].join('-');
};
const dateFormats=m=>{
 if(!Number.isFinite(Date.parse(m.date??'')))return [];
 const formatted=shortDate.format(new Date(m.date));
 const long=longDate.format(new Date(m.date));
 return [formatted,long,formatted.replace(/(\d{2})[^\d](\d{2})[^\d](\d{4})/,'$3-$2-$1')];
};
const aliasesByClub={
 2994:['Universidad Católica','UC','U Católica','Católica','Los Cruzados'],
 2315:['Colo Colo','Colo-Colo'],
 2323:['Universidad de Chile','U de Chile','U Chile','La U'],
 2324:['Universidad de Concepción','U de Concepción','U de Conce'],
 2325:['Everton','Everton de Viña'],
 2320:["O Higgins","OHiggins","O’Higgins"],
 2329:['Audax Italiano'],2337:['Ñublense']
};
const scope=(v,filter)=>filter==='all'||filter==null||Number(filter)===v;
export const affiliationScope=(a,filters)=>scope(a[0],filters.year)&&scope(a[1],filters.team)&&scope(a[2],filters.competition);
const matchStatuses={FT:'Finalizado',AET:'Tras prórroga',PEN:'Por penales',NS:'Programado',CANC:'Cancelado',PST:'Aplazado',AWD:'Adjudicado',WO:'No disputado',INT:'Interrumpido',ABD:'Abandonado'};
export const historicalSearchStatus=m=>matchStatuses[m.status?.short]??m.status?.short??'Sin estado';
const ordered=(list,key)=>list.slice().sort((a,b)=>sortNames(key(a),key(b))||a.id-b.id);
function extractScore(query){
 const found=/(?:^|\s)(\d{1,2})\s*[-–:]\s*(\d{1,2})(?=\s|$)/u.exec(query);
 return found?{query:query.slice(0,found.index)+' '+query.slice(found.index+found[0].length),score:[Number(found[1]),Number(found[2])]}:{query,score:null};
}
function extractDate(query){
 const hit=/(?:^|\s)(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?=\s|$)|(?:^|\s)(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?=\s|$)/u.exec(query);
 if(!hit)return {query,date:null};
 const parts=hit[1]?[hit[1],hit[2],hit[3]]:[hit[6],hit[5],hit[4]];
 return {query:query.slice(0,hit.index)+' '+query.slice(hit.index+hit[0].length),date:parts.map(Number).join('-')};
}
export function createHistoricalSearch(data,catalog,{teamName,competitionName,phase=x=>x}){
 const teamAliases=new Map((catalog.teams??[]).map(t=>[t.id,t.names??[]])),leagueAliases=new Map((catalog.leagues??[]).map(c=>[c.id,c.names??[]]));
 const clubWords=pid=>[teamName(pid),...(teamAliases.get(pid)??[]),...(aliasesByClub[pid]??[])];
 const competitionWords=pid=>[competitionName(pid),...(leagueAliases.get(pid)??[])];
 // Resolve complete club phrases before free-text token matching so that
 // "U de Chile" cannot accidentally match UC playing a Copa Chile match.
 const clubPhrases=new Map();
 for(const pid of uniq(data.matches.flatMap(m=>[m.home,m.away]))){
   for(const alias of clubWords(pid)){
     const phrase=normalizeSearch(alias);
     if(!phrase||(!phrase.includes(' ')&&phrase!=='uc'))continue;
     const set=clubPhrases.get(phrase)??new Set();set.add(pid);clubPhrases.set(phrase,set);
   }
 }
 const phrases=[...clubPhrases.entries()].map(([name,ids])=>({words:tokenize(name),ids})).sort((a,b)=>b.words.length-a.words.length||b.words.join(' ').length-a.words.join(' ').length);
 function resolveClubs(query){
   const raw=tokenize(query),remaining=[],clubs=[];
   for(let i=0;i<raw.length;){
     const hit=phrases.find(p=>p.words.every((word,j)=>raw[i+j]===word));
     if(hit){clubs.push(hit.ids);i+=hit.words.length}else{remaining.push(raw[i++])}
   }
   return {tokens:remaining,clubs};
 }
 const players=ordered(data.players,p=>p.name).map(p=>{
   const normalized=uniq([p.name,...p.aliases].map(normalizeSearch).filter(Boolean));
   return {p,normalized,words:uniq(normalized.flatMap(tokenize))};
 });
 const matchRows=data.matches.map(m=>({m,date:dateKey(m),words:uniq(tokenize([...clubWords(m.home),...clubWords(m.away),...competitionWords(m.competition),
   phase(m.round??''),m.round,m.venue?.name,m.venue?.city,m.season,historicalSearchStatus(m),...dateFormats(m)].join(' ')))}));
 const teamIds=uniq([...data.matches.flatMap(m=>[m.home,m.away]),...data.players.flatMap(p=>p.affiliations.map(a=>a[1]))]).sort((a,b)=>sortNames(teamName(a),teamName(b))||a-b);
 const competitionIds=uniq([...data.matches.map(m=>m.competition),...data.players.flatMap(p=>p.affiliations.map(a=>a[2]))]).sort((a,b)=>sortNames(competitionName(a),competitionName(b))||a-b);
 function searchPlayers(filters={}){
   const q=normalizeSearch(filters.query),tokens=tokenize(q),constrained=filters.team!=null&&filters.team!=='all'||filters.competition!=null&&filters.competition!=='all';
   const results=[];
   for(const {p,normalized,words} of players){
     if(!allTokenMatch(tokens,words))continue;
     const affiliations=p.affiliations.filter(a=>affiliationScope(a,filters));
     // A catalog-only season is not evidence that a player belonged to a club
     // or competition; it may qualify only for a year-only unfiltered search.
     if(constrained&&!affiliations.length)continue;
     if(!constrained&&filters.year!=null&&filters.year!=='all'&&!affiliations.length&&!p.years.includes(Number(filters.year)))continue;
     const score=!q?0:normalized.includes(q)?0:normalized.some(n=>n.startsWith(q))?1:normalized.some(n=>n.includes(q))?2:3;
     results.push({p,affiliations,score});
   }
   return results.sort((a,b)=>a.score-b.score||sortNames(a.p.name,b.p.name)||a.p.id-b.p.id).map(({p,affiliations})=>({...p,affiliations}));
 }
 function searchMatches(filters={}){
   const dateFilter=extractDate(String(filters.query??'')),{query,score}=extractScore(dateFilter.query),{tokens,clubs}=resolveClubs(query),team=filters.team==='all'||filters.team==null?null:Number(filters.team),rival=filters.rival==='all'||filters.rival==null?null:Number(filters.rival);
   const pid=id(Number(filters.player))?Number(filters.player):null;
   return matchRows.filter(({m,words,date})=>{
     if(dateFilter.date!=null&&dateFilter.date!==date)return false;
     if(clubs.some(ids=>!ids.has(m.home)&&!ids.has(m.away)))return false;
     if(!scope(m.season,filters.year)||!scope(m.competition,filters.competition)||!allTokenMatch(tokens,words))return false;
     if(team!=null&&m.home!==team&&m.away!==team)return false;
     if(rival!=null&&(rival===team||m.home!==rival&&m.away!==rival))return false;
     if(pid!=null&&!m.lineups.some(([club,ids])=>(team==null||club===team)&&ids.includes(pid)))return false;
     if(team!=null&&filters.locality==='home'&&m.home!==team||team!=null&&filters.locality==='away'&&m.away!==team)return false;
     if(score&&(!scoredFixture(m)||score[0]!==m.goals.home||score[1]!==m.goals.away))return false;
     if(filters.detailOnly&&!m.detail)return false;
     if(filters.result==='pending'&&scoredFixture(m))return false;
     if(filters.result==='final'&&!scoredFixture(m))return false;
     if(team!=null&&['win','draw','loss'].includes(filters.result)){
       if(!scoredFixture(m))return false;
       const [a,b]=m.home===team?[m.goals.home,m.goals.away]:[m.goals.away,m.goals.home];
       if(filters.result!==(a>b?'win':a===b?'draw':'loss'))return false;
     }
     return true;
   }).map(({m})=>m).sort((a,b)=>String(b.date??'').localeCompare(String(a.date??''))||b.id-a.id);
 }
 return {searchPlayers,searchMatches,teamIds,competitionIds,getPlayer:pid=>data.players.find(p=>p.id===pid),years:data.years};
}
