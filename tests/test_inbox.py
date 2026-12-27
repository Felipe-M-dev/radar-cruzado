"""Use temporary local Git repositories; never publish synthetic proposals."""
import datetime as dt
import json
import pathlib
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from read_editorial_inbox import read_proposal
from apply_editorial import apply_proposal, formatted
from generate_seed import render_snapshot


class TestInbox(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        p = pathlib.Path(self.tmp.name)
        self.repo = p / "repo"
        self.remote = p / "remote.git"
        self.git("init", "--bare", str(self.remote), cwd=p)
        self.git("init", "-b", "main", str(self.repo), cwd=p)
        self.git("config", "user.name", "Test")
        self.git("config", "user.email", "synthetic@example.test")
        (self.repo / "README.md").write_text("Main", encoding="utf-8")
        self.snapshot = json.loads((ROOT / "tests/fixtures/editorial_baseline.json").read_text(encoding="utf-8"))
        (self.repo / "data").mkdir()
        (self.repo / "public").mkdir()
        (self.repo / "data/editorial.json").write_text(formatted(self.snapshot), encoding="utf-8")
        (self.repo / "public/snapshot.js").write_text(render_snapshot(self.snapshot), encoding="utf-8")
        self.git("add", ".")
        self.git("commit", "-m", "baseline")
        self.git("remote", "add", "origin", str(self.remote))
        self.git("push", "-u", "origin", "main")
        self.pid = "test-inbox"
        self.branch = "editorial-inbox/" + self.pid
        self.path = self.repo / "data" / "editorial_inbox" / (self.pid + ".json")
        self.git("switch", "-c", self.branch)
        self.path.parent.mkdir(parents=True)
        self.path.write_text(json.dumps({"proposal_id": self.pid}), encoding="utf-8")

    def git(self, *args, cwd=None):
        return subprocess.run(["git", *args], cwd=cwd or self.repo, check=True,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout

    def publish(self):
        self.git("add", ".")
        self.git("commit", "-m", "synthetic inbox")
        sha = self.git("rev-parse", "HEAD").decode().strip()
        self.git("push", "origin", self.branch)
        self.git("switch", "main")
        return sha

    def test_read_proposal_from_data_only_commit(self):
        expected = self.path.read_bytes()
        sha = self.publish()
        self.assertEqual(read_proposal(self.repo, self.pid, sha), expected)
        self.assertFalse(self.path.exists())
        self.assertEqual(self.git("branch", "--show-current").strip(), b"main")

    def test_prepare_branch_and_preserve_remote_main(self):
        proposal = {
            "proposal_id": self.pid,
            "expected_editorial_at": self.snapshot["editorial_at"],
            "reviewed_at": "2026-12-27T00:00:00Z",
            "reviewed_by": "Synthetic test fixture",
            "changes": [{
                "player_id": "reyes", "expected_status": "acuerdo", "status": "oficial",
                "contradiction": False, "note": "Synthetic test only",
                "evidence": {
                    "kind": "official_announcement", "source": "Cruzados",
                    "reporter": "Synthetic test fixture",
                    "url": "https://cruzados.cl/news/detail/prueba-sintetica/",
                    "published_at": "2026-12-26T23:30:00Z",
                    "title": "Synthetic test", "summary": "Not an actual transfer"
                }
            }]
        }
        self.path.write_text(json.dumps(proposal), encoding="utf-8")
        sha = self.publish()
        base = self.git("rev-parse", "HEAD").strip()
        resolved = json.loads(read_proposal(self.repo, self.pid, sha))
        result, _ = apply_proposal(self.snapshot, resolved, dt.datetime(2026, 12, 27, 1, tzinfo=dt.timezone.utc))
        archive = self.repo / "data/editorial_proposals" / (self.pid + ".json")
        archive.parent.mkdir()
        archive.write_text(formatted(resolved), encoding="utf-8")
        (self.repo / "data/editorial.json").write_text(formatted(result), encoding="utf-8")
        (self.repo / "public/snapshot.js").write_text(render_snapshot(result), encoding="utf-8")
        self.git("add", "data/editorial.json", "public/snapshot.js", str(archive))
        self.git("commit", "-m", "Synthetic prepared branch")
        ref = "refs/heads/editorial/" + self.pid
        self.git("push", "--force-with-lease=" + ref + ":", "origin", "HEAD:" + ref)
        self.assertEqual(self.git("ls-remote", "origin", "refs/heads/main").split()[0], base)
        changed = self.git("diff", "--name-only", "HEAD^", "HEAD").decode().splitlines()
        self.assertEqual(set(changed), {"data/editorial.json", "public/snapshot.js",
                                        "data/editorial_proposals/" + self.pid + ".json"})
        self.git("commit", "--allow-empty", "-m", "Synthetic duplicate retry")
        with self.assertRaises(subprocess.CalledProcessError):
            self.git("push", "--force-with-lease=" + ref + ":", "origin", "HEAD:" + ref)

    def test_wrong_event_sha_rejected(self):
        self.publish()
        with self.assertRaisesRegex(ValueError, "changed since dispatch"):
            read_proposal(self.repo, self.pid, "0" * 40)

    def test_extra_code_rejected(self):
        (self.repo / "README.md").write_text("Not allowed", encoding="utf-8")
        self.publish()
        with self.assertRaisesRegex(ValueError, "exactly its own"):
            read_proposal(self.repo, self.pid)

    def test_mismatched_id_rejected(self):
        self.path.write_text('{"proposal_id":"different"}', encoding="utf-8")
        self.publish()
        with self.assertRaisesRegex(ValueError, "ID must match"):
            read_proposal(self.repo, self.pid)

    def test_oversize_rejected(self):
        self.path.write_text("x" * 50001, encoding="utf-8")
        self.publish()
        with self.assertRaisesRegex(ValueError, "exceeds 50 KB"):
            read_proposal(self.repo, self.pid)

    def test_invalid_branch_id_rejected(self):
        with self.assertRaisesRegex(ValueError, "Invalid proposal ID"):
            read_proposal(self.repo, "../main")

    def test_hidden_prior_branch_commit_rejected(self):
        (self.repo / "README.md").write_text("Untrusted branch change", encoding="utf-8")
        self.git("add", "README.md")
        self.git("commit", "-m", "untrusted prior change")
        self.publish()
        with self.assertRaisesRegex(ValueError, "directly from a commit in main"):
            read_proposal(self.repo, self.pid)


if __name__ == "__main__":
    unittest.main()
