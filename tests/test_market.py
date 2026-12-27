"""Synthetic classification cases: these are fixtures, not actual news."""
import datetime as dt
import json
import pathlib
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from market import assess, classify
from ingest import candidate, match_players, parse_rss, parse_wordpress

CURRENT = "2026-12-26T23:00:00Z"
NEW = "2026-12-27T00:00:00Z"
OLD = "2026-12-26T22:55:00Z"


class TestMarket(unittest.TestCase):
    def setUp(self):
        self.players = json.loads((ROOT / "tests/fixtures/editorial_baseline.json").read_text(encoding="utf-8"))["players"]
        self.by_id = {p["id"]: p for p in self.players}

    def test_negation_and_offer(self):
        self.assertEqual(classify("La UC no tiene acuerdo por Pablo Ruiz"), "acuerdo_negado")
        self.assertEqual(classify("Colón rechaza la oferta de la UC"), "negociacion")
        self.assertEqual(classify("La UC no descarta a Pablo Ruiz"), "rumor")
        self.assertEqual(classify("¿La UC llegó a un acuerdo?"), "rumor")

    def test_negation_does_not_promote_or_conflict_with_pending_signature(self):
        p = self.by_id["reyes"]
        self.assertEqual(assess("La UC no tiene acuerdo por Vicente Reyes", [p], NEW)["priority"], "possible_conflict")
        self.assertEqual(assess("Vicente Reyes aún no firma con la UC", [p], NEW)["priority"], "unclear")
        self.assertEqual(classify("La UC podría oficializar a Vicente Reyes"), "rumor")
        self.assertEqual(assess("La UC no tiene acuerdo por Pablo Ruiz", [self.by_id["ruiz"]], NEW)["priority"], "unclear")

    def test_renewal_and_exit(self):
        self.assertEqual(classify("La UC quiere retener a Daniel González"), "renovacion_pendiente")
        self.assertEqual(classify("Daniel González renueva con la UC"), "renovacion_oficial")
        self.assertEqual(classify("Cristián Cuevas deja la Católica"), "salida_reportada")

    def test_newspaper_announcement_needs_review(self):
        a = assess("La UC oficializa a Vicente Reyes", [self.by_id["reyes"]], NEW)
        self.assertEqual(a["claim"], "oficial")
        self.assertEqual(a["priority"], "possible_change")
        self.assertEqual(a["source_type"], "press")
        self.assertEqual(a["baseline_status"], "acuerdo")

    def test_direct_official_only_proposes(self):
        p = self.by_id["reyes"].copy()
        a = assess("Vicente Reyes es nuevo jugador de la UC", [p], NEW, True)
        self.assertEqual(a["priority"], "official_review")
        self.assertEqual(p["status"], "acuerdo")
        self.assertEqual(a["source_type"], "club_direct")

    def test_old_and_same_state(self):
        p = self.by_id["reyes"]
        self.assertEqual(assess("La UC cierra acuerdo por Vicente Reyes", [p], NEW)["priority"], "same_state")
        self.assertEqual(assess("La UC cierra acuerdo por Vicente Reyes", [p], OLD)["priority"], "before_cutoff")
        self.assertEqual(assess("La UC cierra acuerdo por Vicente Reyes", [p], CURRENT)["priority"], "before_cutoff")

    def test_contradiction_and_discard(self):
        p = self.by_id["ruiz"]
        a = assess("La UC solo un sondeo por Pablo Ruiz", [p], NEW)
        self.assertEqual(a["priority"], "possible_conflict")
        a = assess("La UC descarta a Pablo Ruiz", [p], NEW)
        self.assertEqual(a["claim"], "descartado")
        self.assertEqual(a["priority"], "possible_conflict")

    def test_unresolved_players(self):
        self.assertEqual(assess("La UC busca refuerzos", [], NEW)["priority"], "unlinked")
        self.assertEqual(assess("La UC busca acuerdo", [self.by_id["ruiz"], self.by_id["reyes"]], NEW)["priority"], "ambiguous")
        self.assertEqual(match_players("González Metilli y Pablo Ruiz", self.players), ["ruiz", "metilli"])
        self.assertEqual(match_players("Se suma Nicolás L'Huillier", self.players), ["lhuillier"])

    def test_candidate_preserves_editorial_status(self):
        t = dt.datetime.fromisoformat(NEW.replace("Z", "+00:00"))
        row = candidate("La UC oficializa a Vicente Reyes", "Cruzados", "https://cruzados.cl/prueba", t, self.players, True)
        self.assertEqual(row["origin"], "feed")
        self.assertEqual(row["signal"], "")
        self.assertEqual(row["assessment"]["priority"], "official_review")
        self.assertEqual(row["player_ids"], ["reyes"])
        self.assertEqual(self.by_id["reyes"]["status"], "acuerdo")

    def test_rss_requires_club_word_not_substring(self):
        xml = b'<rss><channel><item><title>Produccion de refuerzos - Cooperativa</title><link>https://example.com/stub</link><pubDate>Sat, 26 Dec 2026 22:00:00 GMT</pubDate><source>Cooperativa</source></item></channel></rss>'
        self.assertEqual(parse_rss(xml, {"kind":"aggregator"}, self.players, dt.datetime.fromisoformat(NEW.replace("Z","+00:00"))), [])

    def test_wordpress_new_player_headline_is_candidate(self):
        post = {"date_gmt":"2026-12-27T00:00:00","link":"https://cruzados.cl/prueba","title":{"rendered":"Vicente Reyes es nuevo jugador de la UC"}}
        feed = {"kind":"wordpress","source":"Cruzados","allowed_hosts":["cruzados.cl"]}
        rows = parse_wordpress(json.dumps([post]).encode(), feed, self.players, dt.datetime.fromisoformat(NEW.replace("Z","+00:00")))
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["assessment"]["priority"], "official_review")
        self.assertEqual(rows[0]["signal"], "")

    def test_direct_departure_not_from_press(self):
        p = self.by_id["cuevas"]
        title = "Cristián Cuevas no continuará en la UC"
        self.assertEqual(assess(title, [p], NEW, True)["claim"], "salida_oficial")
        self.assertEqual(assess(title, [p], NEW)["claim"], "salida_reportada")


if __name__ == "__main__":
    unittest.main()
