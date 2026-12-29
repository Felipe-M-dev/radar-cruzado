import datetime as dt
import json
import pathlib
import sqlite3
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from ingest import parse_rss, parse_wordpress, signal

REFERENCE = dt.datetime(2026, 12, 26, 23, tzinfo=dt.timezone.utc)
WP = {"kind": "wordpress", "source": "Cruzados", "allowed_hosts": ["cruzados.cl", "www.cruzados.cl"]}


class TestData(unittest.TestCase):
    def setUp(self):
        self.data = json.loads((ROOT / "tests/fixtures/editorial_baseline.json").read_text(encoding="utf-8"))

    def test_migrations(self):
        # The seed migration is immutable. Editorial updates may add rows
        # later and must not force edits to already-deployed migrations.
        db = sqlite3.connect(":memory:")
        for migration in sorted((ROOT / "migrations").glob("*.sql")):
            db.executescript(migration.read_text(encoding="utf-8"))
        self.assertEqual(db.execute("SELECT COUNT(*) FROM players").fetchone()[0], 36)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM news").fetchone()[0], 9)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM player_events").fetchone()[0], 39)
        self.assertEqual(db.execute(
            "SELECT count(*) FROM player_events e LEFT JOIN players p ON p.id=e.player_id WHERE p.id IS NULL"
        ).fetchone()[0], 0)
        db.close()

    def test_unique(self):
        live = json.loads((ROOT / "data/editorial.json").read_text(encoding="utf-8"))
        for key in ("players", "events", "news"):
            self.assertEqual(len({x["id"] for x in live[key]}), len(live[key]))
        player_ids = {p["id"] for p in live["players"]}
        self.assertTrue(all(e["player_id"] in player_ids for e in live["events"]))

    def test_rss_dedup(self):
        item = "<item><title>La UC cierra acuerdo por Vicente Reyes - Cooperativa</title><link>https://news.google.com/rss/articles/test</link><pubDate>Sat, 26 Dec 2026 19:09:00 GMT</pubDate><source>Cooperativa</source></item>"
        xml = ("<rss><channel>" + item + item + "</channel></rss>").encode()
        out = parse_rss(xml, {"kind": "aggregator"}, self.data["players"], REFERENCE)
        self.assertEqual(len(out), 1)
        self.assertEqual(out[0]["player_ids"], ["reyes"])
        self.assertEqual(out[0]["origin"], "feed")
        self.assertEqual(out[0]["signal"], "acuerdo")

    def test_rss_market_phrasing_and_source_filter(self):
        def item(title, source="RedGol"):
            return f"<item><title>{title}</title><link>https://news.google.com/rss/articles/test</link><pubDate>Sat, 26 Dec 2026 19:09:00 GMT</pubDate><source>{source}</source></item>"
        titles = ["La UC abrocha a Vicente Reyes", "César Luis Merlo: Pablo Ruiz no llegará a la UC", "Cruzados sondea a un delantero"]
        xml = ("<rss><channel>" + "".join(item(t) for t in titles) +
               item(titles[0], "Fake Blog") + item("Otro club abrocha un delantero") +
               "</channel></rss>").encode()
        rows = parse_rss(xml, {"kind": "aggregator"}, self.data["players"], REFERENCE)
        self.assertEqual({r["title"] for r in rows}, set(titles))
        self.assertTrue(all(r["origin"] == "feed" for r in rows))
        self.assertTrue(all(r["signal"] != "oficial" for r in rows))

    def test_rss_does_not_confirm(self):
        self.assertNotEqual(signal("La UC oficializa a un jugador"), "oficial")
        self.assertEqual(signal("La UC oficializa a un jugador"), "")

    def test_bad_date_and_nontrusted(self):
        item = "<item><title>La UC oferta por Pablo Ruiz</title><link>https://example.com</link><pubDate>invalid</pubDate><source>Fake Blog</source></item>"
        self.assertEqual(parse_rss(
            ("<rss><channel>" + item + "</channel></rss>").encode(),
            {"kind": "aggregator"}, self.data["players"], REFERENCE
        ), [])

    def test_wordpress_metadata_and_dedup(self):
        post = {
            "id": 1,
            "date_gmt": "2026-12-26T18:45:00",
            "link": "https://cruzados.cl/news/detail/refuerzo-prueba/",
            "title": {"rendered": "Cruzados anuncia la contrataci&oacute;n de <b>Luis Pavez</b>"},
        }
        rows = parse_wordpress(json.dumps([post, post]).encode(), WP, self.data["players"], REFERENCE)
        self.assertEqual(len(rows), 1)
        row = rows[0]
        self.assertEqual(row["title"], "Cruzados anuncia la contratación de Luis Pavez")
        self.assertEqual(row["published_at"], "2026-12-26T18:45:00Z")
        self.assertEqual(row["player_ids"], ["pavez"])
        self.assertEqual(row["source"], "Cruzados")
        self.assertEqual(row["url"], post["link"])
        self.assertEqual(row["origin"], "feed")
        self.assertEqual(row["signal"], "")

    def test_wordpress_rejects_nonofficial_links_and_invalid_dates(self):
        base = {
            "id": 2, "date_gmt": "2026-12-26T19:00:00",
            "link": "https://cruzados.cl.evil.example/post",
            "title": {"rendered": "Cruzados anuncia un refuerzo"},
        }
        invalid_date = {**base, "link": "https://cruzados.cl/news/detail/invalid/", "date_gmt": None}
        stale = {**base, "link": "https://cruzados.cl/news/detail/old/", "date_gmt": "2026-11-01T19:00:00"}
        unrelated = {**base, "link": "https://cruzados.cl/news/detail/abonos/", "title": {"rendered": "Abonos 2027"}}
        self.assertEqual(parse_wordpress(
            json.dumps([base, invalid_date, stale, unrelated]).encode(),
            WP, self.data["players"], REFERENCE
        ), [])

    def test_wordpress_rejects_error_object(self):
        with self.assertRaises(ValueError):
            parse_wordpress(b'{"code":"rest_error"}', WP, self.data["players"], REFERENCE)

    def test_duplicate_across_source_formats(self):
        post = {
            "date_gmt": "2026-12-26T19:00:00",
            "link": "https://cruzados.cl/post/",
            "title": {"rendered": "Cruzados anuncia refuerzo Luis Pavez"},
        }
        rss = "<rss><channel><item><title>Cruzados anuncia refuerzo Luis Pavez - Cruzados</title><link>https://news.google.com/rss/articles/example</link><pubDate>Sat, 26 Dec 2026 19:00:00 GMT</pubDate><source>Cruzados</source></item></channel></rss>"
        direct = parse_wordpress(json.dumps([post]).encode(), WP, self.data["players"], REFERENCE)[0]
        aggregated = parse_rss(rss.encode(), {"kind": "aggregator"}, self.data["players"], REFERENCE)[0]
        self.assertEqual(direct["id"], aggregated["id"])
        rows = {}
        for story in (direct, aggregated):
            rows.setdefault(story["id"], story)
        self.assertEqual(rows[direct["id"]]["url"], post["link"])


if __name__ == "__main__":
    unittest.main()
