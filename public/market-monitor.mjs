// Read-only grouping of detected headlines. A headline is never an approved player update.
const normalize=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const stamp=s=>Date.parse(s);
const accounts=[
 {handle:'CLMerlo',tier:'priority',aliases:['clmerlo','cesar luis merlo']},
 {handle:'M_EscobarAlvear',tier:'priority',aliases:['m escobaralvear','escobar alvear']},
 {handle:'BSampieri',tier:'complement',aliases:['bsampieri','sampieri']}
];
function parsedUrl(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u:null}catch{return null}}
function canonicalUrl(value){
 const u=parsedUrl(value);if(!u)return '';
 if(['x.com','www.x.com','twitter.com','www.twitter.com'].includes(u.hostname)&&/^\/[^/]+\/status\/\d+\/?$/.test(u.pathname))return 'x.com'+u.pathname.toLowerCase().replace(/\/$/,'');
 // Keep query parameters for aggregators and URLs where they identify the actual article.
 u.hash='';for(const k of [...u.searchParams.keys()])if(/^utm_|^(fbclid|gclid)$/i.test(k))u.searchParams.delete(k);
 return u.href;
}
export function sourceEvidence(story){
 const u=parsedUrl(story.url);
 if(u&&['cruzados.cl','www.cruzados.cl'].includes(u.hostname)&&story.assessment?.source_type==='club_direct')return {kind:'official',label:'Cruzados · fuente directa',rank:0};
 if(u&&['x.com','www.x.com','twitter.com','www.twitter.com'].includes(u.hostname)){
  const match=u.pathname.match(/^\/([^/]+)\/status\/\d+\/?$/i);
  const a=match&&accounts.find(a=>a.handle.toLowerCase()===match[1].toLowerCase());
  if(a)return {kind:'direct',label:'@'+a.handle+' · publicación directa',rank:a.tier==='priority'?1:3};
 }
 const title=' '+normalize(story.title)+' ';
 const mentions=accounts.filter(a=>a.aliases.some(x=>title.includes(' '+x+' ')));
 if(mentions.length)return {kind:'mention',label:mentions.map(a=>'@'+a.handle).join(' / ')+' · mencionado en titular',rank:mentions.some(a=>a.tier==='priority')?2:4};
 return {kind:'press',label:'Reporte de prensa / RSS',rank:5};
}
const actionable=new Set(['official_review','possible_change','possible_conflict','new_name_review','metadata_review']);
const priorityRank={official_review:0,possible_conflict:1,possible_change:2,new_name_review:3,metadata_review:4,ambiguous:5,unlinked:6,unclear:7,same_state:8};
const provisional=new Set(['rumor','negociacion','acuerdo','renovacion_pendiente','salida_reportada','descartado']);
const officialClaims=new Set(['oficial','renovacion_oficial','salida_oficial']);
function isSpecificOfficial(story){
 const u=parsedUrl(story.url);return u&&['cruzados.cl','www.cruzados.cl'].includes(u.hostname)&&/^\/news\/detail\/[a-z0-9-]+\/?$/i.test(u.pathname)&&story.assessment?.source_type==='club_direct';
}
function suggested(story,player){
 const a=story.assessment;if(!player||!a||!actionable.has(a.priority)||a.priority==='metadata_review'||a.priority==='possible_conflict'||a.metadata_fields?.length||a.possible_names?.length||a.scope!=='player_market')return null;
 const c=a.claim;if(c===player.status||/[¿?]/.test(story.title))return null;
 // A headline about retention or an offer is not evidence of an actual departure.
 if(c==='salida_reportada'&&/\b(permanencia|retener|continuidad|quiere renovar|busca renovar|ofrecid[oa]s?|interesa|interesado)\b/.test(normalize(story.title)))return null;
 if(officialClaims.has(c))return isSpecificOfficial(story)?c:null;
 if(!provisional.has(c)||player.status==='salida_oficial')return null;
 if(['vigente','oficial','renovacion_oficial'].includes(player.status)&&!['renovacion_pendiente','salida_reportada'].includes(c))return null;
 return c;
}
export function marketQueue(state){
 const cutoff=stamp(state.editorial_at);
 const reviewed=new Set((state.news_reviews||[]).map(r=>r.id));
 const players=new Map((state.players||[]).map(p=>[p.id,p]));
 const groups=new Map(),seen=new Set();
 for(const s of state.news||[]){
  if(s.origin!=='feed'||reviewed.has(s.id)||seen.has(s.id)||!Number.isFinite(cutoff)||!(stamp(s.published_at)>cutoff))continue;
  const a=s.assessment||{}, linked=s.player_ids||[], names=a.possible_names||[];
  if(['out_of_scope','before_cutoff'].includes(a.priority)||['staff','other_team'].includes(a.scope))continue;
  const player=linked.length===1&&!names.length?players.get(linked[0]):null;
  if(player&&!(stamp(s.published_at)>stamp(player.updated_at)))continue;
  seen.add(s.id);
  const name=names.length===1&&!linked.length?names[0]:null;
  const key=player?'p:'+player.id:name?'n:'+normalize(name):'s:'+s.id;
  const rank=player&&a.claim===player.status?'same_state':(a.priority||'unclear');
  const source=sourceEvidence(s);
  const item={story:s,priority:rank,source,suggestedStatus:suggested(s,player)};
  if(!groups.has(key))groups.set(key,{key,playerId:player?.id||null,name:player?.name||name||'Identidad por verificar',currentStatus:player?.status||null,items:[]});
  groups.get(key).items.push(item);
 }
 function compare(a,b){return (priorityRank[a.priority]??9)-(priorityRank[b.priority]??9)||a.source.rank-b.source.rank||String(b.story.published_at).localeCompare(a.story.published_at)||a.story.id.localeCompare(b.story.id)}
 return [...groups.values()].map(g=>{
  const ordered=g.items.sort(compare),urls=new Set(),titles=new Set(), publishers=new Set(),entries=[];
  for(const item of ordered){
   const url=canonicalUrl(item.story.url),title=normalize(item.story.title);
   const duplicate=(url&&urls.has(url))||(title&&titles.has(title));
   if(url)urls.add(url);if(title)titles.add(title);
   if(!duplicate){entries.push(item);publishers.add(normalize(item.story.source))}
  }
  const claims=[...new Set(entries.map(i=>i.story.assessment?.claim).filter(c=>c&&c!=='unclear'))];
  const conflicting=entries.some(i=>i.priority==='possible_conflict')||(claims.includes('acuerdo')&&claims.includes('acuerdo_negado'))||((claims.includes('acuerdo')||claims.includes('oficial'))&&claims.includes('descartado'));
  const candidates=[...new Set(entries.map(i=>i.suggestedStatus).filter(Boolean))];
  return {...g,items:entries,headlineCount:ordered.length,duplicates:ordered.length-entries.length,publisherCount:[...publishers].filter(Boolean).length,conflicting,claims,suggestedStatus:!conflicting&&claims.length===1&&candidates.length===1?candidates[0]:null};
 }).sort((a,b)=>compare(a.items[0],b.items[0]));
}
