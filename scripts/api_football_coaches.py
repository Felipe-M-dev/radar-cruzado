"""Collect coach profiles and portraits from the exact IDs in the historical archive."""
import argparse
from collections import Counter
import json
import os
import re
from pathlib import Path
import sys

from api_football_backfill import (
    Cache, Client, DEFAULT_ROOT, ROOT, Invalid, Paused, atomic_write, positive, q, require, TEAM
)
from api_football_media import fetch as fetch_media, summarize, gallery

ARCHIVE = ROOT / "public" / "historical-data"
FINAL = {"FT", "AET", "PEN"}


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def signature(m):
    return (
        m.get("id"), m.get("season"), m.get("home"), m.get("away"),
        m.get("competition"), m.get("round"), m.get("date"), m.get("played"),
        (m.get("status") or {}).get("short"),
        (m.get("goals") or {}).get("home"), (m.get("goals") or {}).get("away")
    )


def scored(m):
    return (
        m.get("played") is True and (m.get("status") or {}).get("short") in FINAL
        and all(type(v) is int and v >= 0 for v in signature(m)[-2:])
    )


def discover(archive, observations=None):
    """Use each compatible final fixture once; never join coaches by name."""
    years = [row["season"] for row in read_json(archive / "index.json")["seasons"]]
    require(len(set(years)) == len(years) and all(type(y) is int and 1900 <= y <= 2100 for y in years),
            "Temporadas inválidas")
    fixtures, conflicts = {}, set()
    for year in years:
        season = read_json(archive / "seasons" / f"{year}.json")
        require(season["season"] == year, "Temporada incompatible")
        for source in season["fixtures"]:
            m = {**source, "season": source.get("season", year)}
            i = m.get("id")
            require(positive(i), "ID de partido inválido")
            if m["season"] != year or (i in fixtures and signature(fixtures[i]) != signature(m)):
                conflicts.add(i)
            elif i not in fixtures:
                fixtures[i] = m
    coaches, coverage = {}, Counter()
    for i, m in fixtures.items():
        if i in conflicts or not scored(m):
            continue
        coverage["finalFixtures"] += 1
        teams = (m["home"], m["away"])
        require(all(positive(t) for t in teams) and teams[0] != teams[1], "Equipos inválidos")
        coverage["teamMatches"] += 2
        coverage["ucMatches"] += int(TEAM in teams)
        observation = {k: m.get(k) for k in ("id", "season", "home", "away", "competition", "round", "date", "played", "goals", "status")}
        observation.update(detail=False, assignments=[])
        if observations is not None:
            observations.append(observation)
        if not m.get("detail"):
            continue
        path = archive / "details" / str(m["season"]) / f"{i}.json"
        if not path.is_file():
            continue
        d = read_json(path)
        if signature(d["match"]) != signature(m):
            continue
        coverage["compatibleDetails"] += 1
        observation["detail"] = True
        assignments = []
        for team in teams:
            lines = [line for line in d.get("lineups", []) if line.get("team") == team]
            c = lines[0].get("coach") if len(lines) == 1 else None
            if not isinstance(c, dict) or not positive(c.get("id")) or not isinstance(c.get("name"), str) or not c["name"].strip():
                continue
            formation = lines[0].get("formation")
            if not isinstance(formation, str) or not re.fullmatch(r"[1-9](?:-[1-9]){1,4}", formation) or sum(map(int, formation.split("-"))) != 10:
                formation = None
            assignments.append((team, c["id"], c["name"].strip(), formation))
        if len(assignments) == 2 and assignments[0][1] == assignments[1][1]:
            coverage["ambiguousAssignments"] += 2
            continue
        for team, cid, name, formation in assignments:
            observation["assignments"].append({"team": team, "coach": cid, "formation": formation})
            row = coaches.setdefault(cid, {"id": cid, "names": set(), "teams": set(), "seasons": set(), "matches": 0, "ucMatches": 0})
            row["names"].add(name)
            row["teams"].add(team)
            row["seasons"].add(m["season"])
            row["matches"] += 1
            row["ucMatches"] += int(team == TEAM)
            coverage["assignedTeamMatches"] += 1
            coverage["ucAssigned"] += int(team == TEAM)
    rows = [{**r, "names": sorted(r["names"]), "teams": sorted(r["teams"]),
             "seasons": sorted(r["seasons"], reverse=True)} for r in coaches.values()]
    return sorted(rows, key=lambda r: (-r["ucMatches"], -r["matches"], r["id"])), {
        **coverage, "conflictingFixtures": len(conflicts), "coachIds": len(rows),
        "ucCoachIds": sum(r["ucMatches"] > 0 for r in rows)
    }


