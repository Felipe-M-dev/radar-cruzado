import json
from pathlib import Path
import sys
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from api_football_backfill import Invalid
from build_historical_coaches import aliases_for, read_bundle, normalized_profile
from test_api_football_coaches import response


class TestBuildHistoricalCoaches(unittest.TestCase):
    def test_aliases_only_explicit_and_verified(self):
        garnero = {"name": "D. Garnero", "firstname": "Daniel Óscar", "lastname": "Garnero",
                   "career": [{"team": {"id": 2994}}]}
        duplicate = {"name": "Daniel Garnero", "career": [{"team": {"id": 2994}}]}
        sierra = {"name": "J. Sierra", "firstname": "Jose Luis", "lastname": "Sierra Pando",
                  "birth": {"date": "1968-12-05"}, "nationality": "Chile"}
        profiles = {647: garnero, 25821: duplicate, 1167: sierra, 23569: dict(sierra), 123: dict(sierra)}
        self.assertEqual(aliases_for(profiles), {25821: 647, 23569: 1167})
        with self.assertRaises(Invalid):
            aliases_for({**profiles, 25821: {**duplicate, "name": "Otro Daniel"}})

    def test_bundle_rejects_extra_paths_and_wrong_id(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "coaches.zip"
            manifest = {"schemaVersion": 1, "coaches": [{"id": 5, "profile": "available", "photo": {"state": "pending"}}]}
            def bundle(raw, extra=False):
                with zipfile.ZipFile(p, "w") as z:
                    z.writestr("raw/coachs/id-5.json", raw)
                    z.writestr("coaches-report.json", json.dumps(manifest))
                    if extra:
                        z.writestr("../outside", "bad")
            bundle(response(5))
            profiles, media = read_bundle(p, {5})
            self.assertEqual(set(profiles), {5})
            self.assertEqual(media, {})
            bundle(response(6))
            with self.assertRaises(Invalid):
                read_bundle(p, {5})
            bundle(response(5), extra=True)
            with self.assertRaises(Invalid):
                read_bundle(p, {5})

    def test_profile_normalization_does_not_invent_dates(self):
        p = normalized_profile({"name": "DT", "birth": {"date": "1980-99-99"}, "career": [
            {"team": {"id": 2, "name": "Club"}, "start": "2024-05-01", "end": None},
            {"team": {"id": 2, "name": "Club"}, "start": "2024-05-01", "end": "2023-05-01"},
            {"team": {"id": 0, "name": "Unknown"}}
        ]}, 4)
        self.assertEqual(p["birth"]["date"], None)
        self.assertEqual(len(p["career"]), 1)
        self.assertIsNone(p["career"][0]["end"])
        self.assertEqual(p["career"][0]["sourceId"], 4)


if __name__ == "__main__":
    unittest.main()
