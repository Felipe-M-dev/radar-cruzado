"""Create a private, offline review queue. No API requests or website writes."""
import argparse
from collections import Counter
import json
from pathlib import Path
import re
import sys
from api_football_backfill import Cache, DEFAULT_ROOT, Invalid, atomic_write, require
from api_football_media import inventory, summarize, KINDS

def review_rows(rows):
    candidates = [r for r in rows if r['state'] == 'downloaded-review']
    counts = Counter(r['sha256'] for r in candidates)
    result = []
    for r in candidates:
        require(r['kind'] in KINDS and type(r['id']) is int and r['id'] > 0, 'ID no válido')
        require(re.fullmatch(r'[a-f0-9]{64}', r['sha256']) is not None, 'Hash no válido')
        require(r['filename'] in (f"{r['id']}.png", f"{r['id']}.jpg"), 'Nombre de imagen no válido')
        result.append({k:r[k] for k in ('kind','id','names','uc','sha256','width','height','filename')} |
                      {'duplicateCount':counts[r['sha256']], 'small': min(r['width'],r['height']) < 64})
    return sorted(result,key=lambda r:(r['duplicateCount']>1, not r['uc'], r['kind']!='teams', r['id']))

def key(r):
    return (r['kind'],r['id'])

def validate_decisions(document, rows):
    require(isinstance(document,dict) and document.get('schemaVersion')==1 and
            document.get('provider')=='API-Football', 'Formato de revisión no válido')
    entries=document.get('decisions')
    require(isinstance(entries,list),'Faltan decisiones')
    known={key(r):r for r in rows}
    seen=set()
    approved,rejected=0,0
    for entry in entries:
        require(isinstance(entry,dict) and entry.get('kind') in KINDS and
                type(entry.get('id')) is int,'Identidad no válida')
        k=key(entry)
        require(k in known and k not in seen,'Identidad ausente o repetida')
        seen.add(k)
        r=known[k]
        require(entry.get('sha256')==r['sha256'],'Imagen modificada desde la revisión')
        status=entry.get('decision')
        require(status in ('approve','reject'),'Decisión no válida')
        if status=='approve':
            require(r['duplicateCount']==1 and not r['small'],'Imagen repetida o demasiado pequeña; revisar aparte')
            require(entry.get('identityReviewed') is True and entry.get('qualityReviewed') is True and
                    entry.get('rightsReviewed') is True,'Falta confirmar identidad, calidad o derechos')
            rights=entry.get('rightsReference')
            require(isinstance(rights,str) and 8<=len(rights.strip())<=500,'Falta referencia de autorización')
            approved+=1
        else:
            rejected+=1
    return {'approved':approved,'rejected':rejected,'pending':len(rows)-len(seen)}

