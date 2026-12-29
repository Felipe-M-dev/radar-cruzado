"""Automatic editorial preparation tests; all sources and dates are synthetic."""
import copy
import datetime as dt
import json
import pathlib
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from auto_market_proposal import (Verifier, canonical, make_plan, markdown,
                                  source_host, title_claim, verify_press)
from apply_editorial import apply_proposal
from ingest import candidate

UTC = dt.timezone.utc
NOW = dt.datetime(2026, 12, 27, 1, tzinfo=UTC)
AT = NOW - dt.timedelta(minutes=15)
CLUB_URL = "https://cruzados.cl/news/detail/prueba/"
PRESS_URL = "https://www.cooperativa.cl/noticias/prueba.html"


class AutoMarketTests(unittest.TestCase):
    def setUp(self):
        self.snapshot = json.loads((ROOT / "tests/fixtures/editorial_baseline.json").read_text(encoding="utf-8"))
        self.state = copy.deepcopy(self.snapshot)
        self.state["ingestion"] = {"status": "ok", "last_checked_at": "2026-12-27T00:55:00Z"}
        self.state["news_reviews"] = []
        self.calls = []

    def player(self, pid):
        return next(p for p in self.snapshot["players"] if p["id"] == pid)

    def row(self, title="Vicente Reyes es nuevo jugador de la UC", official=True, url=None):
        return candidate(title, "Cruzados" if official else "Cooperativa", url or
                         (CLUB_URL if official else PRESS_URL), AT, self.snapshot["players"],
                         official, self.snapshot["editorial_at"])

    def plan(self, *rows, verify=True, ledger=None):
        self.state["news"].extend(rows)
        def proof(row, official):
            self.calls.append((row["url"], official))
            return verify
        return make_plan(self.snapshot, self.state, ledger or [], NOW, proof)

    def test_official_proposal_only_changes_isolated_snapshot_after_apply(self):
        before = copy.deepcopy(self.snapshot)
        p, report = self.plan(self.row())
        self.assertEqual(report["eligible"], 1)
        self.assertEqual(p["changes"][0]["status"], "oficial")
        self.assertEqual(self.snapshot, before)
        self.assertIn("aprobación humana pendiente", p["reviewed_by"])
        result, summary = apply_proposal(self.snapshot, p, NOW)
        self.assertEqual(summary["events_added"], 1)
        self.assertEqual(summary["news_added"], 1)
        self.assertEqual(result["needs"], before["needs"])
        self.assertEqual([r["id"] for r in result["players"]], [r["id"] for r in before["players"]])
        self.assertEqual(self.calls, [(CLUB_URL, True)])
        self.assertIn("Fuente original", markdown(p, report))

    def test_press_agreement_remains_nonofficial_and_dedup_id_stable(self):
        self.player("ruiz")["contradiction"] = False
        self.state["players"] = copy.deepcopy(self.snapshot["players"])
        row = self.row("Universidad Católica abrochó el fichaje del volante Pablo Ruiz", False)
        p, _ = self.plan(row)
        self.assertEqual(p["changes"][0]["status"], "acuerdo")
        self.assertEqual(p["changes"][0]["evidence"]["kind"], "reported_agreement")
        second, _ = make_plan(self.snapshot, self.state, [], NOW+dt.timedelta(minutes=1), lambda *_: True)
        self.assertEqual(second["proposal_id"], p["proposal_id"])

    def test_direct_departure_and_renewal(self):
        for title, target, player in [
            ("Cristián Cuevas no continuará en la UC", "salida_oficial", "cuevas"),
            ("Daniel González renueva con la UC", "renovacion_oficial", "gonzalez-d")]:
            self.state["news"] = copy.deepcopy(self.snapshot["news"])
            p, _ = self.plan(self.row(title))
            self.assertEqual(p["changes"][0]["player_id"], player)
            self.assertEqual(p["changes"][0]["status"], target)

    def test_press_cannot_create_official_or_use_aggregator_social(self):
        for row in [self.row(official=False),
                    self.row("Universidad Católica cerró un acuerdo por Ignacio Lago", False,
                             "https://news.google.com/rss/articles/123"),
                    self.row("Universidad Católica cerró un acuerdo por Ignacio Lago", False,
                             "https://x.com/CLMerlo/status/123")]:
            self.state["news"] = copy.deepcopy(self.snapshot["news"])
            self.assertIsNone(self.plan(row)[0])
        self.assertEqual(self.calls, [])

    def test_ambiguity_and_negation_patterns_never_promote(self):
        for title in ["¿Vicente Reyes es nuevo jugador de la UC?",
                      "Vicente Reyes sería nuevo jugador de la UC",
                      "Vicente Reyes es nuevo jugador de la UC si llega a un acuerdo",
                      "Reyes es nuevo jugador de la UC",
                      "Vicente Reyes es nuevo jugador de la UC y Pablo Ruiz renueva",
                      "La UC oficializa a Vicente Reyes pero no firma"]:
            self.assertIsNone(title_claim(title, self.player("reyes"), True))
            self.state["news"] = copy.deepcopy(self.snapshot["news"])
            self.assertIsNone(self.plan(self.row(title))[0])

    def test_existing_and_new_conflicts_block(self):
        self.assertIsNone(self.plan(self.row("Universidad Católica cerró un acuerdo por Pablo Ruiz", False))[0])
        self.state["news"] = copy.deepcopy(self.snapshot["news"])
        self.assertIsNone(self.plan(self.row(), self.row("La UC desmiente un acuerdo por Vicente Reyes", False))[0])
        self.assertEqual(self.calls, [])

    def test_unverified_reviewed_same_or_expired_source_skips(self):
        row = self.row()
        self.assertIsNone(self.plan(row, verify=False)[0])
        self.state["news"] = copy.deepcopy(self.snapshot["news"])
        self.assertIsNone(self.plan(row, ledger=[{"id": row["id"]}])[0])
        self.state["news"] = copy.deepcopy(self.snapshot["news"])
        older = {**row, "published_at": self.snapshot["editorial_at"]}
        self.assertIsNone(self.plan(older)[0])
        self.state["news"] = copy.deepcopy(self.snapshot["news"])
        self.snapshot["news"].append({**self.snapshot["news"][0], "id": "same-source", "url": CLUB_URL})
        self.assertIsNone(self.plan(row)[0])

    def test_sync_and_ingestion_guard(self):
        self.state["editorial_at"] = "2026-12-27T00:00:00Z"
        with self.assertRaisesRegex(ValueError, "cutoff"):
            self.plan(self.row())
        self.state["editorial_at"] = self.snapshot["editorial_at"]
        self.state["players"][0]["status"] = "salida_oficial"
        with self.assertRaisesRegex(ValueError, "roster"):
            self.plan()
        self.state["players"] = copy.deepcopy(self.snapshot["players"])
        self.state["ingestion"]["status"] = "partial"
        self.assertIsNone(self.plan()[0])
        self.state["ingestion"] = {"status": "ok", "last_checked_at": "2026-12-27T00:01:00Z"}
        self.assertIsNone(self.plan()[0])

    def test_press_requires_original_url_title_and_timezone(self):
        row = self.row("Universidad Católica cerró un acuerdo por Ignacio Lago", False)
        def html(title=row["title"], url=PRESS_URL, time="2026-12-26T21:45:00-03:00"):
            return (f'<meta property="og:title" content="{title}">'
                    f'<meta property="og:url" content="{url}">'
                    f'<meta property="article:published_time" content="{time}">').encode()
        self.assertTrue(verify_press(row, html()))
        self.assertFalse(verify_press(row, html(title="Otra noticia")))
        self.assertFalse(verify_press(row, html(url="https://www.cooperativa.cl/otra")))
        self.assertFalse(verify_press(row, html(time="2026-12-27T00:45:00")))
        self.assertFalse(verify_press(row, html(time="2026-12-26T20:45:00-03:00")))
        self.assertEqual(canonical(PRESS_URL+"?utm_source=rss"), canonical(PRESS_URL))
        for u in ["http://cooperativa.cl/prueba", "https://cooperativa.cl@evil.test/",
                  "https://cooperativa.cl:1234/prueba"]:
            self.assertIsNone(source_host(u))

    def test_official_recheck_reads_feed_once_and_exact_news(self):
        feed = {"kind": "wordpress", "source": "Cruzados", "allowed_hosts": ["cruzados.cl"],
                "url": "https://cruzados.cl/wp-json/wp/v2/posts"}
        r = self.row()
        raw = json.dumps([{"date_gmt": r["published_at"][:-1], "link": r["url"],
                           "title": {"rendered": r["title"]}}]).encode()
        reads = []
        def read(url):
            reads.append(url)
            return raw
        v = Verifier(self.snapshot, [feed], NOW, read)
        self.assertTrue(v(r, True))
        self.assertFalse(v({**r, "title": "Otra noticia"}, True))
        self.assertEqual(reads, [feed["url"]])
        denied = Verifier(self.snapshot, [feed], NOW, lambda url: b"invalid")
        self.assertFalse(denied(r, True))

    def test_no_official_return_or_unverified_unknown_profile(self):
        self.player("cuevas")["status"] = "salida_oficial"
        self.state["players"] = copy.deepcopy(self.snapshot["players"])
        self.assertIsNone(self.plan(self.row("Cristián Cuevas es nuevo jugador de la UC"),
                                    self.row("Persona Ejemplo es nuevo jugador de la UC"))[0])


if __name__ == "__main__":
    unittest.main()
