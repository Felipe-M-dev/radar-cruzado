import os,json,uuid,pathlib
root=pathlib.Path(__file__).resolve().parents[1]
dbid=str(uuid.UUID(os.environ['D1_DATABASE_ID']))
d=json.loads((root/'wrangler.template.json').read_text())
d['d1_databases'][0]['database_id']=dbid
(root/'wrangler.json').write_text(json.dumps(d,indent=2)+'\n')
print('Wrangler configuration generated')
