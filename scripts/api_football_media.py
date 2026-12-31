"""Download reference image candidates to a private cache, never the website."""
import argparse
from collections import Counter
import hashlib
import html
from http.client import HTTPException
import json
from pathlib import Path
import struct
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, build_opener
import zlib
from api_football_backfill import Cache, Invalid, Paused, NoRedirect, atomic_write, require, DEFAULT_ROOT

KINDS = ('teams', 'leagues', 'players')
BASE = 'https://media.api-sports.io/football/'
MAX = 4 * 1024 * 1024
SUFFIXES = ('.png', '.jpg')
MAX_INVALID_STREAK = 3


def inventory(data):
    require(data.get('schemaVersion') == 1 and data.get('provider') == 'API-Football', 'Inventario incompatible')
    out = []
    for kind in KINDS:
        rows = data.get('inventory', {}).get(kind)
        require(isinstance(rows, list), 'Inventario incompleto')
        ids = set()
        for row in rows:
            i = row.get('id')
            require(type(i) is int and 0 < i < 10**10 and i not in ids, 'ID inválido o duplicado')
            ids.add(i)
            require(row.get('state') in ('local-reference', 'pending-review'), 'Estado de inventario inválido')
            require(isinstance(row.get('names', []), list) and all(isinstance(n, str) for n in row.get('names', [])), 'Nombre inválido')
            out.append({'kind': kind, 'id': i, 'names': row.get('names', []),
                        'uc': row.get('uc') is True, 'local': row['state'] == 'local-reference'})
    return sorted(out, key=lambda r: (KINDS.index(r['kind']), not r['uc'], r['id']))


def png_info(raw):
    """Validate PNG container and bounded dimensions; not visual identity."""
    require(45 <= len(raw) <= MAX and raw[:8] == b'\x89PNG\r\n\x1a\n', 'PNG inválido')
    off, size, image = 8, None, False
    while off + 12 <= len(raw):
        n, typ = struct.unpack_from('>I4s', raw, off)
        end = off + 12 + n
        require(end <= len(raw), 'PNG truncado')
        chunk = raw[off+8:end-4]
        require(zlib.crc32(typ+chunk) == struct.unpack_from('>I', raw, end-4)[0], 'CRC inválido')
        if off == 8:
            require(typ == b'IHDR' and n == 13, 'IHDR inválido')
            size = struct.unpack_from('>II', chunk)
            require(all(0 < x <= 4096 for x in size) and size[0]*size[1]<=8000000, 'Dimensiones inválidas')
        if typ == b'IDAT' and n:
            image = True
        if typ == b'IEND':
            require(n == 0 and end == len(raw) and image, 'PNG incompleto')
            return size
        off = end
    raise Invalid('Falta IEND')


def jpeg_info(raw):
    """Check JPEG marker boundaries, scan structure, EOI and dimensions."""
    require(4 <= len(raw) <= MAX and raw.startswith(b'\xff\xd8'), 'JPEG inválido')
    off, size, scans, in_scan = 2, None, 0, False
    sof = {0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf}
    while off < len(raw):
        if in_scan:
            marker_pos = raw.find(b'\xff', off)
            require(marker_pos >= 0, 'JPEG sin EOI')
            off = marker_pos
        require(raw[off] == 0xff, 'Marcador JPEG inválido')
        while off < len(raw) and raw[off] == 0xff:
            off += 1
        require(off < len(raw), 'JPEG truncado')
        mark = raw[off]
        off += 1
        if in_scan and (mark == 0 or 0xd0 <= mark <= 0xd7):
            continue
        in_scan = False
        if mark == 0xd9:
            require(size is not None and scans > 0 and off == len(raw), 'JPEG incompleto o con datos adicionales')
            return size
        require(mark not in (0, 0xd8) and not 0xd0 <= mark <= 0xd7, 'Marcador JPEG inesperado')
        if mark == 1:
            continue
        require(off + 2 <= len(raw), 'JPEG truncado')
        n = struct.unpack_from('>H', raw, off)[0]
        end = off + n
        require(n >= 2 and end <= len(raw), 'Segmento JPEG inválido')
        if mark in sof:
            require(n >= 8 and size is None, 'SOF JPEG inválido')
            h, w, components = struct.unpack_from('>HHB', raw, off+3)
            require(n == 8+3*components and components > 0, 'Componentes JPEG inválidos')
            require(0 < w <= 4096 and 0 < h <= 4096 and w*h <= 8000000, 'Dimensiones inválidas')
            size = (w,h)
        if mark == 0xda:
            require(size is not None and n >= 8, 'JPEG sin cabecera de imagen')
            components = raw[off+2]
            require(components > 0 and n == 6+2*components, 'Escaneo JPEG inválido')
            scans += 1
            in_scan = True
        off = end
    raise Invalid('JPEG sin EOI')


