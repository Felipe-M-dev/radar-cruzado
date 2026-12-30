"""Validate and prepare reviewed player updates. No network or direct D1 writes.

A proposal is human-reviewed evidence, not an ingestion classification. Default
execution previews changes. --apply writes a versioned snapshot and audit file.
"""
from __future__ import annotations

import argparse
import copy
import datetime as dt
import hashlib
import json
import pathlib
import re
import sys
import urllib.parse

from generate_seed import render_snapshot

ROOT = pathlib.Path(__file__).resolve().parents[1]
ROLES = frozenset("EI DC ED MI MD MCD LI CI CD LD POR".split())
STATUSES = frozenset("vigente oficial renovacion_oficial acuerdo negociacion rumor renovacion_pendiente cantera salida_reportada salida_oficial descartado".split())
OFFICIAL = frozenset({"oficial", "renovacion_oficial", "salida_oficial"})
EVIDENCE = {
    "oficial": "official_announcement", "renovacion_oficial": "official_announcement",
    "salida_oficial": "official_announcement", "acuerdo": "reported_agreement",
    "negociacion": "reported_negotiation", "rumor": "reported_rumor",
    "renovacion_pendiente": "reported_negotiation", "salida_reportada": "reported_departure",
    "descartado": "verified_discard",
}
ID = re.compile(r"[a-z0-9][a-z0-9_-]{0,63}\Z")
STAMP = re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z\Z")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def text(value, limit):
    return isinstance(value, str) and bool(value.strip()) and len(value) <= limit


def validate_public_attribution(value):
    """Keep contributor attribution out of site content; not a general PII detector."""
    if isinstance(value, str):
        require(not re.search(r"\b(?:captura|evidencia visual|imagen)\s+(?:aportada|facilitada|enviada|proporcionada|compartida)\s+por\b|\b(?:seg[uú]n|facilitad[oa] por|aportad[oa] por)\s+(?:el usuario|la usuaria|el propietario|la propietaria)\b", value, re.I),
                "Public editorial text must not identify evidence contributors")


def keys(value, required, optional=()):
    require(isinstance(value, dict), "Expected JSON object")
    require(set(required) <= value.keys() <= set(required) | set(optional), "Missing or unexpected object fields")


def timestamp(value):
    require(isinstance(value, str) and STAMP.fullmatch(value), "Expected UTC ISO timestamp with seconds")
    try:
        return dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise ValueError("Invalid UTC date") from exc


def https(value):
    if not text(value, 1500):
        return False
    try:
        u = urllib.parse.urlparse(value)
        return u.scheme == "https" and bool(u.hostname) and not u.username and not u.password
    except ValueError:
        return False


def is_official_link(value):
    if not https(value):
        return False
    u = urllib.parse.urlparse(value)
    if u.hostname in {"cruzados.cl", "www.cruzados.cl"}:
        match = re.fullmatch(r"/news/detail/([a-z0-9-]+)/?", u.path, re.I)
        return bool(match and match.group(1).lower() not in {"category", "page", "tag", "index", "news"})
    if u.hostname in {"x.com", "www.x.com", "twitter.com", "www.twitter.com"}:
        return bool(re.fullmatch(r"/cruzados/status/\d+/?", u.path, re.I))
    return False


def is_instagram_post_link(value):
    """A specific Instagram post, NOT proof of the account owning it."""
    if not https(value):
        return False
    try:
        u = urllib.parse.urlparse(value)
        return (u.hostname in {"instagram.com", "www.instagram.com"}
                and u.port in (None, 443) and not u.query and not u.fragment
                and bool(re.fullmatch(r"/(?:p|reel)/[A-Za-z0-9_-]{5,64}/?", u.path)))
    except ValueError:
        return False


