"""V10.1: offline deterministic reference archive. No network, D1 or frontend writes."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import shutil
import sys
import tempfile
from zipfile import ZipFile, BadZipFile

from api_football_backfill import (
    Planner, read_response, q, final, is_uc, TEAM, LEAGUE, RANKINGS,
    MAX_BYTES, require, Invalid, ROOT, DEFAULT_ROOT,
)

SCHEMA = 1
YEARS = list(range(2026, 2017, -1))
MAX_ARCHIVE = 256 * 1024 * 1024
GROUP_FIELDS = {
    'games': ('appearences','lineups','minutes','number','position','rating','captain','substitute'),
    'substitutes': ('in','out','bench'),
    'shots': ('total','on'),
    'goals': ('total','conceded','assists','saves'),
    'passes': ('total','key','accuracy'),
    'tackles': ('total','blocks','interceptions'),
    'duels': ('total','won'),
    'dribbles': ('attempts','success','past'),
    'fouls': ('drawn','committed'),
    'cards': ('yellow','yellowred','red'),
    'penalty': ('won','commited','scored','missed','saved'),
}
TEAM_METRICS = ('Total Shots','Shots on Goal','Shots off Goal','Blocked Shots','Shots insidebox',
                'Shots outsidebox','Fouls','Corner Kicks','Offsides','Ball Possession',
                'Yellow Cards','Red Cards','Goalkeeper Saves','Total passes','Passes accurate',
                'Passes %','expected_goals','goals_prevented','Free Kicks')


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def encoded(obj):
    return (json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(',',':'), allow_nan=False)+'\n').encode()


def fields(obj, keys):
    # Keep only scalar values allowed by the schema; never forward arbitrary payloads.
    if not isinstance(obj, dict):
        return {}
    return {k: obj[k] for k in keys if k in obj and (obj[k] is None or type(obj[k]) in (str,int,float,bool))}


def identity(obj):
    return fields(obj, ('id','name'))


def load_archive(path):
    """Validate bytes, canonical query identity, counts and complete planner report."""
    with ZipFile(path) as z:
        names = z.namelist()
        require(len(names) == len(set(names)), 'Miembros duplicados en ZIP')
        require(sum(i.file_size for i in z.infolist()) <= MAX_ARCHIVE, 'ZIP demasiado grande')
        require(all(i.file_size <= MAX_BYTES for i in z.infolist()), 'Miembro demasiado grande')
        require(z.testzip() is None, 'CRC inválido en ZIP')
        report = json.loads(z.read('report.json'))
        require(report['schemaVersion'] == 1 and report['provider'] == 'API-Football'
                and report['seasons'] == YEARS
                and all(report[k] is True for k in ('leagueWide','rankings','allProfiles')),
                'Se requiere respaldo completo 2018–2026 con rankings y perfiles')
        responses, evidence = {}, {}
        known_paths = set()
        for item in report['requests']:
            require(item['state'] in ('cached','empty'), 'Consultas pendientes en respaldo')
            relative = item['cache']
            # Never extract files. Limit reads to raw JSON named in the report.
            require(not relative.startswith('/') and '\\' not in relative
                    and '..' not in relative.split('/') and relative.endswith('.json'), 'Ruta inválida')
            path = 'raw/'+relative
            raw = z.read(path)
            require(sha(raw) == item['sha256'], 'Hash discrepante: '+relative)
            query, data = read_response(raw)
            require(query.key == item['request'] and query.relative.as_posix() == relative
                    and query not in responses and path not in known_paths
                    and item['results'] == data['results']
                    and item['state'] == ('cached' if data['results'] else 'empty'), 'Consulta o conteo discrepante')
            responses[query] = data
            evidence[query.key] = {'sha256':item['sha256'],'results':data['results']}
            known_paths.add(path)
        extras = sorted(n for n in names if n.startswith('raw/') and n.endswith('.json') and n not in known_paths)
        # Unreported files are not imported, even if present in the ZIP.
        manifest = json.loads(z.read('manifest.json'))
    replay = Planner(responses.get, seasons=YEARS, league_wide=True, rankings=True, all_profiles=True).run()
    regenerated = replay.report()
    require(set(replay.requests) == set(responses) and all(v is not None for v in replay.requests.values()),
            'Conjunto de consultas no coincide con reproducción del plan')
    require(regenerated['coverage'] == report['coverage'] and regenerated['inventory'] == report['inventory'],
            'Cobertura o inventario no coincide con reproducción del plan')
    return report, responses, evidence, manifest, extras


def media_catalog(report, manifest):
    known = {(kind,r['id']) for kind,rows in report['inventory'].items() for r in rows}
    items, hashes = {}, Counter()
    for r in manifest:
        key = r['kind'],r['id']
        require(key in known and key not in items,'Medio no reconocido o duplicado')
        state = r['state']
        require(state in ('local-reference','downloaded-review','invalid-review','not-found','pending'),'Estado de medio inválido')
        digest = r.get('sha256')
        if state == 'downloaded-review':
            require(isinstance(digest,str) and len(digest)==64 and all(c in '0123456789abcdef' for c in digest),
                    'Hash de medio inválido')
            hashes[digest] += 1
        items[key] = r
    require(set(items)==known,'Manifiesto de medios incompleto')
    result = {}
    for key,r in items.items():
        state = r['state']
        repeated = state=='downloaded-review' and hashes[r['sha256']]>1
        # No remote URL or repository path is published. Never treat a candidate
        # (or a duplicate hash) as an approved photo. Original local references
        # remain under the existing site's resolver.
        result[key] = {'state':'repeated-review' if repeated else state,
                       'hashGroupSize':hashes[r['sha256']] if repeated else None}
    return result


def metrics(stat):
    return {name:fields(stat.get(name),keys) for name,keys in GROUP_FIELDS.items()
            if isinstance(stat.get(name),dict)}


def match_summary(m):
    f,l,t = m['fixture'],m['league'],m['teams']
    score = m.get('score') or {}
    return {'id':f['id'],'competition':l['id'],'season':l['season'],
            'date':f.get('date'),'round':l.get('round'),
            'status':fields(f.get('status'),('short','long','elapsed','extra')),
            'played':final(m),'home':t['home']['id'],'away':t['away']['id'],
            'goals':fields(m.get('goals'),('home','away')),
            'score':{k:fields(score.get(k),('home','away')) for k in ('halftime','fulltime','extratime','penalty')},
            'venue':fields(f.get('venue'),('id','name','city')),'referee':f.get('referee')}


def detail_payload(m, source):
    # Preserve source ordering, duplicates and unknown identities (0/null).
    # No name-based joins or guessed positions; the later presentation layer
    # may derive visual indicators with a separate, explicit policy.
    lineups=[]
    for l in m.get('lineups',[]):
        lineups.append({'team':l['team']['id'],'coach':identity(l.get('coach')),
                        'formation':l.get('formation'),
                        'startXI':[fields(p['player'],('id','name','number','pos','grid')) for p in l.get('startXI',[])],
                        'substitutes':[fields(p['player'],('id','name','number','pos','grid')) for p in l.get('substitutes',[])]})
    events=[{'time':fields(e.get('time'),('elapsed','extra')),'team':identity(e.get('team')),
             'player':identity(e.get('player')),'assist':identity(e.get('assist')),
             **fields(e,('type','detail','comments'))} for e in m.get('events',[])]
    team_stats=[{'team':b['team']['id'],'statistics':[fields(s,('type','value')) for s in b.get('statistics',[])
                 if s.get('type') in TEAM_METRICS]} for b in m.get('statistics',[])]
    player_stats=[{'team':b['team']['id'],'players':[{'player':identity(p['player']),
                    'statistics':[metrics(s) for s in p.get('statistics',[])]} for p in b.get('players',[])]}
                   for b in m.get('players',[])]
    return {'schemaVersion':SCHEMA,'source':source,'match':match_summary(m),
            'lineups':lineups,'events':events,'teamStatistics':team_stats,'playerStatistics':player_stats}


def source_stat(row, stat, query):
    return {'player':identity(row['player']),'team':identity(stat.get('team')),
            'competition':identity(stat.get('league')),'metrics':metrics(stat),'source':query.key}


def season_players(responses, year):
    # Cluster only by positive provider ID, competition and team; do not
    # combine statistics of multiple teams or sum repeated pages. Retain each
    # differing observation with its query provenance and surface conflicts.
    groups, unassigned = {}, []
    for query,data in responses.items():
        p=query.values
        if query.endpoint!='players' or int(p['season'])!=year:
            continue
        for row in data['response']:
            for s in row.get('statistics') or []:
                pid,tid,lid=(row['player'].get('id'),s.get('team',{}).get('id'),s.get('league',{}).get('id'))
                rec=source_stat(row,s,query)
                if not all(type(i) is int and i>0 for i in (pid,tid,lid)) or s.get('league',{}).get('season')!=year or lid!=int(p['league']) or ('team' in p and tid!=int(p['team'])):
                    unassigned.append(rec)
                    continue
                key=(pid,tid,lid)
                item=groups.setdefault(key,{'player':pid,'team':tid,'competition':lid,'variants':[]})
                same=next((v for v in item['variants'] if v['metrics']==rec['metrics']),None)
                if same is None:
                    item['variants'].append({'metrics':rec['metrics'],'sources':[query.key]})
                elif query.key not in same['sources']:
                    same['sources'].append(query.key)
    rows=[groups[k] for k in sorted(groups)]
    return rows,unassigned


def standings_payload(data):
    groups=[]
    for entry in data['response']:
        for group in entry['league'].get('standings') or []:
            rows=[]
            for r in group:
                rec={**fields(r,('rank','points','goalsDiff','group','form','status','description','update')),
                     'team':identity(r['team'])}
                for scope in ('all','home','away'):
                    item=r.get(scope) or {}
                    rec[scope]={**fields(item,('played','win','draw','lose')),'goals':fields(item.get('goals'),('for','against'))}
                rows.append(rec)
            groups.append(rows)
    return groups


def reconcile_standings(groups, matches):
    """Compare listed league final scores to provider table, not points.
    Groups may have different scopes, and awards/penalties are not inferred.
    """
    totals=defaultdict(lambda:dict(played=0,win=0,draw=0,lose=0,gf=0,ga=0))
    for m in matches:
        if m['competition']!=LEAGUE or not m['played']:
            continue
        h,a=m['goals'].get('home'),m['goals'].get('away')
        if type(h) is not int or type(a) is not int:
            continue
        for tid,gf,ga in ((m['home'],h,a),(m['away'],a,h)):
            t=totals[tid]
            t['played']+=1;t['gf']+=gf;t['ga']+=ga
            t['win']+=gf>ga;t['draw']+=gf==ga;t['lose']+=gf<ga
    discrepancies=[]
    for i,group in enumerate(groups):
        for r in group:
            tid=r['team']['id']
            x=r['all']
            provider={k:x.get(k) for k in ('played','win','draw','lose')}
            provider.update(gf=x['goals'].get('for'),ga=x['goals'].get('against'))
            computed=totals[tid]
            differences={k:{'table':provider[k],'finalFixtures':computed[k]} for k in provider if provider[k]!=computed[k]}
            if differences:
                discrepancies.append({'groupIndex':i,'team':tid,'differences':differences})
    return discrepancies


def profile_payload(data, query, digest):
    if not data['response']:
        return {'id':int(query.values['player']),'profile':None,'source':query.key,'sha256':digest}
    p=data['response'][0]['player']
    return {'id':p['id'],'profile':{**fields(p,('name','firstname','lastname','age','nationality','height','weight','number','position')),
                                  'birth':fields(p.get('birth'),('date','place','country'))},
            'source':query.key,'sha256':digest}


def archive_payloads(report,responses,evidence,manifest,extras):
    media=media_catalog(report,manifest)
    catalogs={}
    for kind,rows in report['inventory'].items():
        catalogs[kind]=[{**fields(r,('id','uc')),'names':r['names'],'seasons':r['seasons'],
                         'media':media[kind,r['id']]} for r in rows]
    yield 'catalog.json', {'schemaVersion':SCHEMA,'provider':'API-Football',**catalogs}
    yield 'sources.json', evidence
    buckets=defaultdict(list)
    for query,data in responses.items():
        if query.endpoint=='players/profiles':
            p=profile_payload(data,query,evidence[query.key]['sha256'])
            buckets[p['id']%32].append(p)
    for bucket,rows in sorted(buckets.items()):
        yield f'profiles/{bucket:02d}.json', {'schemaVersion':SCHEMA,'capture':report['generatedAt'],
                                             'players':sorted(rows,key=lambda r:r['id'])}
    summary=[]
    coverage={c['season']:c for c in report['coverage']}
    for year in YEARS:
        c=coverage[year]
        lq=q('fixtures',league=LEAGUE,season=year)
        uq=q('fixtures',team=TEAM,season=year)
        excluded={r['id'] for r in c['excludedCompetitions']}
        matches={m['fixture']['id']:m for m in responses[lq]['response']}
        for m in responses[uq]['response']:
            if m['league']['id'] not in excluded:
                matches[m['fixture']['id']]=m
        entries=[]
        for fid,m in sorted(matches.items(),key=lambda p:(p[1]['fixture']['date'],p[0]),reverse=True):
            dq=q('fixtures',id=fid)
            row=match_summary(m)
            row['detail']=f'details/{year}/{fid}.json' if final(m) and dq in responses else None
            entries.append(row)
            if row['detail']:
                yield row['detail'],detail_payload(responses[dq]['response'][0],{'query':dq.key,**evidence[dq.key]})
        rows,unassigned=season_players(responses,year)
        ranks={}
        for kind in RANKINGS:
            rq=q('players/'+kind,league=LEAGUE,season=year)
            ranks[kind]={'source':rq.key,'rows':[{'rank':rank,'player':identity(r['player']),
               'statistics':[source_stat(r,s,rq) for s in r['statistics']
                if s.get('league',{}).get('id')==LEAGUE and s.get('league',{}).get('season')==year]}
                for rank,r in enumerate(responses[rq]['response'],1)]}
        sq=q('standings',league=LEAGUE,season=year)
        standings=standings_payload(responses[sq])
        table_review=reconcile_standings(standings,entries)
        table_rows=[r for group in standings for r in group]
        played_counts=[r['all'].get('played') for r in table_rows]
        table_played=sum(x for x in played_counts if type(x) is int)
        listed_played=2*sum(r['played'] and r['competition']==LEAGUE for r in entries)
        # A severely incomplete provider table is not a season-end ranking.
        # Do not recreate the table automatically; retain snapshot and evidence.
        table_state=('unavailable' if not table_rows else
                     'partial-snapshot' if listed_played and all(type(x) is int for x in played_counts)
                      and table_played*2<listed_played else
                     'review' if table_review else 'reconciled')
        stats={'season':year,'fixtures':len(entries),'played':sum(r['played'] for r in entries),
                 'statuses':dict(Counter(r['status']['short'] for r in entries)),
                 'detailCount':sum(bool(r['detail']) for r in entries),'seasonPlayerRows':len(rows),
                 'conflictingPlayerRows':sum(len(r['variants'])>1 for r in rows),
                 'unassignedPlayerObservations':len(unassigned),'standingsReviewRows':len(table_review),'standingsState':table_state}
        require(stats['detailCount']==c['details'], 'Cantidad de detalles exportados no coincide')
        summary.append(stats)
        yield f'seasons/{year}.json', {'schemaVersion':SCHEMA,'season':year,'coverage':c,'summary':stats,
                     'listSources':[lq.key,uq.key],'fixtures':entries,'standingsSource':sq.key,
                     'standings':standings,'standingsState':table_state,'standingsReview':table_review,'rankings':ranks,
                     'playerStats':f'seasons/{year}-players.json'}
        yield f'seasons/{year}-players.json', {'schemaVersion':SCHEMA,'season':year,'rows':rows,
                    'unassigned':unassigned,'passesAccuracy':'provider-season-value; not fixture completed-pass count'}
    yield 'index.json', {'schemaVersion':SCHEMA,'provider':'API-Football','capture':report['generatedAt'],
        'scope':'Primera División completa + competiciones UC seleccionadas; fuente de referencia',
        'official':False,'requests':len(evidence),'emptyResponses':sum(not v['results'] for v in evidence.values()),
        'unreportedRawExcluded':extras,'seasons':summary,'profileBuckets':32,
        'profileCount':sum(map(len,buckets.values())),
        'mediaStates':dict(Counter(r['state'] for r in media.values())),
        'notes':['Perfiles capturados del proveedor; no implican nacionalidad o edad histórica.',
                 'Posiciones y estadísticas ausentes no se inventan; no se suman variantes en conflicto.',
                 'Estados INT/AWD/WO/CANC y otros no se cuentan como disputados automáticamente.',
                 'Tablas y rankings son referencias del proveedor, no datos oficiales contrastados.']}


def build(source, output):
    output=Path(output).resolve()
    require(output!=ROOT and ROOT not in output.parents,'Destino debe quedar fuera del repo')
    require(not output.exists(),'Destino ya existe; no se sobrescribe')
    data=load_archive(source)
    output.parent.mkdir(parents=True,exist_ok=True)
    stage=Path(tempfile.mkdtemp(prefix='.historical-',dir=output.parent))
    try:
        files={}
        for relative,obj in archive_payloads(*data):
            raw=encoded(obj)
            p=stage/relative
            p.parent.mkdir(parents=True,exist_ok=True)
            p.write_bytes(raw)
            files[relative]={'sha256':sha(raw),'bytes':len(raw)}
        (stage/'manifest.json').write_bytes(encoded({'schemaVersion':SCHEMA,'files':files}))
        verify(stage)
        require(not output.exists(),'Destino ya existe; no se sobrescribe')
        stage.rename(output)
    finally:
        if stage.exists():
            shutil.rmtree(stage)
    return output


def verify(path):
    root=Path(path).resolve()
    manifest=json.loads((root/'manifest.json').read_bytes())
    require(manifest['schemaVersion']==SCHEMA,'Manifest incompatible')
    entries=manifest['files']
    existing={p.relative_to(root).as_posix() for p in root.rglob('*') if p.is_file()}-{'manifest.json'}
    require(existing==set(entries),'Conjunto de archivos exportados no coincide')
    for relative,meta in entries.items():
        p=root/relative
        require(root in p.resolve().parents,'Ruta exportada fuera de alcance')
        raw=p.read_bytes()
        require(len(raw)==meta['bytes'] and sha(raw)==meta['sha256'],'Archivo exportado discrepante: '+relative)
    return len(entries),sum(r['bytes'] for r in entries.values())


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    sub=parser.add_subparsers(dest='mode',required=True)
    a=sub.add_parser('audit');a.add_argument('source',type=Path)
    b=sub.add_parser('build');b.add_argument('source',type=Path)
    b.add_argument('--output',type=Path,default=DEFAULT_ROOT/'historical-v1')
    v=sub.add_parser('verify');v.add_argument('path',type=Path)
    args=parser.parse_args()
    if args.mode=='audit':
        report,responses,evidence,manifest,extras=load_archive(args.source)
        idx=None
        for path,obj in archive_payloads(report,responses,evidence,manifest,extras):
            if path=='index.json':idx=obj
        print(json.dumps(idx,ensure_ascii=False,indent=2))
    else:
        folder=build(args.source,args.output) if args.mode=='build' else args.path
        count,size=verify(folder)
        print('Archivos verificados:',count,'| Bytes:',size,'| Ruta:',folder)
        print(json.dumps(json.loads((folder/'index.json').read_bytes()),ensure_ascii=False,indent=2))


if __name__=='__main__':
    try:
        main()
    except (Invalid,ValueError,KeyError,TypeError,OSError,BadZipFile) as e:
        print('REVISAR:',e,file=sys.stderr)
        sys.exit(1)
