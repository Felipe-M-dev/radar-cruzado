"""Fixtures from the supplied headlines and synthetic regression tests."""
import datetime as dt
import json
import pathlib
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from entities import identify, match_players
from ingest import candidate, parse_rss
from market import assess

OLD = "2026-12-26T22:00:00Z"
NEW = "2026-12-27T00:00:00Z"


class TestEntities(unittest.TestCase):
    def setUp(self):
        self.data = json.loads((ROOT / "tests/fixtures/editorial_baseline.json").read_text(encoding="utf-8"))
        self.players = self.data["players"]
        self.cutoff = self.data["editorial_at"]

    def row(self, title, date=NEW):
        return candidate(title, "Cooperativa", "https://example.com/prueba",
                         dt.datetime.fromisoformat(date.replace("Z", "+00:00")),
                         self.players, editorial_at=self.cutoff)

    def test_curated_aliases_and_accent_normalization(self):
        row = self.row("La UC oficializa a Servin")
        self.assertEqual(row["player_ids"], ["servin"])
        self.assertEqual(row["assessment"]["match_methods"], {"servin": "short_alias"})
        self.assertEqual(match_players("La UC ficha a González", self.players), [])
        self.assertEqual(match_players("La UC ficha a Juan Metilli", self.players), [])
        self.assertEqual(match_players("El mercado busca reyes", self.players), [])

    def test_full_names_take_precedence(self):
        e = identify("La UC llega a un acuerdo con Francisco González Metilli", self.players)
        self.assertEqual(e["player_ids"], ["metilli"])
        self.assertEqual(e["possible_names"], [])
        self.assertEqual(e["match_methods"], {"metilli": "full"})

    def test_unregistered_names_are_not_players(self):
        row = self.row("Ya hay oferta: la UC va por el fichaje de Ethan Espinoza", OLD)
        a = row["assessment"]
        self.assertEqual(a["possible_names"], ["Ethan Espinoza"])
        self.assertEqual(a["priority"], "before_cutoff")
        self.assertEqual(row["player_ids"], [])
        self.assertEqual(len(self.players), 36)

    def test_future_unknown_name_from_explicit_context(self):
        row = self.row("La UC negocia por Gabriel Aravena")
        self.assertEqual(row["assessment"]["priority"], "new_name_review")
        self.assertEqual(row["assessment"]["possible_names"], ["Gabriel Aravena"])
        self.assertEqual(row["player_ids"], [])

    def test_multiple_names_not_single_player_claim(self):
        row = self.row("Pablo Ruiz y Gabriel Aravena: la UC negocia por Gabriel Aravena")
        self.assertEqual(row["assessment"]["priority"], "ambiguous")
        self.assertEqual(row["signal"], "")

    def test_club_names_not_people(self):
        row = self.row("La UC hace oferta por Colo Colo")
        self.assertEqual(row["assessment"]["possible_names"], [])
        self.assertEqual(row["assessment"]["priority"], "unlinked")

    def test_staff_transfers_not_player_market(self):
        for title in [
            "Cristián Pellerano es el nuevo DT de la UC: acuerdo de palabra",
            "Universidad Católica y Daniel Garnero acuerdan poner fin a su vínculo contractual",
        ]:
            a = self.row(title)["assessment"]
            self.assertEqual(a["scope"], "staff")
            self.assertEqual(a["priority"], "out_of_scope")

    def test_staff_quoted_about_players_not_excluded(self):
        row = self.row("Pellerano pide la renovación de Daniel González")
        self.assertEqual(row["player_ids"], ["gonzalez-d"])
        self.assertEqual(row["assessment"]["scope"], "player_market")

    def test_former_player_moving_to_another_team(self):
        a = self.row("Se formó en la UC, fue multicampeón y ahora sorprende como primer fichaje de Trasandino")["assessment"]
        self.assertEqual(a["scope"], "other_team")
        self.assertEqual(a["priority"], "out_of_scope")

    def test_unnamed_headline_is_not_guessed(self):
        title = "La UC se mete en la pelea y amenaza con quitarle un fichaje a la U"
        old = self.row(title, OLD)
        new = self.row(title, NEW)
        self.assertEqual(old["assessment"]["priority"], "before_cutoff")
        self.assertEqual(new["assessment"]["priority"], "unlinked")
        self.assertEqual(new["assessment"]["possible_names"], [])
        self.assertEqual(new["player_ids"], [])

    def test_parser_passes_global_cutoff(self):
        xml = b'<rss><channel><item><title>La UC busca fichaje - Cooperativa</title><link>https://example.com/test</link><pubDate>Sat, 26 Dec 2026 22:00:00 GMT</pubDate><source>Cooperativa</source></item></channel></rss>'
        rows = parse_rss(xml, {"kind":"aggregator"}, self.players, dt.datetime.fromisoformat(NEW.replace("Z","+00:00")), editorial_at=self.cutoff)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["assessment"]["priority"], "before_cutoff")
        self.assertEqual(rows[0]["assessment"]["editorial_at"], self.cutoff)


if __name__ == "__main__":
    unittest.main()
