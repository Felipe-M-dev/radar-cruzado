import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from import_api_football import envelope, players_rows, standings_rows, fixture_rows

def player_page(page, total=2, errors=None):
    return {"get":"players","parameters":{"season":"2024","league":"265","team":"2994","page":page},
            "errors":errors or [],"results":0,"paging":{"current":page,"total":total},"response":[]}

class TestApiFootball(unittest.TestCase):
    def test_reject_error_even_if_http_succeeded(self):
        raw={"p":json.dumps(player_page(1, errors={"plan":"blocked"}))}
        with self.assertRaisesRegex(ValueError,"API error"):
            envelope(raw,"p","players",2024,265,2994,1)

    def test_blocked_page_records_coverage(self):
        pages={"players-page1.json":json.dumps(player_page(1)),
               "players-page2.json":json.dumps(player_page(2,errors={"plan":"blocked"}))}
        rows,coverage=players_rows(pages,2024,30)
        self.assertEqual(rows,[])
        self.assertEqual(coverage["pages"],[1])
        self.assertEqual(coverage["blockedPages"],[2])

    def test_wrong_scope_or_missing_page_rejected(self):
        page=player_page(2)
        with self.assertRaisesRegex(ValueError,"Invalid player page sequence"):
            players_rows({"players-page2.json":json.dumps(page)},2024,30)
        page["parameters"]["team"]="1157"
        with self.assertRaisesRegex(ValueError,"Wrong query"):
            players_rows({"players-page2.json":json.dumps(page)},2024,30)

    def test_incomplete_league_rejected(self):
        with self.assertRaisesRegex(ValueError,"Incomplete league round robin"):
            standings_rows({"response":[{"league":{"id":265,"season":2024,"standings":[[]]}}]},
                           [{"home":2994,"away":1,"hg":1,"ag":0}],{},2024)

    def test_rejects_duplicate_fixture(self):
        f={"fixture":{"id":1,"status":{"short":"FT"},"date":"2024-01-02T18:00:00+00:00"},
           "league":{"id":265,"season":2024,"round":"1"},"teams":{"home":{"id":2994,"name":"UC"},
           "away":{"id":1,"name":"Rival"}},"goals":{"home":1,"away":0}}
        with self.assertRaisesRegex(ValueError,"Duplicate fixture"):
            fixture_rows({"response":[f,f]},265,2024,{},set())
