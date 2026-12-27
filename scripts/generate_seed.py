"""Create a static snapshot and initial, frozen SQL migration. Only run --initial before deploying a fresh DB."""
import argparse,json,pathlib
ROOT=pathlib.Path(__file__).resolve().parents[1]
def literal(x): return "'"+str(x).replace("'","''")+"'"
def dump(x): return json.dumps(x, ensure_ascii=False,separators=(',',':'))
def render_snapshot(d): return 'window.RADAR_SEED = '+dump(d)+';\n'
def sql(table, cols, vals):
    return f'INSERT OR IGNORE INTO {table} ({",".join(cols)}) VALUES ({",".join(map(literal,vals))});'
def main():
    p=argparse.ArgumentParser(); p.add_argument('--initial',action='store_true');a=p.parse_args()
    d=json.loads((ROOT/'data/editorial.json').read_text(encoding='utf-8'))
    (ROOT/'public/snapshot.js').write_text(render_snapshot(d),encoding='utf-8',newline='\n')
    if a.initial:
        queries=[sql('players',['id','status','updated_at','payload'],[x['id'],x['status'],x['updated_at'],dump(x)]) for x in d['players']]
        queries += [sql('player_events',['id','player_id','occurred_at','payload'],[x['id'],x['player_id'],x['occurred_at'],dump(x)]) for x in d['events']]
        queries += [sql('news',['id','published_at','origin','payload'],[x['id'],x['published_at'],x['origin'],dump(x)]) for x in d['news']]
        queries += [sql('metadata',['key','value'],[k,dump(d[k])]) for k in ['editorial_at','ingestion','needs']]
        path=ROOT/'migrations/0002_initial_data.sql'
        if path.exists(): raise SystemExit('Initial migration already exists; never overwrite a deployed migration.')
        path.write_text('\n'.join(queries)+'\n',encoding='utf-8',newline='\n')
if __name__=='__main__':main()