def chosen_rows(rows, scope):
    return [r for r in rows if scope == "all" or r["ucMatches"] > 0]


def photo_rows(rows):
    # Separate media subtree; do not write the player's media inventory.
    return [{"kind": "coachs", "id": r["id"], "names": r["names"],
             "uc": r["ucMatches"] > 0, "local": False} for r in rows]


def report(cache, rows, coverage, write=False):
    media = {r["id"]: r for r in summarize(cache, photo_rows(rows))}
    output = []
    for r in rows:
        profile = cache.get(q("coachs", id=r["id"]))
        status = "pending" if profile is None else "available" if profile["results"] else "not-found"
        output.append({**r, "profile": status, "photo": media[r["id"]]})
    print("Identidades del archivo:", coverage["coachIds"], "| UC:", coverage["ucCoachIds"])
    print("Asignaciones con DT:", coverage.get("assignedTeamMatches", 0), "/", coverage.get("teamMatches", 0),
          "| UC:", coverage.get("ucAssigned", 0), "/", coverage.get("ucMatches", 0))
    print("Perfiles:", dict(Counter(r["profile"] for r in output)))
    print("Retratos:", dict(Counter(r["photo"]["state"] for r in output)))
    if write:
        path = cache.root / "coaches-report.json"
        require(cache.root in path.resolve().parents, "Salida fuera de caché")
        atomic_write(path, json.dumps({"schemaVersion": 1, "coverage": coverage, "coaches": output},
                                      ensure_ascii=False, indent=2).encode())
        # Only the coach gallery; leave the existing media manifest untouched.
        html_path = cache.root / "media" / "coaches.html"
        require(cache.root in html_path.resolve().parents, "Salida fuera de caché")
        atomic_write(html_path, gallery(list(media.values())).replace("<option>players</option>", "<option>players</option><option>coachs</option>").encode())
        print("Informe local:", path)
    return output


def fetch_profiles(cache, rows, client):
    """Prefer UC and then the most frequently observed coach IDs."""
    with cache.locked():
        for r in rows:
            client.get(q("coachs", id=r["id"]))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("plan", "fetch", "photos", "report"))
    parser.add_argument("--root", type=Path, default=DEFAULT_ROOT)
    parser.add_argument("--scope", choices=("uc", "all"), default="all")
    parser.add_argument("--max-requests", type=int, default=100)
    parser.add_argument("--interval", type=float, default=2)
    parser.add_argument("--daily-reserve", type=int, default=150)
    parser.add_argument("--retry-missing", action="store_true", help="Revisar retratos previamente ausentes")
    parser.add_argument("--retry-invalid", action="store_true", help="Revisar retratos previamente inválidos")
    args = parser.parse_args(argv)
    try:
        require(1 <= args.max_requests <= 1000 and 2 <= args.interval <= 120 and 1 <= args.daily_reserve <= 7500,
                "Presupuesto, intervalo o reserva inválidos")
        rows, coverage = discover(ARCHIVE)
        cache = Cache(args.root)
        chosen = chosen_rows(rows, args.scope)
        code = 0
        if args.command == "fetch":
            key = os.environ.get("API_FOOTBALL_KEY", "").strip()
            require(bool(key), "Configura API_FOOTBALL_KEY en el entorno")
            client = Client(cache, key, args.max_requests, args.interval, args.daily_reserve)
            try:
                fetch_profiles(cache, chosen, client)
            except Paused as e:
                print("Pausado:", e)
                code = 2
            print("Consultas intentadas:", client.attempts)
        elif args.command == "photos":
            try:
                print("Intentos de retratos:", fetch_media(cache, photo_rows(chosen), args.max_requests,
                      args.interval, retry=args.retry_missing, retry_invalid=args.retry_invalid))
            except Paused as e:
                print("Pausado:", e)
                code = 2
        # Reports always cover all identified IDs, even for a UC-only download.
        report(cache, rows, coverage, write=args.command != "plan")
        return code
    except (Invalid, OSError, ValueError, KeyError, TypeError) as e:
        print("REVISAR:", e, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