def image_info(raw):
    if raw.startswith(b'\x89PNG\r\n\x1a\n'):
        return '.png', *png_info(raw)
    if raw.startswith(b'\xff\xd8'):
        return '.jpg', *jpeg_info(raw)
    raise Invalid('Formato no admitido o imagen inválida')


def path_for(cache, row, suffix='.png'):
    p = cache.root / 'media' / row['kind'] / (str(row['id'])+suffix)
    require(cache.root in p.resolve().parents, 'Ruta fuera de caché')
    return p


def inspect(cache, row):
    if row['local']:
        return {'state': 'local-reference'}
    paths = [path_for(cache,row,suffix) for suffix in SUFFIXES]
    found = [p for p in paths if p.exists()]
    require(len(found) <= 1, 'Dos formatos para el mismo ID; revisar caché')
    if found:
        p = found[0]
        require(p.stat().st_size <= MAX, 'Imagen demasiado grande; revisar caché')
        raw = p.read_bytes()
        suffix,w,h = image_info(raw)
        require(p.suffix == suffix, 'Extensión de caché no coincide con el formato; revisar')
        return {'state': 'downloaded-review', 'sha256': hashlib.sha256(raw).hexdigest(),
                'width': w, 'height': h, 'bytes': len(raw), 'format': suffix[1:],
                'filename': p.name}
    invalid = path_for(cache,row,'.invalid.json')
    if invalid.exists():
        reason = json.loads(invalid.read_text(encoding='utf-8'))
        return {'state':'invalid-review','reason':reason['reason']}
    return {'state': 'not-found' if path_for(cache,row,'.missing').exists() else 'pending'}


def request_image(row):
    url = BASE+row['kind']+'/'+str(row['id'])+'.png'
    try:
        req = Request(url, headers={'Accept':'image/png,image/jpeg,image/*','User-Agent':'DatosCruzadosMediaArchive/1.1'})
        with build_opener(NoRedirect()).open(req, timeout=30) as res:
            if not res.headers.get_content_type().startswith('image/') and res.headers.get_content_type() != 'application/octet-stream':
                raise Paused('Respuesta HTTP no corresponde a una imagen; revisar proveedor')
            return res.read(MAX+1)
    except HTTPError as e:
        if e.code in (404,410):
            return None
        raise Paused(f'HTTP {e.code}; sin reintentos automáticos') from None
    except (URLError, OSError, HTTPException) as e:
        raise Paused('Error de red; sin reintentos automáticos') from e


def fetch(cache, rows, limit, interval, retry=False, get=request_image, sleep=time.sleep, retry_invalid=False):
    attempted, invalid_streak = 0, 0
    with cache.locked():
        for row in rows:
            state = inspect(cache,row)['state']
            if state != 'pending' and not (retry and state == 'not-found') and not (retry_invalid and state == 'invalid-review'):
                continue
            if attempted >= limit:
                break
            if attempted:
                sleep(interval)
            attempted += 1
            label = f'[{attempted}/{limit}] {row["kind"]}/{row["id"]}'
            try:
                raw = get(row)
            except Paused as e:
                raise Paused(f'{label}: {e}') from e
            marker = path_for(cache,row,'.missing')
            invalid = path_for(cache,row,'.invalid.json')
            if raw is None:
                atomic_write(marker,b'HTTP 404/410\n')
                invalid.unlink(missing_ok=True)
                invalid_streak = 0
                print(f'{label}: sin imagen')
                continue
            try:
                suffix,_,_ = image_info(raw)
            except Invalid as e:
                atomic_write(invalid,json.dumps({'reason':str(e),'bytes':len(raw)},ensure_ascii=False).encode())
                marker.unlink(missing_ok=True)
                invalid_streak += 1
                print(f'{label}: imagen inválida para revisión ({e})')
                if invalid_streak >= MAX_INVALID_STREAK:
                    raise Paused(f'{invalid_streak} respuestas inválidas consecutivas; revisar proveedor')
                continue
            p = path_for(cache,row,suffix)
            require(not any(path_for(cache,row,ext).exists() for ext in SUFFIXES),'No se sobrescriben imágenes')
            atomic_write(p,raw)
            marker.unlink(missing_ok=True)
            invalid.unlink(missing_ok=True)
            invalid_streak = 0
            print(f'{label}: candidato guardado ({suffix[1:].upper()})')
    return attempted

