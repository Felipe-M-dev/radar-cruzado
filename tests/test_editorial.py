"""Synthetic proposals for tests only. These do not assert actual transfers."""
import copy
import datetime as dt
import json
import pathlib
import sys
import tempfile
import unittest
from contextlib import redirect_stdout, redirect_stderr
from io import StringIO
from unittest.mock import patch

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import apply_editorial as editorial

REFERENCE = dt.datetime(2026, 12, 27, 1, tzinfo=dt.timezone.utc)


class TestEditorial(unittest.TestCase):
    def setUp(self):
        self.snapshot = json.loads((ROOT / "tests/fixtures/editorial_baseline.json").read_text(encoding="utf-8"))
        self.proposal = {
            "proposal_id": "synthetic-test",
            "expected_editorial_at": self.snapshot["editorial_at"],
            "reviewed_at": "2026-12-27T00:00:00Z",
            "reviewed_by": "Synthetic test fixture",
            "changes": [{
                "player_id": "reyes", "expected_status": "acuerdo", "status": "oficial",
                "contradiction": False, "note": "Synthetic fixture; not an actual signing",
                "evidence": {
                    "kind": "official_announcement", "source": "Cruzados", "reporter": "Synthetic fixture",
                    "url": "https://cruzados.cl/news/detail/prueba-sintetica/",
                    "published_at": "2026-12-26T23:30:00Z",
                    "title": "Synthetic announcement", "summary": "Simulated evidence for unit testing only"
                }
            }]
        }
        self.change = self.proposal["changes"][0]

    def apply(self):
        return editorial.apply_proposal(self.snapshot, self.proposal, REFERENCE)

    def test_official_adds_event_and_preserves_history_and_roles(self):
        before = copy.deepcopy(self.snapshot)
        result, summary = self.apply()
        self.assertEqual(self.snapshot, before)
        p = next(p for p in result["players"] if p["id"] == "reyes")
        old = next(p for p in before["players"] if p["id"] == "reyes")
        self.assertEqual(p["status"], "oficial")
        self.assertEqual(p["roles"], old["roles"])
        self.assertEqual(p["ranks"], old["ranks"])
        self.assertEqual(result["events"][:-1], before["events"])
        self.assertEqual(result["news"][:-1], before["news"])
        self.assertEqual(summary["events_added"], 1)
        self.assertEqual(summary["news_added"], 1)
        self.assertEqual(result["news"][-1]["signal"], "oficial")
        self.assertEqual(result["editorial_at"], self.proposal["reviewed_at"])

    def test_official_from_press_or_generic_page_rejected(self):
        for url in ["https://example.com/article", "https://cruzados.cl/",
                    "https://cruzados.cl/primer-equipo/", "https://cruzados.cl/news/detail/category/",
                    "https://cruzados.cl.evil.example/news/detail/test/",
                    "https://x.com/Other/status/123"]:
            with self.subTest(url=url):
                self.change["evidence"]["url"] = url
                with self.assertRaisesRegex(ValueError, "specific Cruzados"):
                    self.apply()

    def test_official_social_link(self):
        self.change["evidence"]["url"] = "https://x.com/Cruzados/status/123456789"
        self.assertEqual(self.apply()[1]["changes"][0]["to"], "oficial")

    def instagram_evidence(self):
        self.change["evidence"].update(
            url="https://www.instagram.com/reel/Synthetic_test/",
            source="Cruzados", reporter="@cruzados_oficial",
            published_at="2026-12-26T23:30:00Z",
            instagram_review={"account": "cruzados_oficial", "method": "human_visual",
                              "observed_at": "2026-12-26T23:30:00Z", "time_basis": "observed"})

    def test_instagram_manual_attestation_and_unknown_publication_time(self):
        self.instagram_evidence()
        result, summary = self.apply()
        self.assertEqual(summary["changes"][0]["to"], "oficial")
        self.assertIn("hora exacta de publicación no comprobada", result["news"][-1]["summary"])
        self.assertEqual(result["news"][-1]["published_at"], "2026-12-26T23:30:00Z")
        # Instagram remains outside the direct automatic link validator.
        self.assertFalse(editorial.is_official_link(self.change["evidence"]["url"]))

    def test_instagram_shortcode_without_explicit_review_rejected(self):
        self.instagram_evidence()
        self.change["evidence"].pop("instagram_review")
        with self.assertRaisesRegex(ValueError, "specific Cruzados"):
            self.apply()

    def test_instagram_mismatched_identity_link_or_dates_rejected(self):
        for field, value in [
            ("url", "https://www.instagram.com/cruzados_oficial/"),
            ("url", "https://instagram.com.evil.example/reel/Synthetic_test/"),
            ("url", "https://www.instagram.com/reel/Synthetic_test/?tracking=1"),
            ("reporter", "@another_account"),
        ]:
            self.instagram_evidence()
            self.change["evidence"][field] = value
            with self.subTest(field=field, value=value), self.assertRaises(ValueError):
                self.apply()
        for field, value in [
            ("account", "another_account"), ("method", "automatic"),
            ("observed_at", "2026-12-27T01:00:00Z"),
            ("observed_at", "2026-12-26T23:45:00Z"),
            ("time_basis", "guessed"),
        ]:
            self.instagram_evidence()
            self.change["evidence"]["instagram_review"][field] = value
            with self.subTest(field=field, value=value), self.assertRaises(ValueError):
                self.apply()
        self.instagram_evidence()
        self.change["evidence"]["instagram_review"]["time_basis"] = "published"
        result, _ = self.apply()
        self.assertNotIn("hora exacta de publicación no comprobada", result["news"][-1]["summary"])

    def test_wrong_evidence_type_rejected(self):
        self.change["evidence"]["kind"] = "reported_agreement"
        with self.assertRaisesRegex(ValueError, "Evidence kind"):
            self.apply()

    def test_stale_snapshot_rejected(self):
        self.proposal["expected_editorial_at"] = "2026-12-25T00:00:00Z"
        with self.assertRaisesRegex(ValueError, "Stale editorial"):
            self.apply()

    def test_stale_player_rejected(self):
        self.change["expected_status"] = "rumor"
        with self.assertRaisesRegex(ValueError, "Stale player status"):
            self.apply()

    def test_date_guard(self):
        for when in ["2026-12-26T23:00:00Z", "2027-01-01T00:00:00Z"]:
            self.proposal["reviewed_at"] = when
            with self.assertRaisesRegex(ValueError, "Review date"):
                self.apply()
        self.proposal["reviewed_at"] = "2026-12-27T00:00:00Z"
        self.change["evidence"]["published_at"] = "2026-12-27T00:01:00Z"
        with self.assertRaisesRegex(ValueError, "Evidence publication"):
            self.apply()

    def test_noop_and_duplicate_rejected(self):
        self.change.update(status="acuerdo")
        self.change["evidence"]["kind"] = "reported_agreement"
        with self.assertRaisesRegex(ValueError, "No material"):
            self.apply()
        self.change.update(status="oficial")
        self.change["evidence"]["kind"] = "official_announcement"
        self.proposal["changes"].append(copy.deepcopy(self.change))
        with self.assertRaisesRegex(ValueError, "duplicate player"):
            self.apply()

    def test_contradiction_change_and_official_guard(self):
        self.change.update(player_id="ruiz", expected_status="negociacion", status="negociacion", contradiction=False)
        self.change["evidence"]["kind"] = "reported_negotiation"
        self.assertEqual(self.apply()[1]["changes"][0]["from"], "negociacion")
        self.change.update(status="oficial", contradiction=True)
        self.change["evidence"]["kind"] = "official_announcement"
        with self.assertRaisesRegex(ValueError, "official state"):
            self.apply()

    def test_confirmed_not_downgraded_to_transfer_rumor(self):
        self.change.update(player_id="pavez", expected_status="oficial", status="rumor")
        self.change["evidence"]["kind"] = "reported_rumor"
        with self.assertRaisesRegex(ValueError, "Cannot downgrade"):
            self.apply()

    def test_new_player_is_only_a_rumor(self):
        self.change.update(player_id="synthetic-new", expected_status=None, status="rumor",
                           new_player={"name":"Synthetic Player", "roles":["ED"], "ranks":{"ED":80},
                                       "nationality":"CL", "age_group":"", "aliases":["Synthetic Player"]})
        self.change["evidence"]["kind"] = "reported_rumor"
        self.change["evidence"]["url"] = "https://example.com/synthetic-test"
        result, summary = self.apply()
        self.assertEqual(len(result["players"]), len(self.snapshot["players"])+1)
        self.assertEqual(result["players"][-1]["status"], "rumor")
        self.assertIsNone(summary["changes"][0]["from"])

    def test_group_shared_source_and_update_needs(self):
        other = copy.deepcopy(self.change)
        other.update(player_id="metilli")
        self.proposal["changes"].append(other)
        self.proposal["needs"] = [{"role":"CD","note":"Synthetic need"}]
        result, summary = self.apply()
        self.assertEqual(summary["news_added"], 1)
        self.assertEqual(summary["events_added"], 2)
        self.assertTrue(summary["needs_changed"])
        self.assertEqual(result["news"][-1]["player_ids"], ["reyes","metilli"])

    def test_live_snapshot_and_duplicate_identity(self):
        self.assertTrue(editorial.validate_snapshot(json.loads((ROOT / "data/editorial.json").read_text(encoding="utf-8"))))
        self.snapshot["players"].append(copy.deepcopy(self.snapshot["players"][0]))
        with self.assertRaisesRegex(ValueError, "Duplicate players"):
            editorial.validate_snapshot(self.snapshot)

    def test_cli_preview_and_apply_in_temporary_project(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp)
            (path / "data").mkdir()
            (path / "public").mkdir()
            before = editorial.formatted(self.snapshot)
            (path / "data/editorial.json").write_text(before, encoding="utf-8")
            proposal = path / "proposal.json"
            proposal.write_text(editorial.formatted(self.proposal), encoding="utf-8")
            real_apply = editorial.apply_proposal
            with patch.object(editorial, "ROOT", path), patch.object(
                editorial, "apply_proposal", side_effect=lambda s, p: real_apply(s, p, REFERENCE)
            ), redirect_stdout(StringIO()), redirect_stderr(StringIO()):
                with patch.object(sys, "argv", ["apply_editorial", "--proposal", str(proposal)]):
                    self.assertEqual(editorial.main(), 0)
                    self.assertEqual((path / "data/editorial.json").read_text(encoding="utf-8"), before)
                with patch.object(sys, "argv", ["apply_editorial", "--proposal", str(proposal), "--apply"]):
                    self.assertEqual(editorial.main(), 0)
                    self.assertTrue((path / "data/editorial_proposals/synthetic-test.json").exists())
                    updated = json.loads((path / "data/editorial.json").read_text(encoding="utf-8"))
                    self.assertEqual((path / "public/snapshot.js").read_text(encoding="utf-8"), editorial.render_snapshot(updated))
                    self.assertEqual(editorial.main(), 1)


if __name__ == "__main__":
    unittest.main()