def validate_instagram_review(evidence, reviewed):
    """An explicit human attestation; the shortcode alone cannot prove authorship.

    This is separate from is_official_link so automatic ingestion does not
    acquire a new route to official status. Git PR approval is still required.
    """
    r = evidence["instagram_review"]
    keys(r, {"account", "method", "observed_at", "time_basis"})
    require(is_instagram_post_link(evidence["url"]), "Specific clean Instagram post or reel URL required")
    require(r["account"] == "cruzados_oficial" and r["method"] == "human_visual"
            and evidence["source"] == "Cruzados" and evidence["reporter"] == "@cruzados_oficial",
            "Instagram official announcement requires visual review of the institutional account")
    observed = timestamp(r["observed_at"])
    published = timestamp(evidence["published_at"])
    require(published <= observed <= reviewed, "Instagram observation dates must precede review")
    require(r["time_basis"] in {"observed", "published"}, "Invalid Instagram time basis")
    if r["time_basis"] == "observed":
        require(published == observed, "Unknown publication time must use observation time")
    return r


def safe_id(value):
    return isinstance(value, str) and bool(ID.fullmatch(value))


def string_list(value, count, length):
    return isinstance(value, list) and 1 <= len(value) <= count and all(text(x, length) for x in value)


def validate_profile(p):
    require(text(p.get("name"), 100), "Player name missing or too long")
    roles = p.get("roles")
    ranks = p.get("ranks")
    require(isinstance(roles, list) and 1 <= len(roles) <= 5 and all(isinstance(r, str) and r in ROLES for r in roles) and len(set(roles)) == len(roles), "Invalid positions")
    require(isinstance(ranks, dict) and set(ranks) == set(roles) and all(type(v) is int and 1 <= v <= 100 for v in ranks.values()), "Invalid editorial role ranks")
    require(text(p.get("nationality"), 3), "Nationality required")
    require(isinstance(p.get("age_group"), str) and len(p["age_group"]) <= 30, "Invalid age group")
    require(string_list(p.get("aliases"), 12, 100), "Invalid aliases")


def validate_needs(needs):
    require(isinstance(needs, list) and len(needs) <= 11, "Too many needs")
    for x in needs:
        keys(x, {"role", "note"})
        require(x["role"] in ROLES and text(x["note"], 150), "Invalid reinforcement need")
        validate_public_attribution(x["note"])
    require(len({x["role"] for x in needs}) == len(needs), "Duplicate reinforcement roles")


def validate_snapshot(d):
    require(isinstance(d, dict), "Invalid snapshot")
    timestamp(d["editorial_at"])
    for name, limit in (("players", 150), ("events", 500), ("news", 150)):
        rows = d[name]
        require(isinstance(rows, list) and len(rows) <= limit, f"{name} exceeds Worker limits")
        require(all(isinstance(r, dict) and isinstance(r.get("id"), str) and re.fullmatch(r"[a-zA-Z0-9_-]{1,100}", r["id"]) for r in rows), f"Invalid {name} ids")
        require(len({r["id"] for r in rows}) == len(rows), f"Duplicate {name} ids")
    ids = {p["id"] for p in d["players"]}
    for p in d["players"]:
        validate_profile(p)
        require(p["status"] in STATUSES and https(p["source_url"]) and text(p["note"], 700) and type(p["contradiction"]) is bool, "Invalid player state")
        validate_public_attribution(p["note"])
        require(timestamp(p["updated_at"]) <= timestamp(d["editorial_at"]), "Player date exceeds snapshot")
    for e in d["events"]:
        require(e["player_id"] in ids and e["status"] in STATUSES and text(e["note"], 700) and https(e["source_url"]), "Invalid event")
        validate_public_attribution(e["note"])
        require(timestamp(e["occurred_at"]) <= timestamp(d["editorial_at"]), "Event date exceeds snapshot")
    for n in d["news"]:
        require(n["origin"] == "editorial" and text(n["title"], 350) and text(n["source"], 150) and https(n["url"]), "Invalid editorial story")
        require(isinstance(n["summary"], str) and len(n["summary"]) <= 700 and isinstance(n["player_ids"], list) and len(n["player_ids"]) <= 20 and set(n["player_ids"]) <= ids, "Invalid story association")
        for field in ("title", "source", "summary"):
            validate_public_attribution(n[field])
        require(not n["signal"] or n["signal"] in STATUSES, "Invalid story signal")
        require(timestamp(n["published_at"]) <= timestamp(d["editorial_at"]), "Story date exceeds snapshot")
    validate_needs(d["needs"])
    payload = {k: d[k] for k in ("editorial_at", "players", "events", "news", "needs")}
    require(len(json.dumps(payload, ensure_ascii=False).encode("utf-8")) <= 300000, "Editorial payload exceeds Worker limit")
    return True