def gallery(rows):
    # Prevent source data from terminating the inert JSON element. All names
    # are later inserted with textContent, never through innerHTML.
    blob=json.dumps(rows,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c').replace('>','\\u003e').replace('&','\\u0026')
    return TEMPLATE.replace('__ROWS__',blob)

TEMPLATE=r'''<!doctype html>
<html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Revisión histórica · Datos Cruzados</title>
<style>
*{box-sizing:border-box}body{font:15px system-ui;color:#173754;background:#eef3f8;margin:0}header,main,footer{max-width:1240px;margin:auto;padding:18px}h1{margin:0 0 9px;font-size:26px}p{margin:8px 0;line-height:1.5}header{background:#eef3f8;position:sticky;top:0;z-index:1;border-bottom:1px solid #ccd7e3}nav{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:10px 0}button,input,select{font:inherit;padding:8px;border:1px solid #b7c4d3;border-radius:6px;background:white;color:#173754}button{cursor:pointer}button:disabled{opacity:.4;cursor:default}button.primary{color:white;background:#075493;border-color:#075493}#rights{width:min(100%,520px)}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:12px}article{border:1px solid #ccd7e3;border-radius:10px;background:white;padding:12px;display:flex;flex-direction:column;gap:7px;min-width:0}article.approve{border:2px solid #168456}article.reject{border:2px solid #af4545;opacity:.75}img{height:112px;width:100%;object-fit:contain;background:#f5f7fa;border-radius:6px}small{color:#516477;overflow-wrap:anywhere}strong{overflow-wrap:anywhere}.warn{color:#985018}article nav{margin:0;gap:4px;margin-top:auto}.note{font-size:13px}#status{font-weight:600}footer{display:flex;gap:12px;align-items:center;justify-content:center}
</style>
<header><h1>Revisión de medios históricos</h1><p id="status"></p><p class="note">Selección local; no publica ni descarga nada. Las imágenes repetidas para varios IDs o menores de 64 px quedan bloqueadas para aprobación normal.</p>
<nav><label>Vista <select id="scope"><option value="uc">Jugadores UC</option><option value="teams">Escudos</option><option value="players">Todos los jugadores</option><option value="duplicates">Hash repetido</option><option value="all">Todos</option></select></label><label>Estado <select id="state"><option value="pending">Pendientes</option><option value="">Todos</option><option value="approve">Aprobados</option><option value="reject">Descartados</option></select></label><input id="search" type="search" placeholder="Buscar nombre o ID" aria-label="Buscar nombre o ID"></nav>
<nav><label for="rights">Referencia de derechos de uso</label><input id="rights" placeholder="Licencia o referencia de autorización comprobada" maxlength="500"></nav>
<p class="note">Al aprobar, confirmas que revisaste la identidad, la calidad y la autorización de uso de esa imagen. Si no puedes confirmarla, deja pendiente. No introduzcas datos personales ni claves.</p>
<nav><button id="save" class="primary">Exportar decisiones JSON</button><label>Recuperar revisión <input id="restore" type="file" accept=".json,application/json"></label></nav><small id="message" role="status"></small>
</header><main id="cards"></main><footer><button id="prev">Anterior</button><span id="page"></span><button id="next">Siguiente</button></footer>
<script type="application/json" id="data">__ROWS__</script>
<script>
const rows=JSON.parse(document.getElementById('data').textContent), $=s=>document.getElementById(s), k=r=>r.kind+':'+r.id;
const byKey=new Map(rows.map(r=>[k(r),r])), decisions=new Map(), size=48;let page=0,dirty=false;
const blocked=r=>r.duplicateCount>1||r.small;
function make(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n}
function set(r,decision){if(decision==='approve'){const rights=$('rights').value.trim();if(blocked(r)||rights.length<8){$('message').textContent='Falta confirmar la referencia de derechos o el candidato está bloqueado.';return}
 decisions.set(k(r),{kind:r.kind,id:r.id,sha256:r.sha256,decision,identityReviewed:true,qualityReviewed:true,rightsReviewed:true,rightsReference:rights})}
 else if(decision==='reject')decisions.set(k(r),{kind:r.kind,id:r.id,sha256:r.sha256,decision});else decisions.delete(k(r));
 dirty=true;$('message').textContent='Cambios sin exportar. Guarda periódicamente el JSON.';render()}
function render(){const q=$('search').value.trim().toLowerCase(), s=$('scope').value, f=$('state').value;
 const filtered=rows.filter(r=>(s==='all'||s==='uc'&&r.kind==='players'&&r.uc||s==='teams'&&r.kind==='teams'||s==='players'&&r.kind==='players'||s==='duplicates'&&r.duplicateCount>1)&&(!f||(decisions.get(k(r))?.decision||'pending')===f)&&(!q||String(r.id).includes(q)||r.names.join(' ').toLowerCase().includes(q)));
 const total=Math.max(1,Math.ceil(filtered.length/size));page=Math.min(page,total-1);
 $('cards').replaceChildren();for(const r of filtered.slice(page*size,(page+1)*size)){
 const state=decisions.get(k(r))?.decision, a=make('article',undefined,state||'');
 const image=make('img');image.src=r.kind+'/'+r.filename;image.alt='Imagen candidata';image.loading='lazy';image.onerror=()=>{a.querySelector('button')?.setAttribute('disabled','');image.alt='No se pudo cargar'};
 a.append(image,make('strong',r.names.join(' / ')||String(r.id)),make('small',r.kind+' · '+r.id+' · '+r.width+'×'+r.height));
 if(blocked(r))a.append(make('small',r.duplicateCount>1?'Imagen idéntica en '+r.duplicateCount+' IDs':'Imagen demasiado pequeña','warn'));
 const n=make('nav');for(const [value,label] of [['approve','Aprobar'],['reject','Descartar'],['pending','Pendiente']]){const b=make('button',label);b.disabled=value==='approve'&&blocked(r);b.onclick=()=>set(r,value);n.append(b)}a.append(n);$('cards').append(a)}
 const approvals=[...decisions.values()].filter(x=>x.decision==='approve').length;
 $('status').textContent=rows.length+' candidatos · '+approvals+' aprobados · '+(decisions.size-approvals)+' descartados · '+(rows.length-decisions.size)+' pendientes · '+rows.filter(blocked).length+' bloqueados';
 $('page').textContent=(page+1)+' / '+total+' · '+filtered.length+' resultados';$('prev').disabled=page===0;$('next').disabled=page+1>=total;
}
for(const id of ['scope','state','search'])$(id).oninput=()=>{page=0;render()};$('prev').onclick=()=>{page--;render();window.scrollTo(0,0)};$('next').onclick=()=>{page++;render();window.scrollTo(0,0)};
$('save').onclick=()=>{const json=JSON.stringify({schemaVersion:1,provider:'API-Football',decisions:[...decisions.values()]},null,2)+'\n';const url=URL.createObjectURL(new Blob([json],{type:'application/json'}));const a=make('a');a.href=url;a.download='historical-media-review.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);dirty=false;$('message').textContent='JSON exportado. No se publica nada.'};
$('restore').onchange=async()=>{try{const file=$('restore').files[0];if(!file)return;const d=JSON.parse(await file.text());if(d.schemaVersion!==1||d.provider!=='API-Football'||!Array.isArray(d.decisions))throw Error('Formato incompatible');const next=new Map();
 for(const x of d.decisions){const r=byKey.get(k(x));if(!r||next.has(k(x))||r.sha256!==x.sha256||!['approve','reject'].includes(x.decision)||x.decision==='approve'&&(blocked(r)||x.identityReviewed!==true||x.qualityReviewed!==true||x.rightsReviewed!==true||typeof x.rightsReference!=='string'||x.rightsReference.trim().length<8||x.rightsReference.length>500))throw Error('Decisión no válida o imagen modificada');next.set(k(x),x)}if(dirty&&!confirm('¿Reemplazar las decisiones sin exportar?'))return;decisions.clear();for(const [key,value] of next)decisions.set(key,value);dirty=false;$('message').textContent='Revisión recuperada.';render()}catch(e){$('message').textContent=e.message}};
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});render();
</script></html>'''

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode',choices=('review','verify'))
    parser.add_argument('--root',type=Path,default=DEFAULT_ROOT)
    parser.add_argument('--decisions',type=Path)
    args=parser.parse_args()
    cache=Cache(args.root)
    data=json.loads((cache.root/'media-inventory.json').read_text(encoding='utf-8'))
    rows=review_rows(summarize(cache,inventory(data)))
    duplicate=sum(r['duplicateCount']>1 for r in rows)
    small=sum(r['small'] for r in rows)
    print('Candidatos:',len(rows),'| Hash repetido:',duplicate,'| Menores de 64 px:',small)
    print('UC revisables:',sum(r['kind']=='players' and r['uc'] and r['duplicateCount']==1 and not r['small'] for r in rows))
    if args.mode=='verify':
        require(args.decisions is not None,'Indica --decisions')
        document=json.loads(args.decisions.read_text(encoding='utf-8'))
        print(json.dumps(validate_decisions(document,rows),ensure_ascii=False))
    else:
        path=cache.root/'media'/'review-historical.html'
        require(cache.root in path.resolve().parents,'Ruta fuera de caché')
        atomic_write(path,gallery(rows).encode('utf-8'))
        print('Galería privada:',path)
    return 0

if __name__=='__main__':
    try: sys.exit(main())
    except (Invalid,OSError,ValueError,KeyError,TypeError) as e:
        print('REVISAR:',e,file=sys.stderr)
        sys.exit(1)
