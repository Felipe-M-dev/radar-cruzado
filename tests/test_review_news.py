import copy
import json
import pathlib
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from review_news import prepare_review, validate_reviews


class NewsReviewTests(unittest.TestCase):
    def setUp(self):
        self.id = "feed-" + "a" * 32
        self.state = {"players": [{"status": "acuerdo"}], "events": [],
                      "editorial_at": "2026-12-26T23:00:00Z", "news": [
                          {"id": self.id, "title": "Titular", "source": "RedGol",
                           "published_at": "2026-12-27T12:00:00Z", "origin": "feed"}]}
        self.at = "2026-12-27T13:00:00Z"

    def prepare(self, ledger=None, **kw):
        params = dict(story_id=self.id, decision="sin_cambio", url="https://example.test/articulo",
                      note="Revisada sin cambio", reviewed_at=self.at)
        params.update(kw)
        return prepare_review(ledger or [], self.state, **params)

    def test_review_preserves_player_snapshot_and_feed(self):
        before = copy.deepcopy(self.state)
        ledger, review = self.prepare()
        self.assertEqual(self.state, before)
        self.assertEqual(ledger, [review])
        self.assertEqual(review["decision"], "sin_cambio")
        self.assertTrue(validate_reviews(ledger))

    def test_duplicate_and_invalid_review_rejected(self):
        ledger, _ = self.prepare()
        for changes in [{"decision": "oficial"}, {"url": "https://news.google.com/rss/articles/abc"},
                        {"url": "https://x.com/CLMerlo"}, {"reviewed_at": "2026-12-25T12:00:00Z"},
                        {"story_id": "feed-unknown"}, {"note": ""}]:
            with self.assertRaises(ValueError):
                self.prepare(**changes)
        with self.assertRaises(ValueError):
            self.prepare(ledger)
        with self.assertRaises(ValueError):
            validate_reviews(ledger + ledger)

    def test_repository_ledger_valid(self):
        self.assertTrue(validate_reviews(json.loads((ROOT / "data/news_reviews.json").read_text(encoding="utf-8"))))
