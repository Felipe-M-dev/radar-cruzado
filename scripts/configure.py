import os,json,uuid,pathlib
root=pathlib.Path(__file__).resolve().parents[1]
dbid=str(uuid.UUID(os.environ['D1_DATABASE_ID']))
d=json.loads((root/'wrangler.template.json').read_text())
d['d1_databases'][0]['database_id']=dbid
(root/'wrangler.json').write_text(json.dumps(d,indent=2)+'\n')
print('Wrangler configuration generated')
# The existing deploy workflow already supplies RADAR_URL. Generate absolute SEO
# metadata before asset upload; keep checked-in HTML usable in local previews.
if os.environ.get('RADAR_URL'):
    from site_metadata import write_site_metadata
    write_site_metadata(root/'public', os.environ['RADAR_URL'])
    print('Site metadata generated')
