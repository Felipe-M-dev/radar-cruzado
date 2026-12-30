"""Build an incomplete editorial proposal after choosing a detected article.
No source is verified and no file, player, event or database is modified.
Fill the empty fields only after reading the original publication.
"""
import argparse
import datetime as dt
import json
import pathlib
import sys
from apply_editorial import EVIDENCE, require, safe_id, stable_id, timestamp, text

ROOT = pathlib.Path(__file__).resolve().parents[1]


def draft(snapshot, state, story_id, player_id, status, reviewer, reviewed_at, contradiction=False):
    require(state["editorial_at"] == snapshot["editorial_at"], "Production and Git editorial cutoffs differ; synchronize first")
    require(timestamp(reviewed_at) > timestamp(snapshot["editorial_at"]), "Review must advance the editorial cutoff")
    require(status in EVIDENCE and text(reviewer, 100), "Unsupported target status or missing reviewer")
    require(safe_id(player_id), "Invalid player ID")
    hits = [s for s in state["news"] if s.get("id") == story_id and s.get("origin") == "feed"]
    require(len(hits) == 1, "Expected one detected article")
    story = hits[0]
    require(timestamp(story["published_at"]) <= timestamp(reviewed_at), "Article publication is in the future")
    matches = [p for p in snapshot["players"] if p["id"] == player_id]
    require(len(matches) == 1, "New player requires an independently reviewed complete profile")
    player = matches[0]
    current = [p for p in state["players"] if p["id"] == player_id]
    require(len(current) == 1 and current[0]["status"] == player["status"] and current[0]["updated_at"] == player["updated_at"], "Production player differs from Git; synchronize first")
    require(player_id in story.get("player_ids", []), "Detection is not linked to the selected player")
    require(timestamp(story["published_at"]) > timestamp(player["updated_at"]), "Detection predates the player update")
    require(status != player["status"] or contradiction != player["contradiction"], "No material change proposed")
    # Empty evidence and note are deliberate: apply_editorial rejects this draft
    # until a human verifies and fills the original publication's details.
    return {"proposal_id": stable_id("market", story_id, player_id, status, reviewed_at),
            "expected_editorial_at": snapshot["editorial_at"], "reviewed_at": reviewed_at,
            "reviewed_by": reviewer,
            "changes": [{"player_id": player_id, "expected_status": player["status"], "status": status,
                         "contradiction": contradiction, "note": "",
                         "evidence": {"kind": EVIDENCE[status], "source": "", "reporter": "", "url": "",
                                      "published_at": "", "title": "", "summary": ""}}]}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--state", type=pathlib.Path, required=True)
    cli.add_argument("--id", required=True)
    cli.add_argument("--player", required=True)
    cli.add_argument("--status", choices=sorted(EVIDENCE), required=True)
    cli.add_argument("--reviewer", default="Revisión editorial", help="Use an impersonal editorial role, not personal information.")
    cli.add_argument("--contradiction", action="store_true")
    args = cli.parse_args()
    try:
        snapshot = json.loads((ROOT / "data/editorial.json").read_text(encoding="utf-8"))
        state = json.loads(args.state.read_text(encoding="utf-8"))
        at = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
        result = draft(snapshot, state, args.id, args.player, args.status, args.reviewer, at, args.contradiction)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        print("Incomplete draft: verify original source and fill every empty field before using Editorial review.", file=sys.stderr)
    except (ValueError, OSError, KeyError, TypeError) as exc:
        print("Draft rejected: " + str(exc), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
