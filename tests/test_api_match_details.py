import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from import_api_match_details import build_archive, read_archive, individual_record, individual_blocks, historical_venue

class MatchDetailsTest(unittest.TestCase):
    def setUp(self):
        self.archive = read_archive(ROOT / "public/api-football-data.mjs")
        self.raw = {}
        for m in self.archive["matches"]:
            if 2994 not in (m["home"], m["away"]):
                continue
            def lineup(t):
                return {"team": {"id": t}, "formation": "4-4-2", "coach": {"name": "DT"},
                        "startXI": [{"player": {"id": t*100+i, "name": str(i), "number": i+1,
                                                "pos": "G" if i == 0 else "D", "grid": None}}
                                    for i in range(11)], "substitutes": []}
            gf = m["hg"] if m["home"] == 2994 else m["ag"]
            events = [{"team":{"id":2994}, "time":{"elapsed":i+1,"extra":None},
                       "player":{"id":299400,"name":"0"}, "assist":{"id":None,"name":None},
                       "type":"Goal","detail":"Normal Goal"} for i in range(gf)]
            pen = m["penalties"] or [None,None]
            item = {"fixture":{"id":m["id"],"date":m["date"],"status":{"short":"FT"}},
                    "league":{"id":m["competition"],"season":2024,"round":m["round"]},
                    "teams":{"home":{"id":m["home"]},"away":{"id":m["away"]}},
                    "goals":{"home":m["hg"],"away":m["ag"]},
                    "score":{"penalty":{"home":pen[0],"away":pen[1]}},
                    "lineups":[lineup(m["home"]),lineup(m["away"])],
                    "events":events,"players":[],"statistics":[]}
            self.raw[f'{m["id"]}.json'] = json.dumps({"get":"fixtures","parameters":{"id":m["id"]},
                "errors":[],"results":1,"paging":{"current":1,"total":1},"response":[item]}).encode()
    def mutate(self, fn):
        k = next(iter(self.raw))
        d = json.loads(self.raw[k])
        fn(d)
        self.raw[k] = json.dumps(d).encode()

    def test_lineups_and_goals_without_stats_are_preserved(self):
        result = build_archive(self.raw, self.archive)
        self.assertEqual(len(result["matches"]),34)
        self.assertEqual(sum(p["goals"] for m in result["matches"] for p in m["players"]),48)
        self.assertTrue(all(p["metrics"]=={} for m in result["matches"] for p in m["players"]))
        self.assertTrue(all(len(m["lineups"])==2 for m in result["matches"]))
        self.assertTrue(all(sum(p["started"] for p in l["players"])==11
                            for m in result["matches"] for l in m["lineups"]))

    def test_reject_invalid_opponent_lineup(self):
        def corrupt(d):
            line = next(l for l in d["response"][0]["lineups"] if l["team"]["id"] != 2994)
            line["startXI"].pop()
        self.mutate(corrupt)
        with self.assertRaisesRegex(ValueError,"Starting XI"):
            build_archive(self.raw,self.archive)

    def test_reject_missing_or_error_response(self):
        raw = self.raw.copy()
        raw.pop(next(iter(raw)))
        with self.assertRaisesRegex(ValueError,"Incomplete"):
            build_archive(raw,self.archive)
        self.mutate(lambda d:d.update(errors={"plan":"blocked"}))
        with self.assertRaisesRegex(ValueError,"Invalid envelope"):
            build_archive(self.raw,self.archive)

    def test_reject_conflicting_score(self):
        self.mutate(lambda d:d["response"][0]["goals"].update(home=99))
        with self.assertRaisesRegex(ValueError,"Fixture mismatch"):
            build_archive(self.raw,self.archive)

    def test_reject_unreconciled_goals(self):
        k = next(k for k,v in self.raw.items() if json.loads(v)["response"][0]["events"])
        d = json.loads(self.raw[k])
        d["response"][0]["events"].pop()
        self.raw[k] = json.dumps(d).encode()
        with self.assertRaisesRegex(ValueError,"Goal mismatch"):
            build_archive(self.raw,self.archive)

    def test_reject_unknown_substitution(self):
        self.mutate(lambda d:d["response"][0]["events"].append({"team":{"id":2994},
            "time":{"elapsed":50,"extra":None},"player":{"id":299400,"name":"0"},
            "assist":{"id":999,"name":"unknown"},"type":"subst","detail":"Substitution 1"}))
        with self.assertRaisesRegex(ValueError,"Invalid substitution"):
            build_archive(self.raw,self.archive)


    def test_extra_collective_metrics_are_preserved_with_nulls_and_percentages(self):
        def add(d):
            m = d["response"][0]
            m["statistics"] = [
                {"team": {"id": t["id"]}, "statistics": [
                    {"type": "Passes %", "value": "78%"},
                    {"type": "expected_goals", "value": "1.20"},
                    {"type": "Red Cards", "value": 0},
                    {"type": "Yellow Cards", "value": None},
                    {"type": "Blocked Shots", "value": 3}]}
                for t in m["teams"].values()]
        self.mutate(add)
        result = build_archive(self.raw, self.archive)
        teams = next(m["teamStats"] for m in result["matches"] if m["teamStats"])
        for stats in teams.values():
            self.assertEqual(stats["passAccuracy"], 78)
            self.assertEqual(stats["expectedGoals"], 1.2)
            self.assertEqual(stats["redCards"], 0)
            self.assertIsNone(stats["yellowCards"])
            self.assertEqual(stats["shotsBlocked"], 3)
            self.assertIsNone(stats["shots"])

    def test_invalid_collective_percent_and_xg_are_rejected(self):
        def add(d):
            m = d["response"][0]
            m["statistics"] = [
                {"team": {"id": t["id"]}, "statistics": [
                    {"type": "Passes %", "value": "101%"}]}
                for t in m["teams"].values()]
        self.mutate(add)
        with self.assertRaisesRegex(ValueError, "Invalid passAccuracy"):
            build_archive(self.raw, self.archive)
        def add_xg(d):
            for t in d["response"][0]["statistics"]:
                t["statistics"] = [{"type": "expected_goals", "value": "-1.0"}]
        self.mutate(add_xg)
        with self.assertRaisesRegex(ValueError, "Invalid expectedGoals"):
            build_archive(self.raw, self.archive)

    def test_individual_parsing_keeps_explicit_zero_counts_and_nulls(self):
        row = {"player": {"id": 10, "name": "Jugador"},
               "statistics": [{"games": {"minutes": 90, "rating": "7.3", "position": "M"},
                               "passes": {"total": 25, "accuracy": "23"},
                               "duels": {"total": 5, "won": 0},
                               "cards": {"yellow": 0, "red": None}}]}
        result = individual_record(row, 1)
        self.assertEqual(result["metrics"]["accuratePasses"], 23)
        self.assertEqual(result["metrics"]["rating"], 7.3)
        self.assertEqual(result["metrics"]["duelsWon"], 0)
        self.assertIsNone(result["metrics"]["red"])
        self.assertIsNone(result["metrics"]["interceptions"])
        row["statistics"][0]["passes"]["accuracy"] = "26"
        with self.assertRaisesRegex(ValueError, "Invalid accurate passes"):
            individual_record(row, 1)
        row["statistics"][0]["passes"]["accuracy"] = "23"
        row["statistics"][0]["games"]["rating"] = "11"
        with self.assertRaisesRegex(ValueError, "Invalid rating"):
            individual_record(row, 1)

    def test_rival_unmatched_stats_remain_separate(self):
        fixture = json.loads(next(iter(self.raw.values())))["response"][0]
        lineups = {l["team"]["id"]:l for l in fixture["lineups"]}
        tid = next(t for t in lineups if t != 2994)
        row = {"player":{"id":999999,"name":"Otro ID"},
               "statistics":[{"games":{"minutes":90,"rating":"7","position":"D"}}]}
        block = individual_blocks({tid:{"players":[row]}}, lineups, [], {}, 1)
        self.assertEqual(block[str(tid)]["players"], {})
        self.assertEqual(block[str(tid)]["unmatched"][0]["sourceStatsId"],999999)

    def test_historical_venue_preserves_reported_ground_and_city(self):
        self.mutate(lambda d:d["response"][0]["fixture"].update(
            venue={"id":342,"name":"Estadio Santa Laura-Universidad SEK","city":"Santiago de Chile"}))
        result=build_archive(self.raw,self.archive)
        self.assertEqual([m["venue"] for m in result["matches"] if m["venue"]["name"]],
                         [{"id":342,"name":"Estadio Santa Laura-Universidad SEK","city":"Santiago de Chile"}])
        self.assertEqual(historical_venue({}),{"id":None,"name":None,"city":None})
        self.assertEqual(historical_venue({"venue":{"id":None,"name":"  ","city":"Santiago"}}),
                         {"id":None,"name":None,"city":"Santiago"})
        with self.assertRaisesRegex(ValueError,"Invalid venue"):
            historical_venue({"venue":{"id":-1,"name":"Estadio"}})
