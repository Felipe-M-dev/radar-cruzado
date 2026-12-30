"""Editorial attribution redaction preserves stored sporting facts."""
import json
import pathlib
import sqlite3
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from apply_editorial import validate_public_attribution


class TestEditorialPrivacy(unittest.TestCase):
    def test_personal_capture_attribution_rejected(self):
        for value in (
            "Captura aportada por Revisor de Prueba",
            "Evidencia visual facilitada por una persona",
            "Según el usuario, hay un acuerdo",
        ):
            with self.subTest(value=value), self.assertRaises(ValueError):
                validate_public_attribution(value)
        validate_public_attribution("Según la cuenta oficial de Cruzados en Instagram.")
        validate_public_attribution("Según el periodista de la fuente citada.")

    def test_migration_redacts_existing_rows_without_changing_history(self):
        snapshot = json.loads((ROOT / "data/editorial.json").read_text(encoding="utf-8"))
        event = next(x for x in snapshot["events"] if x["id"] == "edit-54115b69333f310339d560a73e38d818")
        news = next(x for x in snapshot["news"] if x["id"] == "editorial-5930efec9481d2387ffaeb58f6b51791")
        player = {"id": "salinas", "status": "oficial", "updated_at": event["occurred_at"], "note": event["note"]}
        rows = [
            ("players", player, "note", "id,status,updated_at,payload", (player["id"], player["status"], player["updated_at"])),
            ("player_events", event, "note", "id,player_id,occurred_at,payload", (event["id"], event["player_id"], event["occurred_at"])),
            ("news", news, "summary", "id,published_at,origin,payload", (news["id"], news["published_at"], news["origin"])),
        ]
        migration = (ROOT / "migrations/0003_editorial_privacy.sql").read_text(encoding="utf-8")
        with sqlite3.connect(":memory:") as db:
            db.executescript((ROOT / "migrations/0001_schema.sql").read_text(encoding="utf-8"))
            db.executescript((ROOT / "migrations/0002_initial_data.sql").read_text(encoding="utf-8"))
            for table, clean, field, cols, values in rows:
                dirty = {**clean, field: "Captura aportada por Revisor de Prueba"}
                db.execute(f"INSERT OR REPLACE INTO {table} ({cols}) VALUES (?,?,?,?)", (*values, json.dumps(dirty)))
            unaffected = db.execute("SELECT payload FROM players WHERE id='zampedri'").fetchone()
            before = {t: db.execute(f"SELECT count(*) FROM {t}").fetchone()[0] for t, *_ in rows}
            for _ in range(2):
                db.executescript(migration)
                for table, clean, field, cols, values in rows:
                    payload = json.loads(db.execute(f"SELECT payload FROM {table} WHERE id=?", (clean["id"],)).fetchone()[0])
                    self.assertEqual(payload, clean)
                    self.assertEqual(db.execute(f"SELECT count(*) FROM {table}").fetchone()[0], before[table])
                self.assertEqual(db.execute("SELECT payload FROM players WHERE id='zampedri'").fetchone(), unaffected)
            # A subsequent state must never be overwritten by the old migration.
            db.execute("UPDATE players SET updated_at='2027-01-01T00:00:00Z', payload=? WHERE id='salinas'", (json.dumps({**player, "note": "Revisión posterior"}),))
            db.executescript(migration)
            self.assertEqual(json.loads(db.execute("SELECT payload FROM players WHERE id='salinas'").fetchone()[0])["note"], "Revisión posterior")
