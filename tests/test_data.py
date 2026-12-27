import datetime as dt, pathlib,json,sqlite3,sys,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'scripts'))
from ingest import parse_rss,signal
class TestData(unittest.TestCase):
    def setUp(self):self.data=json.loads((ROOT/'data/editorial.json').read_text())
    def test_migrations(self):
        db=sqlite3.connect(':memory:')
        for migration in sorted((ROOT/'migrations').glob('*.sql')):db.executescript(migration.read_text())
        self.assertEqual(db.execute('SELECT COUNT(*) FROM players').fetchone()[0],len(self.data['players']))
        self.assertEqual(db.execute('SELECT COUNT(*) FROM news').fetchone()[0],len(self.data['news']))
        self.assertEqual(db.execute('SELECT COUNT(*) FROM player_events').fetchone()[0],len(self.data['events']))
        self.assertEqual(db.execute('SELECT count(*) FROM player_events e LEFT JOIN players p ON p.id=e.player_id WHERE p.id IS NULL').fetchone()[0],0)
    def test_unique(self):
        for key in ('players','events','news'):
            self.assertEqual(len({x['id'] for x in self.data[key]}),len(self.data[key]))
    def test_rss_dedup(self):
        item='''<item><title>La UC cierra acuerdo por Vicente Reyes - Cooperativa</title><link>https://news.google.com/rss/articles/test</link><pubDate>Sat, 26 Dec 2026 19:09:00 GMT</pubDate><source>Cooperativa</source></item>'''
        xml=('<rss><channel>'+item+item+'</channel></rss>').encode()
        out=parse_rss(xml,{'kind':'aggregator'},self.data['players'],dt.datetime(2026,12,26,23,tzinfo=dt.timezone.utc))
        self.assertEqual(len(out),1);self.assertEqual(out[0]['player_ids'],['reyes']);self.assertEqual(out[0]['origin'],'feed')
        self.assertEqual(out[0]['signal'],'acuerdo')
    def test_rss_does_not_confirm(self):self.assertNotEqual(signal('La UC oficializa a un jugador'),'oficial')
    def test_bad_date_and_nontrusted(self):
        a='<item><title>La UC oferta por Pablo Ruiz</title><link>https://example.com</link><pubDate>invalid</pubDate><source>Fake Blog</source></item>'
        self.assertEqual(parse_rss(('<rss><channel>'+a+'</channel></rss>').encode(),{'kind':'aggregator'},self.data['players']),[])
if __name__=='__main__':unittest.main()
