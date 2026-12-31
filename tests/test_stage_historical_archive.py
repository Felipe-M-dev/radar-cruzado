import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from import_historical_archive import encoded, sha
from stage_historical_archive import stage


class StageTest(unittest.TestCase):
    def test_stage_verifies_and_refuses_overwrite_or_tampering(self):
        with tempfile.TemporaryDirectory() as folder:
            base = Path(folder)
            source = base / 'source'
            source.mkdir()
            manifest = {}
            for relative in ['index.json', 'catalog.json']:
                raw = encoded({'schemaVersion': 1})
                (source / relative).write_bytes(raw)
                manifest[relative] = {'sha256': sha(raw), 'bytes': len(raw)}
            (source / 'manifest.json').write_bytes(encoded({'schemaVersion': 1, 'files': manifest}))
            destination = base / 'output'
            self.assertEqual(stage(source, destination)[0], 2)
            with self.assertRaises(Exception):
                stage(source, destination)
            (source / 'index.json').write_text('tampered', encoding='utf-8')
            with self.assertRaises(Exception):
                stage(source, base / 'other')
            self.assertFalse((base / 'other').exists())
