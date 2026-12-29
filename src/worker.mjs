const STATUS=new Set(['vigente','oficial','renovacion_oficial','acuerdo','negociacion','rumor','renovacion_pendiente','cantera','salida_reportada','salida_oficial','descartado']);
const ROLES=new Set(['EI','DC','ED','MI','MD','MCD','LI','CI','CD','LD','POR']);
const json=(data,status=200,cache='no-store')=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':cache,'X-Content-Type-Options':'nosniff'}});
const string=(s,max=300)=>typeof s==='string'&&s.length>0&&s.length<=max;
const id=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(s);
const iso=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(s)&&Number.isFinite(Date.parse(s));
const url=s=>{try{return string(s,1500)&&new URL(s).protocol==='https:'}catch{return false}};
const rec=x=>x&&typeof x==='object'&&!Array.isArray(x);
const arr=(a,n)=>Array.isArray(a)&&a.length<=n;
const player=p=>rec(p)&&id(p.id)&&string(p.name,100)&&arr(p.roles,5)&&p.roles.length>0&&p.roles.every(x=>ROLES.has(x))&&rec(p.ranks)&&p.roles.every(r=>Number.isInteger(p.ranks[r])&&p.ranks[r]>=1&&p.ranks[r]<=100)&&STATUS.has(p.status)&&url(p.source_url)&&string(p.note,700)&&iso(p.updated_at)&&string(p.nationality,3)&&typeof p.age_group==='string'&&arr(p.aliases,12)&&p.aliases.every(x=>string(x,100))&&typeof p.contradiction==='boolean';
const event=e=>rec(e)&&id(e.id)&&id(e.player_id)&&STATUS.has(e.status)&&string(e.note,700)&&url(e.source_url)&&iso(e.occurred_at);
const CLAIM=new Set(['rumor','negociacion','acuerdo','acuerdo_negado','renovacion_pendiente','salida_reportada','descartado','oficial','renovacion_oficial','salida_oficial','unclear']);
const PRIORITY=new Set(['official_review','possible_change','possible_conflict','same_state','before_cutoff','unlinked','ambiguous','unclear']);
const PRIORITY_V2=new Set([...PRIORITY,'new_name_review','out_of_scope']);
const PRIORITY_V3=new Set([...PRIORITY_V2,'metadata_review']);
const SCOPE=new Set(['player_market','unresolved','staff','other_team']);
const assessmentV2=(a,n,priorities=PRIORITY_V2,methods=['full','short_alias'])=>priorities.has(a.priority)&&SCOPE.has(a.scope)&&
  (a.editorial_at===null||iso(a.editorial_at))&&arr(a.possible_names,8)&&a.possible_names.every(name=>string(name,100))&&
  new Set(a.possible_names).size===a.possible_names.length&&rec(a.match_methods)&&
  Object.keys(a.match_methods).length===n.player_ids.length&&
  n.player_ids.every(pid=>Object.hasOwn(a.match_methods,pid)&&methods.includes(a.match_methods[pid]))&&
  (a.priority!=='new_name_review'||(a.possible_names.length>0&&n.player_ids.length===0))&&
  (a.priority!=='out_of_scope'||['staff','other_team'].includes(a.scope));
const metadataFields=a=>arr(a,2)&&new Set(a).size===a.length&&a.every(x=>['excerpt','slug'].includes(x));
const assessmentV3=(a,n)=>assessmentV2(a,n,PRIORITY_V3,['full','short_alias','official_excerpt','official_slug'])&&
  metadataFields(a.metadata_available)&&metadataFields(a.metadata_fields)&&
  a.metadata_fields.every(x=>a.metadata_available.includes(x))&&
  (a.source_type==='club_direct'||(a.metadata_available.length===0&&a.metadata_fields.length===0))&&
  (a.priority!=='metadata_review'||a.metadata_fields.length>0)&&
  Object.values(a.match_methods).every(m=>!m.startsWith('official_')||a.metadata_fields.includes(m.slice(9)));
