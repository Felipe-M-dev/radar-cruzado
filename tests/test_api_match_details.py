import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from import_api_match_details import build_archive, read_archive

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