def stable_id(prefix, *parts):
    return prefix + "-" + hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()[:32]


def apply_proposal(snapshot, proposal, reference=None):
    """Return a new snapshot and summary without mutating inputs."""
    validate_snapshot(snapshot)
    keys(proposal, {"proposal_id", "expected_editorial_at", "reviewed_at", "reviewed_by", "changes"}, {"needs"})
    pid = proposal["proposal_id"]
    require(safe_id(pid), "Invalid proposal_id")
    require(text(proposal["reviewed_by"], 100), "Reviewer required")
    require(proposal["expected_editorial_at"] == snapshot["editorial_at"], "Stale editorial snapshot: rebuild proposal")
    reviewed = timestamp(proposal["reviewed_at"])
    reference = reference or dt.datetime.now(dt.timezone.utc)
    require(timestamp(snapshot["editorial_at"]) < reviewed <= reference + dt.timedelta(minutes=5), "Review date must advance the snapshot and not be in the future")
    changes = proposal["changes"]
    require(isinstance(changes, list) and 1 <= len(changes) <= 10, "Expected 1 to 10 material player changes")
    result = copy.deepcopy(snapshot)
    by_id = {p["id"]: p for p in result["players"]}
    seen = set()
    summary = []
    grouped_news = {}
    for c in changes:
        keys(c, {"player_id", "expected_status", "status", "contradiction", "note", "evidence"}, {"new_player"})
        player_id = c["player_id"]
        require(safe_id(player_id) and player_id not in seen, "Invalid or duplicate player_id")
        seen.add(player_id)
        status = c["status"]
        require(status in EVIDENCE, "Unsupported market status")
        require(type(c["contradiction"]) is bool and text(c["note"], 700), "Reviewed note and contradiction flag required")
        require(not (status in OFFICIAL and c["contradiction"]), "An official state cannot be proposed as contradictory")
        evidence = c["evidence"]
        keys(evidence, {"kind", "source", "reporter", "url", "published_at", "title", "summary"}, {"instagram_review"})
        require(evidence["kind"] == EVIDENCE[status], "Evidence kind does not support requested state")
        require(https(evidence["url"]) and text(evidence["source"], 150) and text(evidence["reporter"], 100)
                and text(evidence["title"], 350) and text(evidence["summary"], 700), "Incomplete source evidence")
        require(timestamp(evidence["published_at"]) <= reviewed, "Evidence publication after review")
        story_summary = evidence["summary"]
        if "instagram_review" in evidence:
            require(status in OFFICIAL, "Instagram visual attestation supports only official announcements")
            review = validate_instagram_review(evidence, reviewed)
            if review["time_basis"] == "observed":
                story_summary += " Hora registrada: observación editorial; hora exacta de publicación no comprobada."
            require(text(story_summary, 700), "Instagram story summary too long")
        elif status in OFFICIAL:
            require(is_official_link(evidence["url"]), "Official states require a specific Cruzados announcement link")
        current = by_id.get(player_id)
        if current is None:
            require(c["expected_status"] is None and status in {"rumor", "negociacion", "acuerdo", "oficial"}, "New player requires an initial market state")
            profile = c.get("new_player")
            keys(profile, {"name", "roles", "ranks", "nationality", "age_group", "aliases"})
            validate_profile(profile)
            existing = {p["name"].casefold() for p in result["players"]}
            require(profile["name"].casefold() not in existing, "Player name already registered")
            current = {"id":player_id, **copy.deepcopy(profile)}
            result["players"].append(current)
            by_id[player_id] = current
            previous = None
        else:
            require("new_player" not in c, "Existing profile cannot be replaced through a status update")
            previous = current["status"]
            require(c["expected_status"] == previous, "Stale player status: rebuild proposal")
            if previous in {"vigente", "oficial", "renovacion_oficial"}:
                require(status in {"oficial", "renovacion_oficial", "renovacion_pendiente", "salida_reportada", "salida_oficial"}, "Cannot downgrade confirmed continuity to an incoming transfer rumor")
            if previous == "salida_oficial":
                require(status == "oficial", "Official departure requires an official return before rejoining the squad")
            require(previous != status or current["contradiction"] != c["contradiction"], "No material state or contradiction change")
            require(timestamp(current["updated_at"]) < reviewed, "Stale player update")
        # Role ranks and other existing profile attributes are deliberately unchanged.
        current.update(status=status, contradiction=c["contradiction"], note=c["note"],
                       source_url=evidence["url"], updated_at=proposal["reviewed_at"])
        result["events"].append({
            "id": stable_id("edit", pid, player_id), "player_id": player_id, "status": status,
            "note": c["note"], "source_url": evidence["url"], "occurred_at": proposal["reviewed_at"]
        })
        story_key = (evidence["url"], evidence["published_at"])
        if story_key not in grouped_news:
            grouped_news[story_key] = {
                "id": stable_id("editorial", pid, *story_key), "title": evidence["title"],
                "source": evidence["source"], "url": evidence["url"],
                "published_at": evidence["published_at"], "summary": story_summary,
                "player_ids": [], "signal": status, "origin": "editorial"
            }
        story = grouped_news[story_key]
        story["player_ids"].append(player_id)
        if story["signal"] != status:
            story["signal"] = ""
        summary.append({"player_id": player_id, "name": current["name"],
                        "from": previous, "to": status, "contradiction": c["contradiction"]})
    result["news"].extend(grouped_news.values())
    result["editorial_at"] = proposal["reviewed_at"]
    if "needs" in proposal:
        validate_needs(proposal["needs"])
        result["needs"] = copy.deepcopy(proposal["needs"])
    validate_snapshot(result)
    return result, {"proposal_id":pid,"editorial_at":result["editorial_at"],"changes":summary,
                    "events_added":len(changes),"news_added":len(grouped_news),"needs_changed":result["needs"]!=snapshot["needs"]}