def summarize(cache, rows):
    output = []
    for row in rows:
        output.append({**row, **inspect(cache,row)})
    return output


def gallery(rows):
    esc = html.escape
    hashes = Counter(r['sha256'] for r in rows if 'sha256' in r)
    cards = []
    for r in rows:
        if r['state'] != 'downloaded-review':
            continue
        kind,i = r['kind'],r['id']
        caption = ' / '.join(r['names']) or str(i)
        dup = ' · hash repetido' if hashes[r['sha256']]>1 else ''
        cards.append(f'<article data-kind="{kind}" data-uc="{str(r["uc"]).lower()}"><img loading="lazy" src="{kind}/{r["filename"]}" alt=""><strong>{esc(caption)}</strong><small>{kind} · {i} · {r["width"]}×{r["height"]}{dup}</small></article>')
    return ('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Referencias de medios · Datos Cruzados</title>'
            '<style>body{font:15px system-ui;background:#edf2f8;color:#183554;max-width:1200px;margin:auto;padding:20px}header{position:sticky;top:0;background:#edf2f8;padding:8px}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}article{background:white;padding:12px;border:1px solid #ccd9e9;border-radius:8px;display:grid;gap:6px;overflow-wrap:anywhere}article[hidden]{display:none}img{width:100%;height:120px;object-fit:contain}small{color:#475569}input,select{padding:8px;max-width:100%}</style>'
            '<header><h1>Referencias de medios</h1><p>Revisión local: identidad, calidad, duplicados y derechos pendientes. Ningún candidato se publica automáticamente.</p><label>Tipo <select id="kind"><option value="">Todos</option><option>players</option><option>teams</option><option>leagues</option></select></label> <label><input type="checkbox" id="uc"> Solo UC</label> <label>Buscar <input id="query" type="search"></label></header><main>'+''.join(cards)+'</main><script>const k=document.querySelector("#kind"),u=document.querySelector("#uc"),q=document.querySelector("#query");function render(){for(const a of document.querySelectorAll("article"))a.hidden=!!((k.value&&a.dataset.kind!==k.value)||(u.checked&&a.dataset.uc!=="true")||!a.textContent.toLowerCase().includes(q.value.toLowerCase()))}for(const e of [k,u,q])e.addEventListener("input",render)</script></html>')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=('plan','fetch','report'))
    parser.add_argument('--root', type=Path, default=DEFAULT_ROOT)
    parser.add_argument('--kind',choices=(*KINDS,'all'),default='all')
    parser.add_argument('--uc-only',action='store_true')
    parser.add_argument('--max-requests',type=int,default=100)
    parser.add_argument('--interval',type=float,default=2)
    parser.add_argument('--retry-missing',action='store_true')
    parser.add_argument('--retry-invalid',action='store_true')
    args=parser.parse_args()
    require(1<=args.max_requests<=500 and 2<=args.interval<=120,'Presupuesto 1–500; intervalo 2–120 segundos')
    cache=Cache(args.root)
    require(cache.root in (cache.root/'media').resolve().parents,'Directorio media fuera de caché')
    rows=inventory(json.loads((cache.root/'media-inventory.json').read_text(encoding='utf-8')))
    chosen=[r for r in rows if (args.kind=='all' or args.kind==r['kind']) and (not args.uc_only or r['uc'])]
    code=0
    if args.mode=='fetch':
        try:
            print('Intentos:',fetch(cache,chosen,args.max_requests,args.interval,args.retry_missing,retry_invalid=args.retry_invalid))
        except Paused as e:
            print('Pausado:',e);code=2
    visible=summarize(cache,chosen)
    for kind in KINDS:
        counts=Counter(r['state'] for r in visible if r['kind']==kind)
        if counts: print(kind,dict(counts))
    if args.mode in ('report','fetch'):
        for name in ('manifest.json','index.html'):
            require(cache.root in (cache.root/'media'/name).resolve().parents,'Salida fuera de caché')
        all_rows=summarize(cache,rows)
        atomic_write(cache.root/'media'/'manifest.json',json.dumps(all_rows,ensure_ascii=False,indent=2).encode())
        atomic_write(cache.root/'media'/'index.html',gallery(all_rows).encode())
        print('Galería local:',cache.root/'media'/'index.html')
    return code


if __name__=='__main__':
    try:
        sys.exit(main())
    except (Invalid,OSError,ValueError) as e:
        print('REVISAR:',e,file=sys.stderr)
        sys.exit(1)
