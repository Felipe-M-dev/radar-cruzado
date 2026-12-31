import json
from pathlib import Path
import sys
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from api_football_backfill import (Cache, Client, Invalid, Paused, Planner, q,
    read_response, seed, write_report, TEAM, LEAGUE, RANKINGS)


def envelope(query, rows, pages=1, errors=None):
    return {"get": query.endpoint, "parameters": query.values, "errors": errors or [],
            "results": len(rows), "paging": {"current": int(query.values.get("page", 1)), "total": pages},
            "response": rows}


def raw(query, rows, pages=1, errors=None):
    return json.dumps(envelope(query, rows, pages, errors)).encode()


def match(i, league=265, home=TEAM, away=20, status="FT", detail=False):
    m = {"fixture": {"id": i, "date": "2024-01-01T00:00:00Z", "status": {"short": status}},
         "teams": {"home": {"id": home, "name": "Home"}, "away": {"id": away, "name": "Away"}},
         "league": {"id": league, "season": 2024, "name": str(league)},
         "goals": {"home": 1, "away": 0}}
    if detail:
        m.update(events=[], lineups=[{"team": {"id": t}, "startXI": [{"player": {"id": t*100, "name": "Player"}}],
                                      "substitutes": []} for t in (home, away)],
                 statistics=[{"team":{"id": t}} for t in (home, away)],
                 players=[{"team":{"id": t}, "players":[]} for t in (home, away)])
    return m


class BackfillTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.cache = Cache(Path(self.temp.name) / "cache")
        self.query = q("fixtures", team=TEAM, season=2024)

    def test_query_and_response_identity(self):
        self.assertEqual(self.query, q("fixtures", season="2024", team="2994"))
        with self.assertRaises(Invalid):
            q("https://example.com/", id=1)
        with self.assertRaises(Invalid):
            q("fixtures", id="../key")
        with self.assertRaises(Invalid):
            read_response(raw(self.query, [match(1, home=21)]), self.query)
        with self.assertRaises(Invalid):
            read_response(raw(q("fixtures", id=1), []))
        with self.assertRaises(Invalid):
            read_response(raw(q("fixtures", id=1), [match(1)]))
        with self.assertRaises(Invalid):
            read_response(raw(q("fixtures", id=1), [match(2, detail=True)]))
        with self.assertRaises(Invalid):
            read_response(raw(self.query, [], errors={"plan": "blocked"}))
        with self.assertRaises(Invalid):
            read_response(raw(q("players", league=265, season=2024, page=2), [], pages=1))
        self.assertEqual(read_response(raw(self.query, []))[1]["results"], 0)

    def test_seed_zip_preserves_exact_bytes_and_conflicts(self):
        data = raw(self.query, [match(1)])
        path = Path(self.temp.name) / "seed.zip"
        with zipfile.ZipFile(path, "w") as z:
            z.writestr("../outside.json", data)
            z.writestr("duplicate.json", data)
            z.writestr("changed.json", raw(self.query, [match(2)]))
            z.writestr("error.json", raw(self.query, [], errors={"plan":"blocked"}))
        self.assertEqual(seed(self.cache, [path], emit=lambda _:None),
                         {"saved":1,"duplicate":1,"conflict":1,"invalid":1})
        self.assertEqual(self.cache.path(self.query).read_bytes(), data)
        self.assertFalse((Path(self.temp.name) / "outside.json").exists())
        self.cache.path(self.query).write_text("broken")
        with self.assertRaisesRegex(Invalid, "no se sobrescribe"):
            self.cache.get(self.query)

    def test_local_lock_and_outside_repo_guard(self):
        with self.assertRaises(Invalid):
            Cache(ROOT / "raw")
        with self.cache.locked():
            with self.assertRaisesRegex(Invalid, "bloqueada"):
                with self.cache.locked():
                    pass
        self.assertFalse((self.cache.root / ".backfill.lock").exists())

    def make_client(self, headers=None, limit=2, responder=None):
        attempts, delays = [], []
        if headers is None:
            headers = {"x-ratelimit-requests-remaining":"90", "X-RateLimit-Remaining":"9", "X-RateLimit-Limit":"10"}
        def http(query, key):
            self.assertEqual(key, "fake-test-key")
            attempts.append(query)
            return responder(query) if responder else (raw(query, []), headers)
        client = Client(self.cache, "fake-test-key", limit, 1, http=http, clock=lambda:0,
                        sleep=delays.append, emit=lambda _:None)
        return client, attempts, delays

    def test_budget_resume_and_interval_server_limit(self):
        client, calls, delays = self.make_client()
        self.assertEqual(client.get(self.query)["results"], 0)
        self.assertEqual(client.get(self.query)["results"], 0)
        second = q("fixtures", league=265, season=2024)
        client.get(second)
        self.assertEqual(calls, [self.query, second])
        self.assertGreaterEqual(delays[0], 6)
        last = q("teams", league=265, season=2024)
        with self.assertRaises(Paused):
            client.get(last)
        resumed, calls, _ = self.make_client()
        resumed.get(self.query)
        resumed.get(second)
        resumed.get(last)
        self.assertEqual(calls, [last])

    def test_daily_reserve_minute_and_missing_headers(self):
        for i, headers in enumerate([
            {"x-ratelimit-requests-remaining":"5","X-RateLimit-Remaining":"50","X-RateLimit-Limit":"300"},
            {"x-ratelimit-requests-remaining":"500","X-RateLimit-Remaining":"1","X-RateLimit-Limit":"300"},
            {}]):
            client, calls, _ = self.make_client(headers)
            first = q("fixtures", team=TEAM, season=2020+i)
            client.get(first)
            with self.assertRaises(Paused):
                client.get(q("fixtures", team=TEAM, season=2030+i))
            self.assertEqual(calls, [first])

    def test_api_error_and_transport_pause_not_cached(self):
        client, calls, _ = self.make_client(responder=lambda query:(raw(query, [], errors={"requests":"quota"}), {}))
        with self.assertRaises(Paused):
            client.get(self.query)
        self.assertIsNone(self.cache.get(self.query))
        self.assertEqual(client.attempts,1)
        def blocked(query):
            raise Paused("HTTP 429")
        client, calls, _ = self.make_client(responder=blocked)
        with self.assertRaisesRegex(Paused,"429"):
            client.get(self.query)
        self.assertEqual(len(calls), 1)
        self.assertIsNone(self.cache.get(self.query))

    def test_dynamic_plan_and_coverage(self):
        cup, domestic = 267, 999
        fixtures = [match(1), match(2, cup), match(3, 501), match(4, 667), match(5, status="NS"), match(6, domestic)]
        league = [fixtures[0], fixtures[4], match(7, home=21, away=22)]
        responses = {
            self.query: envelope(self.query, fixtures),
            q("fixtures", league=265, season=2024): envelope(q("fixtures", league=265, season=2024), league)
        }
        def get(query):
            if query in responses:
                return responses[query]
            if query.endpoint == "leagues":
                return envelope(query, [{"league":{"id": domestic}, "country":{"name":"Chile"}}])
            if query.endpoint == "players":
                if int(query.values["page"]) == 1:
                    return envelope(query, [{"player":{"id":10,"name":"Player"},"statistics":[{"team":{"id":TEAM}}]}], pages=2)
                return envelope(query, [{"player":{"id":11,"name":"Player"},"statistics":[{"team":{"id":TEAM}}]}], pages=2)
            if query.endpoint == "fixtures" and "id" in query.values:
                i = int(query.values["id"])
                m = next(x for x in fixtures+league if x["fixture"]["id"]==i)
                return envelope(query, [match(i,m["league"]["id"],m["teams"]["home"]["id"],m["teams"]["away"]["id"],detail=True)])
            return envelope(query, [])
        planner = Planner(get,(2024,),False,True).run()
        self.assertEqual(planner.coverage[0]["selectedFinal"],3)
        self.assertEqual(planner.coverage[0]["lineupsBoth"],3)
        self.assertEqual(planner.coverage[0]["events"],0)
        self.assertEqual({i["id"] for i in planner.coverage[0]["excludedCompetitions"]},{501,667})
        self.assertEqual({int(k.values["id"]) for k in planner.requests if "id" in k.values},{1,2,6})
        self.assertIn(q("players", league=cup, team=TEAM, season=2024, page=2),planner.requests)
        self.assertIn(q("players/profiles",player=10),planner.requests)
        self.assertNotIn(q("players/profiles",player=20*100),planner.requests)
        self.assertTrue(Planner(get,(2024,),True).run().coverage[0]["selectedFinal"]==4)
        self.assertNotIn(q("fixtures", id=5),planner.requests)

    def test_partial_plan_reuses_previous_competition_lists_but_not_claim_complete(self):
        lid = 267
        query=q("fixtures", league=lid, season=2024)
        self.cache.put(query,raw(query,[match(2,lid)]))
        detail=q("fixtures",id=2)
        original=raw(detail,[match(2,lid,detail=True)])
        self.cache.put(detail,original)
        report=Planner(self.cache.get,(2024,)).run().report()
        c=report["coverage"][0]
        self.assertIsNone(c["selectedFinal"])
        self.assertEqual(c["knownFinal"],1)
        self.assertEqual(c["details"],1)
        path=write_report(self.cache,report)
        with path.open(encoding="utf-8") as f:
            saved=json.load(f)
        self.assertEqual(len([r for r in saved["requests"] if "sha256" in r]),2)
        self.assertEqual(self.cache.path(detail).read_bytes(),original)

    def test_rankings_validated_and_preserve_provider_order(self):
        query = q("players/topscorers", league=265, season=2024)
        row = {"player":{"id":20, "name":"Test"}, "statistics":[{"league":{"id":265,"season":2024}, "goals":{"total":10}}]}
        prev = {"player":{"id":21, "name":"Other"}, "statistics":[{"league":{"id":265,"season":2024}, "goals":{"total":5}}]}
        data = raw(query,[row,prev])
        self.assertEqual(self.cache.put(query,data),"saved")
        self.assertEqual(self.cache.path(query).read_bytes(),data)
        self.assertEqual(self.cache.get(query)["response"],[row,prev])
        with self.assertRaisesRegex(Invalid,"duplicado"):
            read_response(raw(query,[row,row]))
        row["statistics"][0]["league"]["season"] = 2025
        with self.assertRaisesRegex(Invalid,"fuera de alcance"):
            read_response(raw(query,[row]))
        self.assertEqual(read_response(raw(query,[]))[1]["results"],0)
        with self.assertRaisesRegex(Invalid,"excede 20"):
            read_response(raw(query,[{"player":{"id":i},"statistics":[{"league":{"id":265,"season":2024}}]} for i in range(1,22)]))

    def test_rankings_opt_in_and_all_profiles_respect_precise_ids(self):
        fixture = self.query
        player = {"player":{"id":20,"name":"Rival"},"statistics":[{"team":{"id":21},"league":{"id":265,"season":2024}}]}
        profile = q("players/profiles",player=20)
        def get(query):
            if query == fixture:
                return envelope(query,[])
            if query.endpoint == "players" or query.endpoint == "players/topscorers":
                return envelope(query,[player])
            return envelope(query,[])
        old=Planner(get,(2024,),profiles=True).run()
        self.assertFalse(any(k.endpoint.startswith("players/top") for k in old.requests))
        self.assertNotIn(profile,old.requests)
        new=Planner(get,(2024,),rankings=True,all_profiles=True).run()
        self.assertEqual({k.endpoint for k in new.requests if k.endpoint.startswith("players/top")},
                         {"players/"+k for k in RANKINGS})
        self.assertIn(profile,new.requests)
        self.assertEqual(new.coverage[0]["rankings"]["topscorers"],1)
        self.assertEqual(new.coverage[0]["rankings"]["topassists"],0)
        self.assertTrue(new.report()["allProfiles"])
        self.assertTrue(new.report()["rankings"])


if __name__ == "__main__":
    unittest.main()
