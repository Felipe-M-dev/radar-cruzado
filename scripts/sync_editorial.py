import json,os,pathlib,urllib.request
root=pathlib.Path(__file__).resolve().parents[1]
b=json.loads((root/'data/editorial.json').read_text())
body={k:b[k] for k in ('editorial_at','players','events','news','needs')}
req=urllib.request.Request(os.environ['RADAR_URL'].rstrip('/')+'/api/editorial',data=json.dumps(body,ensure_ascii=False).encode(),headers={'Content-Type':'application/json','Authorization':'Bearer '+os.environ['EDITOR_TOKEN']})
with urllib.request.urlopen(req,timeout=60) as r:print(r.read().decode())
