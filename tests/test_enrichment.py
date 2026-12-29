"""Synthetic source metadata and historical reclassification regression tests."""
import datetime as dt
import json
import pathlib
import sys
import tempfile
import copy
import unittest
from unittest.mock import patch
import contextlib
import io

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from ingest import candidate, parse_wordpress, reclassify_backlog
import ingest
from market import VERSION

DATE = "2026-12-27T00:00:00Z"
OLD = "2026-12-26T22:00:00Z"
WP = {"kind": "wordpress", "source": "Cruzados", "allowed_hosts": ["cruzados.cl"]}


class TestEnrichment(unittest.TestCase):
    def setUp(self):
        self.editorial = json.loads((ROOT / "tests/fixtures/editorial_baseline.json").read_text(encoding="utf-8"))
        self.players = self.editorial["players"]

    def article(self, title="Cruzados anuncia un refuerzo", **fields):
        data = {"date_gmt": DATE[:-1], "link": "https://cruzados.cl/prueba",
                "title": {"rendered": title}, **fields}
        rows = parse_wordpress(json.dumps([data]).encode(), WP, self.players,
                               dt.datetime.fromisoformat(DATE.replace("Z", "+00:00")),
                               editorial_at=self.editorial["editorial_at"])
        self.assertEqual(len(rows), 1)
        return rows[0]

    def test_official_excerpt_suggests_name_only(self):
        excerpt = "<p>En un caso de prueba, Vicente Reyes es mencionado en el extracto.</p>"
        row = self.article(excerpt={"rendered": excerpt}, slug="cruzados-anuncia-un-refuerzo")
        a = row["assessment"]
        self.assertEqual(a["version"], VERSION)
        self.assertEqual(a["priority"], "metadata_review")
        self.assertEqual(a["match_methods"], {"reyes": "official_excerpt"})
        self.assertEqual(a["metadata_fields"], ["excerpt"])
        self.assertEqual(row["player_ids"], ["reyes"])
        self.assertEqual(row["signal"], "")
        self.assertNotIn(excerpt, json.dumps(row))
        self.assertNotIn("En un caso de prueba", json.dumps(row))
        self.assertEqual(next(p for p in self.players if p["id"] == "reyes")["status"], "acuerdo")

    def test_slug_identification_requires_full_name(self):
        row = self.article(slug="nuevo-refuerzo-pablo-ruiz")
        self.assertEqual(row["assessment"]["match_methods"], {"ruiz": "official_slug"})
        self.assertEqual(row["assessment"]["priority"], "metadata_review")
        row = self.article(slug="nuevo-refuerzo-metilli")
        self.assertEqual(row["player_ids"], [])
        self.assertEqual(row["assessment"]["metadata_fields"], [])

    def test_named_title_not_overridden_by_unrelated_excerpt(self):
        row = self.article("Cruzados anuncia a Vicente Reyes como nuevo refuerzo",
                           excerpt={"rendered": "También se menciona a Pablo Ruiz."},
                           slug="pablo-ruiz")
        self.assertEqual(row["player_ids"], ["reyes"])
        self.assertEqual(row["assessment"]["match_methods"], {"reyes": "full"})
        self.assertEqual(row["assessment"]["metadata_fields"], [])
        self.assertEqual(row["assessment"]["metadata_available"], ["excerpt", "slug"])

    def test_multiple_mentions_remain_ambiguous(self):
        row = self.article(excerpt={"rendered": "Vicente Reyes y Pablo Ruiz aparecen en un extracto de prueba."})
        self.assertCountEqual(row["player_ids"], ["reyes", "ruiz"])
        self.assertEqual(row["assessment"]["priority"], "ambiguous")

    def test_external_metadata_not_used(self):
        row = candidate("La UC anuncia un refuerzo", "Cruzados", "https://example.test/article",
                        dt.datetime.fromisoformat(DATE.replace("Z", "+00:00")), self.players,
                        official_source=True, editorial_at=self.editorial["editorial_at"],
                        excerpt="Vicente Reyes", slug="vicente-reyes")
        self.assertEqual(row["player_ids"], [])
        self.assertEqual(row["assessment"]["source_type"], "press")
        self.assertEqual(row["assessment"]["metadata_available"], [])

    def test_unknown_name_from_excerpt_remains_unregistered(self):
        row = self.article(excerpt={"rendered": "La UC anuncia la contratación de Persona Ejemplo"})
        self.assertEqual(row["player_ids"], [])
        self.assertEqual(row["assessment"]["possible_names"], ["Persona Ejemplo"])
        self.assertEqual(row["assessment"]["priority"], "metadata_review")

    def old_row(self, ident="feed-old"):
        return {"id": ident, "origin": "feed", "title": '"Gracias": Darío Melo deja un mensaje sobre su salida de la UC',
                "source": "En Cancha", "url": "https://news.google.com/rss/articles/example",
                "published_at": OLD, "summary": "Resumen histórico", "player_ids": [], "signal": "",
                "assessment": {"version": 1, "priority": "unlinked"}}

    def test_backlog_preserves_identity_and_reclassifies(self):
        old = self.old_row()
        rows = reclassify_backlog([old], set(), self.editorial)
        self.assertEqual(len(rows), 1)
        row = rows[0]
        for key in ("id", "origin", "source", "title", "url", "published_at", "summary"):
            self.assertEqual(row[key], old[key])
        self.assertEqual(row["assessment"]["priority"], "before_cutoff")
        self.assertEqual(row["assessment"]["possible_names"], ["Darío Melo"])
        self.assertEqual(row["assessment"]["version"], VERSION)
        self.assertEqual(row["player_ids"], [])
        self.assertEqual(reclassify_backlog(rows, set(), self.editorial), [])

    def test_backlog_ignores_editorial_fresh_and_newer(self):
        rows = [self.old_row("fresh"),
                {**self.old_row("editorial"), "origin": "editorial"},
                {**self.old_row("future"), "assessment": {"version": VERSION+1}},
                {**self.old_row("legacy"), "assessment": None}]
        result = reclassify_backlog(rows, {"fresh"}, self.editorial)
        self.assertEqual([x["id"] for x in result], ["legacy"])

    def test_backlog_limit_and_dedup(self):
        rows = [self.old_row("a"), self.old_row("a"), self.old_row("b"), self.old_row("c")]
        self.assertEqual([x["id"] for x in reclassify_backlog(rows, set(), self.editorial, limit=2)], ["a", "b"])


    def test_main_collects_and_reclassifies_without_republishing_old_rows(self):
        self.check_main_with_snapshot(self.editorial, "metadata_review")

    def test_main_after_editorial_cut_advances_classifies_same_article_as_historical(self):
        newer = copy.deepcopy(self.editorial)
        newer["editorial_at"] = "2026-12-29T20:44:49Z"
        self.check_main_with_snapshot(newer, "before_cutoff")

    def check_main_with_snapshot(self, snapshot, expected_new_priority):
        # Ingest.main reads data/editorial.json from ROOT; isolate it from the
        # real repository so future approved proposals cannot alter the fixture.
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        isolated = pathlib.Path(temp.name)
        (isolated / "data").mkdir()
        (isolated / "data/editorial.json").write_text(json.dumps(snapshot), encoding="utf-8")
        (isolated / "data/feeds.json").write_text(json.dumps([
            {"name": "Synthetic WordPress", "url": "https://cruzados.cl/wp-json/wp/v2/posts", **WP},
            {"name": "Synthetic RSS", "url": "https://example.test/rss", "kind": "aggregator"}
        ]), encoding="utf-8")
        wp_post = {
            "date_gmt": DATE[:-1], "link": "https://cruzados.cl/prueba",
            "title": {"rendered": "Cruzados anuncia un refuerzo"},
            "excerpt": {"rendered": "Vicente Reyes aparece en un extracto de prueba."},
            "slug": "cruzados-anuncia-un-refuerzo"
        }
        writes = []
        def mock_request(url, payload=None, token=None):
            if payload is not None:
                writes.append((url, payload))
                return b'{"accepted":1}'
            if url.endswith("/api/state"):
                return json.dumps({"news":[self.old_row()]}).encode()
            if "wp-json" in url:
                return json.dumps([wp_post]).encode()
            return b"<rss><channel></channel></rss>"
        with patch.object(ingest, "ROOT", isolated), \
             patch.object(ingest, "request", side_effect=mock_request), \
             patch.object(ingest, "now", return_value=dt.datetime.fromisoformat(DATE.replace("Z", "+00:00"))), \
             patch.object(sys, "argv", ["ingest.py"]), \
             patch.dict("os.environ", {"RADAR_URL":"https://example.test", "INGEST_TOKEN":"test-only"}), \
             contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(ingest.main(), 0)
        self.assertTrue(all(u.endswith("/api/ingest") for u,_ in writes))
        rows = [row for _, payload in writes for row in payload["news"]]
        self.assertEqual(len(rows), 2)
        old = next(r for r in rows if r["id"] == "feed-old")
        fresh = next(r for r in rows if r["id"] != "feed-old")
        self.assertEqual(old["assessment"]["priority"], "before_cutoff")
        self.assertEqual(fresh["assessment"]["priority"], expected_new_priority)
        self.assertEqual(fresh["assessment"]["metadata_fields"], ["excerpt"])
        meta = writes[-1][1]["ingestion"]
        self.assertEqual({k:meta[k] for k in ("count","enriched","reclassified","backlog_status","assessment_version")},
                         {"count":1,"enriched":1,"reclassified":1,"backlog_status":"ok","assessment_version":VERSION})


if __name__ == "__main__":
    unittest.main()
