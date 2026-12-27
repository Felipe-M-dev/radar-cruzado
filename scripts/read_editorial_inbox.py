"""Read one data-only proposal from an authorized inbox branch.

Run from a trusted checkout of main. Never check out or execute inbox code.
The workflow applies the extracted JSON with apply_editorial.py separately.
"""
from __future__ import annotations

import argparse
import json
import pathlib
import subprocess
import sys

from apply_editorial import require, safe_id

ROOT = pathlib.Path(__file__).resolve().parents[1]
PREFIX = "editorial-inbox/"
INBOX = "data/editorial_inbox/"
MAX_BYTES = 50000


def git(root, *args):
    return subprocess.run(["git", "-C", str(root), *args], check=True,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout


def read_proposal(root, proposal_id, expected_head=None):
    require(safe_id(proposal_id), "Invalid proposal ID")
    branch = PREFIX + proposal_id
    path = INBOX + proposal_id + ".json"
    # Force no branch checkout: fetch only into FETCH_HEAD.
    git(root, "fetch", "--no-tags", "origin", "refs/heads/" + branch)
    head = git(root, "rev-parse", "FETCH_HEAD").decode("ascii").strip()
    require(not expected_head or head == expected_head, "Inbox branch changed since dispatch")
    parents = git(root, "rev-list", "--parents", "-n", "1", head).decode("ascii").split()
    require(len(parents) == 2, "Inbox must consist of a single non-merge proposal commit")
    parent = parents[1]
    try:
        git(root, "merge-base", "--is-ancestor", parent, "HEAD")
    except subprocess.CalledProcessError as exc:
        raise ValueError("Inbox proposal must descend directly from a commit in main") from exc
    changes = git(root, "diff", "--no-renames", "--name-status", "-z", parent, head).split(b"\0")
    require(changes == [b"A", path.encode("utf-8"), b""], "Inbox commit must add exactly its own proposal JSON")
    # Only an ordinary file, never a symlink or submodule.
    listing = git(root, "ls-tree", head, "--", path).decode("utf-8")
    require(listing.startswith("100644 blob "), "Proposal must be a regular non-executable file")
    size = int(git(root, "cat-file", "-s", head + ":" + path))
    require(0 < size <= MAX_BYTES, "Proposal exceeds 50 KB or is empty")
    raw = git(root, "show", head + ":" + path)
    proposal = json.loads(raw.decode("utf-8"))
    require(isinstance(proposal, dict) and proposal.get("proposal_id") == proposal_id,
            "Proposal ID must match filename and branch")
    return raw


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--proposal-id", required=True)
    cli.add_argument("--expected-head")
    cli.add_argument("--output", required=True, type=pathlib.Path)
    args = cli.parse_args()
    try:
        raw = read_proposal(ROOT, args.proposal_id, args.expected_head)
        args.output.write_bytes(raw)
        print(f"Inbox validated: {args.proposal_id}")
        return 0
    except (ValueError, OSError, subprocess.CalledProcessError) as exc:
        print(f"Inbox rejected: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
