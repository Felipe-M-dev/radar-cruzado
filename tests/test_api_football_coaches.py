import json
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from api_football_backfill import Cache, Client, Invalid, Paused, q, read_response
from api_football_coaches import discover, chosen_rows, photo_rows, fetch_profiles, report


def match(i, year=2024, home=2994, away=10, **changes):
    return {"id": i, "season": year, "home": home, "away": away, "competition": 265,
            "round": "Regular Season - 1", "date": f"{year}-02-01T18:00:00Z",
            "status": {"short": "FT"}, "played": True, "goals": {"home": 2, "away": 1},
            "detail": True, **changes}


def line(team, cid, name):
    return {"team": team, "coach": {"id": cid, "name": name}}


def response(cid, rows=None, **changes):
    rows = [{"id": cid, "name": f"Coach {cid}", "career": []}] if rows is None else rows
    return json.dumps({"get": "coachs", "parameters": {"id": str(cid)}, "errors": [],
                       "results": len(rows), "paging": {"current": 1, "total": 1},
                       "response": rows, **changes}).encode()


class TestCoachCollection(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.archive = self.root / "archive"
        self.cache = Cache(self.root / "cache")

    def write(self, path, data):
        dest = self.archive / path
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(json.dumps(data), encoding="utf-8")

    def fixture_archive(self):
        m1, m2, m3, m4, m5, m6, m7 = [match(i) for i in range(1, 8)]
        m5["detail"] = False
        m6["status"] = {"short": "NS"}
        m7["goals"] = {"home": None, "away": None}
        self.write("index.json", {"seasons": [{"season": 2024}, {"season": 2023}]})
        self.write("seasons/2024.json", {"season": 2024, "fixtures": [m1, m1, m2, m3, m4, m5, m6, m7]})
        self.write("seasons/2023.json", {"season": 2023, "fixtures": [match(2, year=2023), match(8, year=2023)]})
        self.write("details/2024/1.json", {"match": m1, "lineups": [line(2994, 11, "A. Coach"), line(10, 12, "Same name")]})
        self.write("details/2024/2.json", {"match": m2, "lineups": [line(2994, 33, "Conflict")]})
        self.write("details/2024/3.json", {"match": {**m3, "round": "Different"}, "lineups": [line(2994, 33, "Conflict")]})
        self.write("details/2024/4.json", {"match": m4, "lineups": [line(2994, 44, "Ambiguous"), line(10, 44, "Ambiguous")]})
        self.write("details/2023/8.json", {"match": match(8, year=2023),
                   "lineups": [line(2994, 11, "A Coach"), line(10, 13, "Same name")]})

    def test_discovery_deduplicates_and_checks_details(self):
        self.fixture_archive()
        rows, coverage = discover(self.archive)
        self.assertEqual([r["id"] for r in rows], [11, 12, 13])
        self.assertEqual(rows[0]["ucMatches"], 2)
        self.assertEqual(rows[0]["names"], ["A Coach", "A. Coach"])
        self.assertEqual(rows[0]["seasons"], [2024, 2023])
        self.assertEqual(coverage["conflictingFixtures"], 1)
        self.assertEqual(coverage["ambiguousAssignments"], 2)
        self.assertEqual(coverage["assignedTeamMatches"], 4)
        self.assertEqual(coverage["teamMatches"], 10)
        self.assertEqual([r["id"] for r in chosen_rows(rows, "uc")], [11])
        self.assertTrue(all(r["kind"] == "coachs" for r in photo_rows(rows)))

    def test_response_identity_count_errors_and_empty(self):
        query = q("coachs", id=11)
        self.assertEqual(read_response(response(11, []), query)[1]["results"], 0)
        for invalid in (
            response(12), response(11, [{"id": 12, "name": "Other"}]),
            response(11, [{"id": 11, "name": "Coach"}] * 2),
            response(11, errors={"quota": "exhausted"}),
            response(11, [{"id": 11, "name": "Coach", "career": {}}]),
        ):
            with self.assertRaises(Invalid):
                read_response(invalid, query)
        with self.assertRaises(Invalid):
            q("coachs", team=2994)

    def test_fetch_resume_and_report_uses_external_cache(self):
        self.fixture_archive()
        rows, coverage = discover(self.archive)
        seen = []

        def http(query, key):
            cid = int(query.values["id"])
            seen.append(cid)
            return response(cid, [] if cid == 12 else None), {
                "x-ratelimit-requests-remaining": "7000",
                "x-ratelimit-remaining": "290",
                "x-ratelimit-limit": "300"
            }

        def client(limit):
            return Client(self.cache, "dummy", limit, 2, 150, http=http, sleep=lambda _: None, emit=lambda _: None)

        with self.assertRaises(Paused):
            fetch_profiles(self.cache, rows, client(1))
        self.assertEqual(seen, [11])
        fetch_profiles(self.cache, rows, client(10))
        self.assertEqual(seen, [11, 12, 13])
        fetch_profiles(self.cache, rows, client(10))
        self.assertEqual(seen, [11, 12, 13])
        result = report(self.cache, rows, coverage, write=True)
        self.assertEqual([r["profile"] for r in result], ["available", "not-found", "available"])
        self.assertTrue((self.cache.root / "coaches-report.json").is_file())
        self.assertTrue((self.cache.root / "media" / "coaches.html").is_file())
        self.assertFalse((self.cache.root / "media" / "manifest.json").exists())


if __name__ == "__main__":
    unittest.main()
