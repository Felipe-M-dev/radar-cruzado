import {lineup,statuses,official,slots} from './engine.mjs';
let state=window.RADAR_SEED, mode='projected';
const $=id=>document.getElementById(id);
const el=(tag, cls='', str='')=>{let n=document.createElement(tag);n.className=cls;n.textContent=str;return n};
const clear=n=>n.replaceChildren();
const date=s=>{if(!s)return 'Sin ejecución';try{return new Intl.DateTimeFormat('es-CL',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Santiago'}).format(new Date(s))}catch{return s}};
const norm=s=>String(s||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
const badge=s=>el('span','status '+s,statuses[s]||'Por revisar');
function link(url,label='Ver fuente ↗'){const a=el('a','',label);try{let u=new URL(url);if(u.protocol!=='https:'&&u.protocol!=='http:')return el('span','','Sin fuente');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer'}catch{return el('span','','Sin fuente')}return a}
function short(name){const parts=name.split(' ');if(parts.length<=2)return name;return parts[0][0]+'. '+parts.slice(1).join(' ')}
function render(){
  const p=state.players;
  $('count-official').textContent=p.filter(x=>x.status==='oficial').length;
  $('count-agree').textContent=p.filter(x=>x.status==='acuerdo').length;
  $('count-rumor').textContent=p.filter(x=>['negociacion','rumor'].includes(x.status)).length;
  $('count-roster').textContent=p.filter(official).length;
  $('updated').textContent='Estados revisados · '+date(state.editorial_at);
  $('footer-date').textContent='Corte editorial: '+date(state.editorial_at);
  renderFormation();renderFocus();renderTable();renderNews();
}
function formationStatus(p){
  if(p.contradiction&&['negociacion','rumor'].includes(p.status))return 'Sondeo / neg. · versiones cruzadas';
  if(p.status==='vigente')return 'Vigente';
  if(p.status==='oficial')return 'Refuerzo oficial';
  if(p.status==='renovacion_pendiente')return 'Renovación pendiente';
  return statuses[p.status]||'Por revisar';
}
function renderFormation(){
  $('pitch').querySelectorAll('.marker').forEach(x=>x.remove());
  const l=lineup(state.players,mode);
  const needs=new Set((state.needs||[]).map(n=>n.role));
  for(const slot of l.starters){
    const p=slot.player,type=!p?'empty':p.status==='acuerdo'?'agreement':!official(p)?'negotiation':'confirmed';
    const m=el('div','marker '+type);m.style.left=slot.x+'%';m.style.top=slot.y+'%';
    const main=el('button','marker-main');main.type='button';main.title=p?p.name+' · '+formationStatus(p):slot.role+' sin alternativa';main.setAttribute('aria-label',main.title);
    main.append(el('span','shirt',slot.role),el('strong','',p?short(p.name):'Vacante'));
    if(p&&!official(p))main.append(el('small','starter-status',formationStatus(p)));
    if(p)main.addEventListener('click',()=>detail(p));else main.disabled=true;
    m.append(main);
    if(needs.has(slot.role))m.append(el('span','need-tag','Por reforzar'));
    for(const alt of l.alternatives[slot.role]){
      const b=el('button','alternative '+alt.status);b.type='button';
      const label=formationStatus(alt)+(alt.age_group?' · '+alt.age_group:'');
      b.title=alt.name+' · '+label;b.setAttribute('aria-label',b.title);
      b.append(el('span','alternative-name',short(alt.name)),el('small','alternative-status',label));
      b.onclick=()=>detail(alt);m.append(b);
    }
    $('pitch').append(m);
  }
  const label=mode==='confirmed'?'Solo plantel vigente y altas oficiales. La continuidad vigente no equivale a inscripción definitiva.':mode==='projected'?'El once incluye acuerdos reportados; las negociaciones y rumores son solo alternativas.':'El once puede incluir negociaciones, rumores y renovaciones pendientes.';
  $('formation-note').textContent=label+' Hasta dos alternativas por puesto según preferencia editorial. No es una alineación oficial.';
  renderChips('bench',l.bench,'bench-count');
  $('pending-section').hidden=mode==='confirmed';
  renderChips('pending',l.pending,'pending-count',true);
  renderChips('academy',l.cantera,'academy-count');
}
function renderChips(id,players,count,showStatus=false){
  const node=$(id);clear(node);$(count).textContent=players.length;
  players.forEach(p=>{
    const b=el('button','chip');b.type='button';
    b.append(el('b','',p.roles[0]),el('span','',p.name));
    if(p.age_group)b.append(el('small','',p.age_group));
    if(showStatus){const flag=badge(p.status);flag.textContent=formationStatus(p);b.append(flag)}
    b.onclick=()=>detail(p);node.append(b);
  });
  if(!players.length)node.append(el('span','muted','Sin jugadores'));
}
function renderFocus(){let n=$('focus');clear(n);state.players.filter(p=>!official(p)&&p.status!=='cantera').sort((a,b)=>({acuerdo:0,negociacion:1,rumor:2,renovacion_pendiente:3,salida_reportada:4}[a.status]??9)-({acuerdo:0,negociacion:1,rumor:2,renovacion_pendiente:3,salida_reportada:4}[b.status]??9)).forEach(p=>{const item=el('div','focus-item');item.tabIndex=0;item.setAttribute('role','button');item.setAttribute('aria-label','Detalles de '+p.name);let inner=el('div');inner.append(el('h4','',p.name),el('p','',p.roles.join(' / ')+(p.contradiction?' · versiones cruzadas':'')));item.append(el('div','avatar',p.name.split(' ').map(a=>a[0]).slice(0,2).join('')),inner,badge(p.status));item.onclick=()=>detail(p);item.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();detail(p)}};n.append(item)});n=$('needs');clear(n);(state.needs||[]).forEach(p=>{let row=el('div','need');row.append(el('b','',p.role),el('span','',p.note));n.append(row)})}
function renderTable(){let t=$('player-table');clear(t);const q=norm($('player-search').value),status=$('status-filter').value,role=$('role-filter').value;const p=state.players.filter(p=>norm(p.name).includes(q)&&(status==='all'||p.status===status)&&(role==='all'||p.roles.includes(role)));for(const row of p){const tr=el('tr'),nm=el('td'),b=el('button','player-link',row.name+(row.age_group?' · '+row.age_group:''));b.onclick=()=>detail(row);nm.append(b);const st=el('td');st.append(badge(row.status));const td=el('td');td.append(link(row.source_url));tr.append(nm,el('td','',row.roles.join(' / ')),st,td);t.append(tr)}if(!p.length){let r=el('tr');let c=el('td','empty-state','No hay jugadores con esos filtros.');c.colSpan=4;r.append(c);t.append(r)}}
const claims={
  rumor:'Sondeo / rumor',negociacion:'Posible negociación',acuerdo:'Posible acuerdo',acuerdo_negado:'Acuerdo negado en titular',
  renovacion_pendiente:'Posible renovación pendiente',salida_reportada:'Posible salida',
  descartado:'Posible descarte',oficial:'Posible anuncio de fichaje',
  renovacion_oficial:'Posible anuncio de renovación',salida_oficial:'Posible anuncio de salida',
  unclear:'Sin clasificación'
};
const priorities={
  official_review:'Revisar fuente oficial',possible_change:'Posible cambio',
  possible_conflict:'Posible contradicción',same_state:'Mismo estado',
  before_cutoff:'Anterior al último corte',unlinked:'Sin jugador vinculado',
  ambiguous:'Varios nombres · revisar',unclear:'Indicio no concluyente',
  new_name_review:'Nombre no registrado · verificar',out_of_scope:'Fuera del mercado UC',metadata_review:'Nombre en metadatos · verificar'
};
function reviewPriority(story){
  const a=story.assessment;
  if(!a)return '';
  if(a.priority==='out_of_scope')return a.priority;
  if(a.version>=2&&(story.player_ids.length!==1||a.possible_names?.length||a.metadata_fields?.length)){
    if(Date.parse(story.published_at)<=Date.parse(state.editorial_at))return 'before_cutoff';
    return a.priority;
  }
  if(story.player_ids.length===1){
    const p=state.players.find(x=>x.id===story.player_ids[0]);
    if(p&&Date.parse(story.published_at)<=Date.parse(p.updated_at))return 'before_cutoff';
    if(p&&a.claim===p.status)return 'same_state';
  }
  return a.priority;
}
const reviewQueue=s=>s.origin==='feed'&&['official_review','possible_change','possible_conflict','new_name_review','metadata_review'].includes(reviewPriority(s));
const unresolved=s=>s.origin==='feed'&&(!s.assessment||['unlinked','ambiguous','unclear'].includes(reviewPriority(s)));
function renderNews(){
  const n=$('news-list'), f=$('news-filter').value;
  clear(n);
  const list=state.news.filter(s=>f==='all'||s.origin===f||
    (f==='review'&&reviewQueue(s))||(f==='unresolved'&&unresolved(s))||
    (f==='names'&&s.origin==='feed'&&s.assessment?.possible_names?.length)||
    (f==='historical'&&s.origin==='feed'&&reviewPriority(s)==='before_cutoff')||
    (f==='outside'&&s.origin==='feed'&&reviewPriority(s)==='out_of_scope'))
    .sort((a,b)=>b.published_at.localeCompare(a.published_at));
  for(const s of list.slice(0,36)){
    const card=el('article','news-card'), meta=el('div','meta');
    meta.append(el('span','',s.source),el('span','',date(s.published_at)));
    card.append(meta,el('h3','',s.title),el('p','',s.summary||'Noticia detectada automáticamente; requiere revisión editorial.'));
    if(s.origin==='feed'&&s.assessment){
      const a=s.assessment,k=reviewPriority(s);
      const tags=el('div','news-tags');
      tags.append(el('span','status review-'+k,priorities[k]||'Por revisar'));
      if(a.claim!=='unclear'&&k!=='out_of_scope')tags.append(el('span','status claim',claims[a.claim]||'Por revisar'));
      if(a.source_type==='club_direct')tags.append(el('span','status source-direct','Cruzados · fuente directa'));
      if(a.metadata_fields?.length)tags.append(el('span','status source-direct','Metadatos: '+a.metadata_fields.map(x=>x==='excerpt'?'extracto':'slug').join(' + ')));
      if(a.scope==='staff')tags.append(el('span','status claim','Cuerpo técnico'));
      if(a.scope==='other_team')tags.append(el('span','status claim','Otro club / exjugador'));
      card.append(tags);
      if(a.possible_names?.length){
        card.append(el('p','news-baseline','Nombres mencionados, sin ficha confirmada: '+a.possible_names.join(' · ')));
      }
      const linked=state.players.filter(p=>s.player_ids.includes(p.id));
      if(linked.length){
        const group=el('div','news-players');
        for(const p of linked){
          const b=el('button','chip',p.name+' · '+p.roles.join(' / ')+(a.match_methods?.[p.id]==='short_alias'?' · alias':a.match_methods?.[p.id]==='official_excerpt'?' · extracto':a.match_methods?.[p.id]==='official_slug'?' · slug':''));
          b.type='button';b.onclick=()=>detail(p);group.append(b);
        }
        card.append(group);
        if(linked.length===1)card.append(el('p','news-baseline','Estado vigente en el radar: '+statuses[linked[0].status]));
        if(a.metadata_fields?.length)card.append(el('p','news-baseline','La mención en metadatos no confirma que el jugador sea el protagonista del titular.'));
      }
    }else if(s.signal){
      const flag=badge(s.signal);
      if(s.origin==='feed')flag.textContent='Indicio: '+(statuses[s.signal]||'por revisar');
      card.append(flag);
    }
    card.append(link(s.url,'Leer en la fuente ↗'));n.append(card);
  }
  if(!list.length)n.append(el('p','empty-state',f==='review'?'No hay posibles novedades detectadas para revisar.':'No hay noticias en esta categoría.'));
}
function detail(p){let n=$('detail-body');clear(n);let meta=el('div','detail-meta');meta.append(badge(p.status),el('span','status',p.roles.join(' / ')),el('span','status',p.nationality));if(p.age_group)meta.append(el('span','status',p.age_group));n.append(el('h2','',p.name),meta,el('p','',p.note),link(p.source_url,'Evidencia del estado ↗'));const h=el('div','history');h.append(el('h3','','Historial'));state.events.filter(e=>e.player_id===p.id).sort((a,b)=>b.occurred_at.localeCompare(a.occurred_at)).forEach(e=>{const q=el('div');q.append(badge(e.status),el('p','',date(e.occurred_at)+' · '+e.note),link(e.source_url));h.append(q)});n.append(h);if(!$('details').open)$('details').showModal()}
Object.entries(statuses).forEach(([value,label])=>{let e=el('option','',label);e.value=value;$('status-filter').append(e)});slots.forEach(s=>{let e=el('option','',s.role);e.value=s.role;$('role-filter').append(e)});
document.querySelectorAll('[data-mode]').forEach(b=>{b.onclick=()=>{mode=b.dataset.mode;document.querySelectorAll('[data-mode]').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',String(x===b))});renderFormation()}});
['player-search','status-filter','role-filter'].forEach(id=>$(id).addEventListener(id==='player-search'?'input':'change',renderTable));$('news-filter').onchange=renderNews;$('close-dialog').onclick=()=>$('details').close();$('details').addEventListener('click',e=>{if(e.target===$('details'))$('details').close()});
render();async function load(){try{const res=await fetch('./api/state',{cache:'no-store'});if(!res.ok)throw Error('API no disponible');const data=await res.json();if(!Array.isArray(data.players)||!data.players.length)throw Error('API sin datos');state=data;render();$('sync').className='sync';$('sync').replaceChildren(el('i'),document.createTextNode(' '+(state.ingestion?.last_checked_at?(state.ingestion.status==='error'?'Error de ingesta: ':state.ingestion.status==='partial'?'Ingesta parcial: ':'Ingesta: ')+date(state.ingestion.last_checked_at):'API conectada · sin ingesta')))}catch{ $('sync').className='sync offline';$('sync').replaceChildren(el('i'),document.createTextNode(' Vista de demostración'));}}
load();setInterval(load,300000);
