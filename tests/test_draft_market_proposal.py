import copy
import json
import pathlib
import sys
import unittest
ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from draft_market_proposal import draft
from apply_editorial import apply_proposal


class DraftMarketProposalTests(unittest.TestCase):
    def setUp(self):
        self.snapshot = json.loads((ROOT / "data/editorial.json").read_text(encoding="utf-8"))
        self.player = next(p for p in self.snapshot["players"] if p["status"] == "acuerdo")
        self.state = copy.deepcopy(self.snapshot)
        self.state["news"] = [{"id": "feed-test", "origin": "feed", "player_ids": [self.player["id"]],
                               "published_at": "2026-12-30T10:00:00Z"}]

    def prepare(self, **kw):
        args = dict(story_id="feed-test", player_id=self.player["id"], status="oficial",
                    reviewer="Editorial", reviewed_at="2026-12-30T11:00:00Z")
        return draft(self.snapshot, self.state, **(args | kw))

    def test_draft_is_incomplete_and_cannot_be_applied(self):
        before = copy.deepcopy(self.snapshot)
        result = self.prepare()
        self.assertEqual(result["changes"][0]["expected_status"], "acuerdo")
        self.assertEqual(result["changes"][0]["evidence"]["url"], "")
        self.assertEqual(before, self.snapshot)
        with self.assertRaises(ValueError):
            apply_proposal(self.snapshot, result)

    def test_rejects_stale_state_unknown_identity_and_same_status(self):
        for kw in [{"status": "acuerdo"}, {"player_id": "not-found"}, {"story_id": "wrong"}]:
            with self.assertRaises(ValueError):
                self.prepare(**kw)
        self.state["editorial_at"] = "2026-12-30T10:30:00Z"
        with self.assertRaises(ValueError):
            self.prepare()
