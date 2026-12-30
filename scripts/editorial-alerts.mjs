// Read-only planning and opt-in GitHub issue delivery. Never edits production or PRs.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {marketQueue} from '../public/market-monitor.mjs';

export const ISSUE_TITLE='Datos Cruzados · Alertas editoriales';
export const ISSUE_MARKER='<!-- dc-editorial-alerts:v1 -->';
const prefix='dc-alert:v1:';
const key=(...parts)=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const stamp=s=>Date.parse(s);
const actionable=new Set(['official_review','possible_change','possible_conflict','new_name_review','metadata_review']);
const display={vigente:'Vigente',oficial:'Refuerzo oficial',renovacion_oficial:'Renovación oficial',acuerdo:'Acuerdo',negociacion:'Negociación',rumor:'Rumor / sondeo',renovacion_pendiente:'Renovación pendiente',salida_reportada:'Salida reportada',salida_oficial:'Salida oficial',descartado:'Descartado',acuerdo_negado:'Acuerdo negado'};
const label=s=>display[s]||'Por verificar';
// Escape all untrusted display fields; avoid pings, images and Markdown links.
const safe=s=>String(s??'').slice(0,180).replace(/[\u0000-\u001f\u007f]/g,' ').replace(/[<>&@#\[\]()*_`!|\\]/g,c=>'&#'+c.charCodeAt(0)+';');
const bot=c=>c?.user?.login==='github-actions[bot]'&&c.user.type==='Bot';

export function deliveredKeys(comments){
 const result=new Set();
 for(const c of comments.filter(bot)){
  for(const match of String(c.body||'').matchAll(/^<!-- dc-alert:v1:([a-f0-9]{64}) -->$/gm))result.add(match[1]);
 }
 return result;
}

export function planAlerts(state,prs,seen=new Set(),now=Date.now()){
 const alerts=[];
 const add=(id,text)=>{if(!seen.has(id)&&!alerts.some(a=>a.id===id))alerts.push({id,text})};
 for(const pr of prs){
  if(pr.state!=='open'||pr.base?.ref!=='main'||!String(pr.head?.ref||'').startsWith('editorial/')||!Number.isSafeInteger(pr.number)||pr.number<=0)continue;
  add(key('pr',pr.number),'**Propuesta editorial pendiente:** PR #'+pr.number+'. Revisar fuentes, cambios y pruebas antes de fusionar.');
 }
 // A stale or degraded ingestion never generates new news alerts. Open PR notices remain independent.
 const checked=stamp(state?.ingestion?.last_checked_at);
 if(state?.ingestion?.status!=='ok'||!Number.isFinite(checked)||checked>now+5*60000||now-checked>60*60000||!Array.isArray(state?.players)||!Array.isArray(state?.news)||!Number.isFinite(stamp(state?.editorial_at)))return alerts;
 const players=new Map(state.players.map(p=>[p.id,p]));
 for(const g of marketQueue(state)){
  if(!g.playerId&&!g.key.startsWith('n:'))continue;
  const current=players.get(g.playerId);
  const recent=g.items.filter(i=>actionable.has(i.priority)&&stamp(i.story.published_at)<=now+5*60000&&now-stamp(i.story.published_at)<=48*3600000);
  if(!recent.length)continue;
  // Do not alert on every ordinary mention of a new name or ambiguous metadata.
  const supported=recent.filter(i=>i.source.rank<=4||i.priority==='possible_conflict'||(g.playerId&&i.suggestedStatus));
  if(!supported.length)continue;
  const first=supported[0];
  let kind,target;
  if(g.conflicting){kind='conflict';target='Versiones cruzadas; revisar antes de actualizar';}
  else if(g.suggestedStatus&&supported.some(i=>i.suggestedStatus===g.suggestedStatus)){kind='status:'+g.suggestedStatus;target='Posible cambio: '+label(g.suggestedStatus);}
  else if(!g.playerId&&first.priority==='new_name_review'){kind='new-name';target='Nombre nuevo por verificar';}
  else if(first.priority==='official_review'||first.priority==='metadata_review'){kind='source-review';target='Fuente institucional o prioritaria por revisar';}
  else continue;
  // Same player/claim at the same player revision is one alert, regardless of
  // article ID, source count, reruns or unrelated editorial cutoff updates.
  add(key('news',g.key,current?.updated_at||'new',kind),[
   '**'+safe(g.name)+'** — '+safe(target),
   'Estado actual: '+safe(current?label(current.status):'Sin ficha vinculada'),
   'Fuente: '+safe(first.source.label)+' · '+safe(first.story.source),
   'Detección: '+safe(first.story.id)+' · '+safe(first.story.published_at)
  ].join('\n'));
 }
 return alerts;
}

export function renderComment(alerts){
 return ['### Novedades editoriales','Avisos para revisión humana; no confirman fichajes ni modifican el plantel.',...alerts.flatMap(a=>['',a.text,'<!-- '+prefix+a.id+' -->'])].join('\n');
}

export function deliver({issue,comments,prs,state,post,now=Date.now()}){
 if(issue?.state!=='open'||issue.title!==ISSUE_TITLE||!String(issue.body||'').includes(ISSUE_MARKER))throw new Error('La incidencia configurada no es la bandeja editorial abierta y autorizada.');
 const pending=planAlerts(state,prs,deliveredKeys(comments),now);
 // Bound payload size and leave remaining alerts for the next pass.
 const batch=pending.slice(0,25);
 if(batch.length)post(renderComment(batch));
 return {sent:batch.length,pending:pending.length-batch.length,openProposals:prs.filter(p=>p.state==='open'&&p.base?.ref==='main'&&String(p.head?.ref||'').startsWith('editorial/')).length};
}

function main(){
 const repo=process.env.GITHUB_REPOSITORY,number=process.env.EDITORIAL_ALERT_ISSUE;
 if(!number){console.log('Alertas desactivadas: falta configurar EDITORIAL_ALERT_ISSUE.');return;}
 if(!/^[1-9]\d*$/.test(number)||!/^[-\w.]+\/[-\w.]+$/.test(repo||''))throw new Error('Invalid alert configuration');
 const base='repos/'+repo;
 const api=(...args)=>JSON.parse(execFileSync('gh',['api',...args],{encoding:'utf8',maxBuffer:32*1024*1024}));
 const issue=api(base+'/issues/'+number);
 if(issue.pull_request)throw new Error('Expected an issue, not a pull request');
 const comments=api('--paginate','--slurp',base+'/issues/'+number+'/comments?per_page=100').flat();
 const prs=api('--paginate','--slurp',base+'/pulls?state=open&base=main&per_page=100').flat();
 let state=null;
 if(process.argv[2]){try{state=JSON.parse(readFileSync(process.argv[2],'utf8'))}catch{console.log('Estado no disponible: solo se revisan propuestas abiertas.');}}
 const result=deliver({issue,comments,prs,state,post:body=>api('--method','POST',base+'/issues/'+number+'/comments','-f','body='+body)});
 console.log('Alertas nuevas: '+result.sent+' · Propuestas abiertas: '+result.openProposals+' · Pendientes por límite: '+result.pending);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main();
