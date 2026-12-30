"""Review an RSS detection offline. Preview by default; --apply writes the review ledger only."""
import argparse
import datetime as dt
import json
import pathlib
import re
import sys
import urllib.parse

from apply_editorial import atomic_write, formatted, require, text, timestamp, validate_public_attribution

ROOT = pathlib.Path(__file__).resolve().parents[1]
DECISIONS = {"sin_cambio", "duplicada", "fuera_alcance", "propuesta_pendiente"}
FIELDS = {"id", "title", "source", "published_at", "reviewed_at", "decision", "url", "note"}
ID = re.compile(r"feed-[a-f0-9]{32}\Z")


def direct_url(value):
    if not text(value, 1000):
        return False
    try:
        u = urllib.parse.urlparse(value)
        host = u.hostname or ""
        return (u.scheme == "https" and bool(host) and not u.username and not u.password
                and host not in {"news.google.com", "google.com", "www.google.com"}
                and bool(u.path.strip("/"))
                and (host not in {"x.com", "www.x.com", "twitter.com", "www.twitter.com"}
                     or bool(re.fullmatch(r"/[^/]+/status/\d+/?", u.path))))
    except ValueError:
        return False


def validate_reviews(rows):
    require(isinstance(rows, list) and len(rows) <= 150, "Maximum 150 reviewed detections")
    ids = set()
    for r in rows:
        require(isinstance(r, dict) and set(r) == FIELDS, "Invalid review fields")
        require(isinstance(r["id"], str) and ID.fullmatch(r["id"]) and r["id"] not in ids, "Invalid or duplicate detection ID")
        ids.add(r["id"])
        require(text(r["title"], 350) and text(r["source"], 150) and text(r["note"], 500), "Invalid review text")
        validate_public_attribution(r["note"])
        require(r["decision"] in DECISIONS and direct_url(r["url"]), "Invalid decision or original source URL")
        require(timestamp(r["published_at"]) <= timestamp(r["reviewed_at"]), "Review precedes publication")
    return True


def prepare_review(ledger, state, story_id, decision, url, note, reviewed_at):
    validate_reviews(ledger)
    require(isinstance(state, dict) and isinstance(state.get("news"), list), "Invalid API state")
    require(not any(r["id"] == story_id for r in ledger), "Detection is already reviewed")
    hits = [s for s in state["news"] if s.get("id") == story_id and s.get("origin") == "feed"]
    require(len(hits) == 1, "Expected one detected feed article in the downloaded state")
    s = hits[0]
    review = {"id": story_id, "title": s["title"], "source": s["source"], "published_at": s["published_at"],
              "reviewed_at": reviewed_at, "decision": decision, "url": url, "note": note}
    result = [*ledger, review]
    validate_reviews(result)
    return result, review


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--state", type=pathlib.Path, required=True, help="Downloaded /api/state JSON")
    parser.add_argument("--list", action="store_true")
    parser.add_argument("--id")
    parser.add_argument("--decision", choices=sorted(DECISIONS))
    parser.add_argument("--url")
    parser.add_argument("--note")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    try:
        path = ROOT / "data/news_reviews.json"
        ledger = json.loads(path.read_text(encoding="utf-8"))
        validate_reviews(ledger)
        state = json.loads(args.state.read_text(encoding="utf-8"))
        if args.list:
            require(not any((args.id, args.decision, args.url, args.note, args.apply)), "--list is read-only")
            reviewed = {r["id"] for r in ledger} | {r["id"] for r in state.get("news_reviews", [])}
            for s in state["news"]:
                if s.get("origin") == "feed" and s.get("id") not in reviewed:
                    print(s["id"], (s.get("assessment") or {}).get("priority", "unclear"), s["title"], sep=" | ")
            return 0
        require(all((args.id, args.decision, args.url, args.note)), "Specify --id, --decision, --url and --note after reading the source")
        require(not any(r["id"] == args.id for r in state.get("news_reviews", [])), "Detection is already reviewed in production; synchronize Git")
        now = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
        result, review = prepare_review(ledger, state, args.id, args.decision, args.url, args.note, now)
        if args.apply:
            atomic_write(path, formatted(result))
        print(json.dumps({"mode": "apply" if args.apply else "preview", "review": review}, ensure_ascii=False, indent=2))
        return 0
    except (ValueError, OSError, KeyError, TypeError) as exc:
        print("News review rejected: " + str(exc), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
