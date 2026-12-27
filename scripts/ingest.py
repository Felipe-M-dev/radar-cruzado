"""RSS -> normalize -> deduplicate -> classify candidate hints -> Worker -> D1.
No article body is scraped or republished; publisher headlines are linked.
Only editors can write player states.
"""
from __future__ import annotations
import argparse,datetime as dt,email.utils,hashlib,json,os,pathlib,re,sys,unicodedata,urllib.request,urllib.parse,xml.etree.ElementTree as ET
ROOT=pathlib.Path(__file__).resolve().parents[1]
TRUSTED=('cooperativa','redgol','la tercera','adn','bolavip','as chile','emol','biobio','en cancha','al aire libre','cruzados','el litoral','tnt sports','tyc sports','espacio cruzado')
UTC=dt.timezone.utc
def norm(s):return ''.join(c for c in unicodedata.normalize('NFKD',s.lower()) if not unicodedata.combining(c))
def now():return dt.datetime.now(UTC)
def stamp(x):return x.astimezone(UTC).isoformat(timespec='seconds').replace('+00:00','Z')
def parsed(s):
    try:
        x=email.utils.parsedate_to_datetime(s)
    except (ValueError,TypeError,IndexError):
        try:x=dt.datetime.fromisoformat(s.replace('Z','+00:00'))
        except ValueError:return None
    return (x if x.tzinfo else x.replace(tzinfo=UTC)).astimezone(UTC)
def text(node,tag):
    e=node.find(tag);return ''.join(e.itertext()).strip() if e is not None else ''
def match_players(title,players):
    n=norm(title)
    return [p['id'] for p in players if any(re.search(r'(?<!\w)'+re.escape(norm(a))+r'(?!\w)',n) for a in p.get('aliases',[p['name']]))]
def signal(title):
    n=norm(title)
    # Never classify official from RSS: "oficializa" may be a quote or refer to another club.
    if re.search(r'\b(descarta|descartado|desiste|rechaza)\b',n):return 'rumor'
    if re.search(r'\b(sale|salida|despide|deja)\b',n):return 'salida_reportada'
    if re.search(r'\b(acuerdo|trato hecho|cerr[oó])\b',n):return 'acuerdo'
    if re.search(r'\b(oferta|negocia|negociacion|tratativas|avanza)\b',n):return 'negociacion'
    return 'rumor'
def parse_rss(raw,feed,players,reference=None):
    if len(raw)>1_500_000: raise ValueError('feed exceeds max size')
    root=ET.fromstring(raw);items=root.findall('.//item')
    if root.tag.split('}')[-1].lower()!='rss':raise ValueError('Not an RSS document')
    if reference is None:reference=now()
    found={}
    for item in items[:80]:
        title=text(item,'title')
        u=text(item,'link')
        source=text(item,'source') if feed['kind']=='aggregator' else feed['source']
        date=parsed(text(item,'pubDate'))
        if not title or not source or not date or not u.startswith('https://'):continue
        if date<reference-dt.timedelta(days=14) or date>reference+dt.timedelta(hours=6):continue
        if feed['kind']=='aggregator' and not any(x in norm(source) for x in TRUSTED):continue
        if feed['kind']=='aggregator' and title.endswith(' - '+source):title=title[:-len(source)-3]
        if not any(x in norm(title) for x in ('uc','catolica','cruzado','la franja')) and feed['kind']!='direct':continue
        if not re.search(r'\b(fichaje|fichajes|ficha|refuerzo|refuerzos|mercado|renovacion|renueva|salida|acuerdo|oferta|sondeo|contrato|negocia|partida|incorpora|incorporacion)\b',norm(title)):continue
        matched=match_players(title,players)
        unique='feed-'+hashlib.sha256((norm(source)+'|'+norm(title)).encode()).hexdigest()[:32]
        found[unique]={'id':unique,'title':title[:350],'source':source[:150],'url':u[:1500],'published_at':stamp(date),'summary':'Titular detectado por RSS; requiere revisión editorial.','player_ids':matched,'signal':signal(title) if matched else '', 'origin':'feed'}
    return list(found.values())
def request(url, payload=None,token=None):
    h={'User-Agent':'RadarCruzado/0.1 (RSS reader; links to original publishers)','Accept':'application/rss+xml, application/xml, application/json'}
    data=None
    if payload is not None:
        data=json.dumps(payload,ensure_ascii=False).encode();h['Content-Type']='application/json';h['Authorization']='Bearer '+token
    with urllib.request.urlopen(urllib.request.Request(url,data=data,headers=h),timeout=25) as r:
        buf=r.read(1_500_001)
        if len(buf)>1_500_000:raise ValueError('response exceeds limit')
        return buf
def main():
    cli=argparse.ArgumentParser();cli.add_argument('--dry-run',action='store_true');cli.add_argument('--fixture',type=pathlib.Path,help='Parse a local RSS fixture; dry-run required');args=cli.parse_args()
    if args.fixture and not args.dry_run:cli.error('--fixture requires --dry-run')
    editorial=json.loads((ROOT/'data/editorial.json').read_text())
    feeds=json.loads((ROOT/'data/feeds.json').read_text())
    rows={}; successes=0;failures=0
    if args.fixture: feeds=[{'name':'fixture','kind':'aggregator','url':'fixture'}]
    for feed in feeds:
        try:
            raw=args.fixture.read_bytes() if args.fixture else request(feed['url'])
            partial=parse_rss(raw,feed,editorial['players']);successes+=1
            for news in partial:rows[news['id']]=news
            print(f"{feed['name']}: {len(partial)} relevant articles",file=sys.stderr)
        except Exception as e:
            failures+=1; print(f"{feed['name']}: {type(e).__name__}",file=sys.stderr)
    news=sorted(rows.values(),key=lambda n:n['published_at'],reverse=True)[:75]
    ingestion={'last_checked_at':stamp(now()),'status':'error' if not successes else 'partial' if failures else 'ok','count':len(news)}
    if args.dry_run:print(json.dumps({'news':news,'ingestion':ingestion},ensure_ascii=False,indent=2));return 1 if not successes else 0
    endpoint=os.environ['RADAR_URL'].rstrip('/')+'/api/ingest';token=os.environ['INGEST_TOKEN']
    for start in range(0,len(news),20):request(endpoint,{'news':news[start:start+20]},token)
    request(endpoint,{'news':[],'ingestion':ingestion},token)
    print(f'Published {len(news)} candidate headlines; {successes} feeds available, {failures} failed.')
    return 1 if not successes else 0
if __name__=='__main__':sys.exit(main())
