import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest
from zipfile import ZipFile

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from import_historical_archive import (Invalid, YEARS, encoded, load_archive, media_catalog,
    season_players, match_summary, detail_payload, verify, reconcile_standings, LEAGUE, q)

def fixture(status='FT'):
    return {'fixture':{'id':1,'date':'2026-01-01','venue':{'id':3,'name':'Estadio','city':'Ciudad'},'status':{'short':status}},
      'league':{'id':265,'season':2026,'round':'1'},'teams':{'home':{'id':2994},'away':{'id':12}},
      'goals':{'home':1,'away':0},'score':{'penalty':{'home':None,'away':None}},
      'lineups':[{'team':{'id':2994},'startXI':[{'player':{'id':0,'name':'A','grid':None}}]}],
      'events':[{'time':{'elapsed':90,'extra':2},'player':{'id':0},'detail':'Goal','team':{'id':2994}}],
      'statistics':[{'team':{'id':2994},'statistics':[{'type':'Free Kicks','value':0}]}],
      'players':[{'team':{'id':2994},'players':[{'player':{'id':0},'statistics':[{'passes':{'accuracy':'5'}}]}]}]}

class TestHistorical(unittest.TestCase):
    def test_match_status_and_missing_identity(self):
        for status in ('CANC','AWD','INT','WO','PST'):
            self.assertFalse(match_summary(fixture(status))['played'])
        d=detail_payload(fixture(),'source')
        self.assertTrue(d['match']['played'])
        self.assertEqual(d['lineups'][0]['startXI'][0]['id'],0)
        self.assertIsNone(d['lineups'][0]['startXI'][0]['grid'])
        self.assertEqual(d['events'][0]['time']['extra'],2)
        self.assertEqual(d['teamStatistics'][0]['statistics'][0]['value'],0)
        self.assertEqual(d['playerStatistics'][0]['players'][0]['statistics'][0]['passes']['accuracy'],'5')

    def test_no_merge_across_team_or_conflicting_values(self):
        def row(tid,goals):
            return {'player':{'id':3,'name':'Jugador'},'statistics':[{'team':{'id':tid},
                'league':{'id':265,'season':2026},'goals':{'total':goals}}]}
        a=q('players',league=265,season=2026,page=1)
        b=q('players',league=265,season=2026,page=2)
        c=q('players',league=265,season=2026,page=1,team=2994)
        rows,unknown=season_players({a:{'response':[row(2994,4),row(12,2)]},
             b:{'response':[row(2994,5)]},c:{'response':[row(2994,4),row(12,2)]}},2026)
        self.assertEqual(len(rows),2)
        uc=next(r for r in rows if r['team']==2994)
        self.assertEqual(len(uc['variants']),2)
        self.assertEqual(len(uc['variants'][0]['sources']),2)
        self.assertEqual(len(unknown),1)

    def test_media_duplicate_hash_is_not_approved(self):
        report={'inventory':{'players':[{'id':1},{'id':2},{'id':3}]}}
        result=media_catalog(report,[{'kind':'players','id':i,'state':'downloaded-review','sha256':'a'*64}
                             for i in (1,2)]+[{'kind':'players','id':3,'state':'local-reference'}])
        self.assertEqual(result['players',1]['state'],'repeated-review')
        self.assertEqual(result['players',2]['hashGroupSize'],2)
        self.assertEqual(result['players',3]['state'],'local-reference')

    def test_standings_differences_do_not_change_table(self):
        table=[[{'team':{'id':2994},'points':3,'all':{'played':2,'win':1,'draw':0,'lose':1,'goals':{'for':1,'against':1}}}]]
        diff=reconcile_standings(table,[match_summary(fixture()),match_summary(fixture('AWD'))])
        self.assertEqual(diff[0]['differences']['played'],{'table':2,'finalFixtures':1})
        self.assertEqual(table[0][0]['points'],3)
        self.assertEqual(table[0][0]['all']['played'],2)

    def test_verify_exact_files_and_hash(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d); raw=encoded({'a':1});(p/'index.json').write_bytes(raw)
            (p/'manifest.json').write_bytes(encoded({'schemaVersion':1,'files':{'index.json':{'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}}}))
            self.assertEqual(verify(p),(1,len(raw)))
            (p/'index.json').write_bytes(b'e')
            with self.assertRaises(Invalid): verify(p)

    def test_archive_detects_wrong_hash_before_import(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'a.zip'
            report={'schemaVersion':1,'provider':'API-Football','seasons':YEARS,
              'leagueWide':True,'rankings':True,'allProfiles':True,
              'requests':[{'state':'cached','cache':'fixtures/id-1.json','sha256':'a'*64}]}
            with ZipFile(p,'w') as z:
                z.writestr('report.json',json.dumps(report))
                z.writestr('raw/fixtures/id-1.json','{}')
            with self.assertRaisesRegex(Invalid,'Hash discrepante'):load_archive(p)
