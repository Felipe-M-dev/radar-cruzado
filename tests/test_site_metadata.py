"""Tests for the deploy-time metadata, without connecting to Cloudflare or GitHub."""
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from site_metadata import public_origin, write_site_metadata


class SiteMetadataTest(unittest.TestCase):
    def test_only_accepts_https_origin_without_credentials(self):
        self.assertEqual(public_origin("https://data.example.test/"), "https://data.example.test/")
        for url in ["http://data.example.test", "https://alice:secret@data.example.test",
                    "https://data.example.test/a", "https://data.example.test/?next=x",
                    "https://data.example.test/#inicio", "https://data.example.test:8080", ""]:
            with self.subTest(url=url), self.assertRaises(ValueError):
                public_origin(url)

    def test_idempotent_absolute_metadata_and_single_canonical_sitemap(self):
        with tempfile.TemporaryDirectory() as directory:
            public = pathlib.Path(directory)
            for name in ["index.html", "robots.txt"]:
                shutil.copy(ROOT / "public" / name, public / name)
            write_site_metadata(public, "https://data.example.test")
            write_site_metadata(public, "https://data.example.test/")
            html = (public / "index.html").read_text(encoding="utf-8")
            self.assertEqual(html.count('rel="canonical"'), 1)
            self.assertIn('href="https://data.example.test/"', html)
            self.assertIn('property="og:image" content="https://data.example.test/social-card.png"', html)
            self.assertIn('name="twitter:image" content="https://data.example.test/social-card.png"', html)
            robots = (public / "robots.txt").read_text()
            self.assertEqual(robots.count("Sitemap:"), 1)
            self.assertIn("Disallow: /api/", robots)
            self.assertIn("https://data.example.test/sitemap.xml", robots)
            namespace = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
            urls = ET.parse(public / "sitemap.xml").findall(".//s:loc", namespace)
            self.assertEqual([x.text for x in urls], ["https://data.example.test/"])
            write_site_metadata(public, "https://other.example.test")
            self.assertNotIn("data.example.test/", (public / "index.html").read_text(encoding="utf-8"))

    def test_existing_configure_entrypoint_generates_seo_in_local_deploy_copy(self):
        with tempfile.TemporaryDirectory() as directory:
            root = pathlib.Path(directory)
            (root / "scripts").mkdir()
            (root / "public").mkdir()
            for name in ["configure.py", "site_metadata.py"]:
                shutil.copy(ROOT / "scripts" / name, root / "scripts" / name)
            for name in ["index.html", "robots.txt"]:
                shutil.copy(ROOT / "public" / name, root / "public" / name)
            shutil.copy(ROOT / "wrangler.template.json", root / "wrangler.template.json")
            proc = subprocess.run([sys.executable, str(root / "scripts" / "configure.py")],
                                  env={**os.environ, "D1_DATABASE_ID": "12345678-1234-1234-1234-123456789abc",
                                       "RADAR_URL": "https://data.example.test"},
                                  check=True, capture_output=True, text=True)
            self.assertIn("Site metadata generated", proc.stdout)
            self.assertTrue((root / "wrangler.json").exists())
            self.assertTrue((root / "public" / "sitemap.xml").exists())


if __name__ == "__main__":
    unittest.main()