def atomic_write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + ".tmp")
    temp.write_text(value, encoding="utf-8", newline="\n")
    temp.replace(path)


def formatted(obj):
    return json.dumps(obj, ensure_ascii=False, indent=2) + "\n"


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--proposal", type=pathlib.Path)
    cli.add_argument("--apply", action="store_true", help="Write snapshot and audit file")
    cli.add_argument("--check", action="store_true", help="Validate current snapshot only")
    args = cli.parse_args()
    if args.check == bool(args.proposal) or (args.check and args.apply):
        cli.error("Use --check or --proposal FILE [--apply]")
    try:
        snapshot = json.loads((ROOT / "data/editorial.json").read_text(encoding="utf-8"))
        if args.check:
            validate_snapshot(snapshot)
            print(f"Editorial snapshot valid: {len(snapshot['players'])} players, {len(snapshot['events'])} events")
            return 0
        require(args.proposal.stat().st_size <= 50000, "Proposal exceeds 50 KB")
        proposal = json.loads(args.proposal.read_text(encoding="utf-8"))
        result, summary = apply_proposal(snapshot, proposal)
        archive = ROOT / "data/editorial_proposals" / (proposal["proposal_id"] + ".json")
        require(not archive.exists(), "Proposal id already archived")
        if args.apply:
            atomic_write(ROOT / "data/editorial.json", formatted(result))
            atomic_write(ROOT / "public/snapshot.js", render_snapshot(result))
            atomic_write(archive, formatted(proposal))
        print(json.dumps({"mode":"apply" if args.apply else "preview", **summary}, ensure_ascii=False, indent=2))
        return 0
    except (ValueError, OSError, KeyError, TypeError) as exc:
        print(f"Editorial proposal rejected: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