const assessment=(a,n)=>rec(a)&&CLAIM.has(a.claim)&&
  ((a.version===1&&PRIORITY.has(a.priority))||(a.version===2&&assessmentV2(a,n))||(a.version===3&&assessmentV3(a,n)))&&
  ['club_direct','press'].includes(a.source_type)&&
  (a.source_type!=='club_direct'||(url(n.url)&&['cruzados.cl','www.cruzados.cl'].includes(new URL(n.url).hostname)))&&
  (n.player_ids.length===1?STATUS.has(a.baseline_status)&&iso(a.baseline_at):a.baseline_status===null&&a.baseline_at===null);
const story=n=>rec(n)&&id(n.id)&&string(n.title,350)&&string(n.source,150)&&url(n.url)&&iso(n.published_at)&&typeof n.summary==='string'&&n.summary.length<=700&&arr(n.player_ids,20)&&n.player_ids.every(id)&&(!n.signal||STATUS.has(n.signal))&&['editorial','feed'].includes(n.origin)&&(n.assessment===undefined||(n.origin==='feed'&&assessment(n.assessment,n)));
const reviewDecision=new Set(['sin_cambio','duplicada','fuera_alcance','propuesta_pendiente']);
const directReviewUrl=value=>{try{const u=new URL(value);return string(value,1000)&&u.protocol==='https:'&&!!u.hostname&&!u.username&&!u.password&&!['news.google.com','google.com','www.google.com'].includes(u.hostname)&&u.pathname.replace(/\//g,'')!==''&&(!['x.com','www.x.com','twitter.com','www.twitter.com'].includes(u.hostname)||/^\/[^/]+\/status\/\d+\/?$/.test(u.pathname))}catch{return false}};
const validReview=r=>rec(r)&&Object.keys(r).length===8&&/^feed-[a-f0-9]{32}$/.test(r.id)&&string(r.title,350)&&string(r.source,150)&&iso(r.published_at)&&iso(r.reviewed_at)&&Date.parse(r.reviewed_at)>=Date.parse(r.published_at)&&reviewDecision.has(r.decision)&&directReviewUrl(r.url)&&string(r.note,500);
const validReviews=a=>arr(a,150)&&a.every(validReview)&&new Set(a.map(r=>r.id)).size===a.length;
const nonnegative=(x,max=1000)=>Number.isInteger(x)&&x>=0&&x<=max;
const ingestionValid=x=>rec(x)&&iso(x.last_checked_at)&&['ok','partial','error'].includes(x.status)&&nonnegative(x.count)&&
  (x.reclassified===undefined||nonnegative(x.reclassified))&&
  (x.assessment_version===undefined||[1,2,3].includes(x.assessment_version))&&
  (x.enriched===undefined||nonnegative(x.enriched,x.count))&&
  (x.backlog_status===undefined||['ok','error'].includes(x.backlog_status));
function ingestionMeta(x){
  const result={last_checked_at:x.last_checked_at,status:x.status,count:x.count};
  for(const k of ['reclassified','assessment_version','enriched','backlog_status'])if(x[k]!==undefined)result[k]=x[k];
  return result;
}
async function equalToken(a,b){if(!a||!b||a.length>1000)return false;const enc=new TextEncoder();const [x,y]=await Promise.all([crypto.subtle.digest('SHA-256',enc.encode(a)),crypto.subtle.digest('SHA-256',enc.encode(b))]);const xx=new Uint8Array(x),yy=new Uint8Array(y);let diff=0;for(let i=0;i<xx.length;i++)diff|=xx[i]^yy[i];return diff===0}
async function authenticated(request,secret){const h=request.headers.get('authorization')||'';return h.startsWith('Bearer ')&&await equalToken(h.slice(7),secret)}
const P='INSERT INTO players (id,status,updated_at,payload) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,updated_at=excluded.updated_at,payload=excluded.payload WHERE excluded.updated_at>=players.updated_at';
const E='INSERT OR IGNORE INTO player_events (id,player_id,occurred_at,payload) VALUES (?,?,?,?)';
const N='INSERT INTO news (id,published_at,origin,payload) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET published_at=excluded.published_at,origin=excluded.origin,payload=excluded.payload WHERE news.origin<>\'editorial\' OR excluded.origin=\'editorial\'';
const M='INSERT INTO metadata(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value';
function bind(db,q,...args){return db.prepare(q).bind(...args)}
function nStatement(db,n){return bind(db,N,n.id,n.published_at,n.origin,JSON.stringify(n))}
async function body(req){let len=Number(req.headers.get('content-length'));if(len>300000)throw new Error('too_large');const t=await req.text();if(t.length>300000)throw new Error('too_large');return JSON.parse(t)}
async function getState(db){const res=await db.batch([db.prepare('SELECT payload FROM players ORDER BY id'),db.prepare('SELECT payload FROM player_events ORDER BY occurred_at DESC LIMIT 1000'),db.prepare('SELECT payload FROM news ORDER BY published_at DESC LIMIT 150'),db.prepare('SELECT key,value FROM metadata')]);let meta=Object.fromEntries(res[3].results.map(x=>[x.key,JSON.parse(x.value)]));const parse=r=>r.results.map(x=>JSON.parse(x.payload));return {...meta,players:parse(res[0]),events:parse(res[1]),news:parse(res[2])}}
export default {async fetch(req,env){
  const path=new URL(req.url).pathname;
  try{
    if(path==='/api/health'&&req.method==='GET'){await env.DB.prepare('SELECT 1').first();return json({status:'ok',database:'reachable'})}
    if(path==='/api/state'&&req.method==='GET')return json(await getState(env.DB),200,'public, max-age=60');
    if(path==='/api/ingest'&&req.method==='POST'){
      if(!await authenticated(req,env.INGEST_TOKEN))return json({error:'unauthorized'},401);
      let b;try{b=await body(req)}catch{return json({error:'invalid body'},400)}
      if(!rec(b)||!arr(b.news,25)||!b.news.every(n=>story(n)&&n.origin==='feed')||(b.ingestion!==undefined&&!ingestionValid(b.ingestion)))return json({error:'invalid feed schema'},400);
      let stmts=b.news.map(n=>nStatement(env.DB,n));
      if(b.ingestion)stmts.push(bind(env.DB,M,'ingestion',JSON.stringify(ingestionMeta(b.ingestion))));
      if(stmts.length)await env.DB.batch(stmts);
      return json({accepted:b.news.length});
    }
    if(path==='/api/editorial'&&req.method==='POST'){
      if(!await authenticated(req,env.EDITOR_TOKEN))return json({error:'unauthorized'},401);
      let b;try{b=await body(req)}catch{return json({error:'invalid body'},400)}
      if(!rec(b)||(b.news_reviews!==undefined&&!validReviews(b.news_reviews))||!iso(b.editorial_at)||!arr(b.players,150)||!b.players.every(player)||!arr(b.events,500)||!b.events.every(event)||!arr(b.news,150)||!b.news.every(n=>story(n)&&n.origin==='editorial')||!arr(b.needs,11)||!b.needs.every(n=>rec(n)&&ROLES.has(n.role)&&string(n.note,150)))return json({error:'invalid editorial schema'},400);
      const current=await env.DB.prepare("SELECT value FROM metadata WHERE key='editorial_at'").first();
      if(current&&JSON.parse(current.value)>b.editorial_at)return json({error:'stale editorial snapshot'},409);
      const stmts=[...b.players.map(p=>bind(env.DB,P,p.id,p.status,p.updated_at,JSON.stringify(p))),...b.events.map(e=>bind(env.DB,E,e.id,e.player_id,e.occurred_at,JSON.stringify(e))),...b.news.map(n=>nStatement(env.DB,n)),bind(env.DB,M,'editorial_at',JSON.stringify(b.editorial_at)),bind(env.DB,M,'needs',JSON.stringify(b.needs))];
      if(b.news_reviews!==undefined)stmts.push(bind(env.DB,M,'news_reviews',JSON.stringify(b.news_reviews)));
      await env.DB.batch(stmts);return json({players:b.players.length,history:b.events.length,news:b.news.length});
    }
    if(path.startsWith('/api/'))return json({error:'not found'},404);
    return env.ASSETS.fetch(req);
  }catch(err){console.error('request failed',path,String(err?.message||err));return json({error:'temporarily unavailable'},503)}
}};
