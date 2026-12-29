"""Convert locally downloaded API-Football files into a reference archive.

No network, credentials, or editorial writes. Only explicit selected fields
are exported; raw responses stay outside the public site.
"""
import argparse
from collections import Counter, defaultdict
from datetime import datetime
import hashlib
import json
from pathlib import Path
import zipfile

TEAM = 2994
LEAGUE = 265
CUP = 267
SUDAMERICANA = 11
SOURCE = "https://www.api-football.com/"
LABELS = {LEAGUE: "Primera División", CUP: "Copa Chile", SUDAMERICANA: "CONMEBOL Sudamericana"}
METRICS = {"played": ("games", "appearences"), "starts": ("games", "lineups"),
           "minutes": ("games", "minutes"), "goals": ("goals", "total"),
           "assists": ("goals", "assists"), "yellow": ("cards", "yellow"),
           "red": ("cards", "red"), "yellowRed": ("cards", "yellowred")}
# Reviewed candidates only; do not transfer statistics to a different season.
LINKS = {
    6529: ("zampedri", "Fernando Matías Zampedri"),
    11764: ("ampuero", "Erwin Branco Ampuero Vera"),
    143574: ("montes", "Clemente José Montes Barroilhet"),
    195804: ("canales", "Alfred Jeafran Canales Céspedes"),
    11604: ("farias", "Carlos Agustín Farías"),
    408941: ("rossel", "Juan Francisco Rossel Corozo"),
    408865: ("corral", "Diego Corral Contreras"),
    11850: ("gonzalez-d", "Daniel Enrique Gónzalez Orellana"),
    362877: ("gonzalez-b", "Bryan David González Guzmán"),
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def count(v, label, nullable=False):
    require((nullable and v is None) or (type(v) is int and v >= 0), label)
    return v


def read_inputs(path):
    path = Path(path)
    if path.is_dir():
        return {f.name: f.read_bytes() for f in path.glob("*.json")}
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        require(len(names) == len(set(names)), "Duplicate archive member")
        return {n: z.read(n) for n in names if "/" not in n and n.endswith(".json")}


def envelope(raw, filename, endpoint, season, league, team=None, page=None):
    data = json.loads(raw[filename])
    expected = {"season": season, "league": league}
    if team is not None:
        expected["team"] = team
    if page is not None:
        expected["page"] = page
    require(data["get"] == endpoint and all(str(data["parameters"].get(k)) == str(v)
            for k, v in expected.items()), "Wrong query: " + filename)
    require(not data["errors"], "API error: " + filename)
    require(isinstance(data["response"], list) and data["results"] == len(data["response"]),
            "Invalid result count: " + filename)
    paging = data["paging"]
    require(paging["current"] == (page or 1) and type(paging["total"]) is int
            and paging["total"] >= paging["current"], "Invalid paging: " + filename)
    if page is None:
        require(paging["total"] == 1, "Incomplete non-player endpoint: " + filename)
    return data


def fixture_rows(data, league, season, teams, ids, uc_only=False):
    rows = []
    for m in data["response"]:
        f, l, t = m["fixture"], m["league"], m["teams"]
        ident = count(f["id"], "Fixture id")
        require(ident > 0 and ident not in ids, "Duplicate fixture")
        ids.add(ident)
        require(l["id"] == league and l["season"] == season, "Fixture competition mismatch")
        h, a = (count(t[k]["id"], "Team id") for k in ("home", "away"))
        require(h > 0 and a > 0 and h != a, "Invalid team pairing")
        for key, tid in (("home", h), ("away", a)):
            require(isinstance(t[key]["name"], str) and t[key]["name"].strip(), "Missing team name")
            teams.setdefault(tid, t[key]["name"])
        if uc_only and TEAM not in (h, a):
            continue
        status = f["status"]["short"]
        if league == LEAGUE:
            require(status == "FT", "Unfinished league fixture")
        if status not in ("FT", "AET", "PEN"):
            continue
        dt = datetime.fromisoformat(f["date"])
        require(dt.tzinfo is not None and dt.year == season, "Invalid played date")
        hg, ag = (count(m["goals"][k], "Final score") for k in ("home", "away"))
        pen = None
        if status == "PEN":
            pen = [count(m["score"]["penalty"][k], "Penalty score") for k in ("home", "away")]
            require(pen[0] != pen[1], "Tied penalty shootout")
        rows.append({"id": ident, "competition": league, "date": f["date"], "round": l["round"],
                     "home": h, "away": a, "hg": hg, "ag": ag, "penalties": pen})
    return sorted(rows, key=lambda m: (m["date"], m["id"]), reverse=True)


def standings_rows(data, fixtures, teams, season):
    require(len(data["response"]) == 1, "Missing standings")
    league = data["response"][0]["league"]
    require(league["id"] == LEAGUE and league["season"] == season and len(league["standings"]) == 1,
            "Wrong standings scope")
    agg = defaultdict(lambda: [0] * 6)
    pairs = Counter()
    for m in fixtures:
        pairs[m["home"], m["away"]] += 1
        for t, g, c in ((m["home"], m["hg"], m["ag"]), (m["away"], m["ag"], m["hg"])):
            v = agg[t]
            for i, n in enumerate((1, int(g > c), int(g == c), int(g < c), g, c)):
                v[i] += n
    # Chile's Primera División 2022–2024 uses a single double round robin.
    require(len(agg) == 16 and len(fixtures) == 240
            and set(pairs) == {(h, a) for h in agg for a in agg if h != a}
            and all(v == 1 for v in pairs.values()), "Incomplete league round robin")
    rows, seen = [], set()
    for r in league["standings"][0]:
        tid = r["team"]["id"]
        require(tid in agg and tid not in seen, "Duplicate/unknown standings team")
        seen.add(tid)
        a = r["all"]
        vals = [count(a[k], k) for k in ("played", "win", "draw", "lose")] + [
            count(a["goals"][k], k) for k in ("for", "against")]
        require(vals == agg[tid] and r["goalsDiff"] == vals[4] - vals[5], "Table/result mismatch")
        rows.append({"team": tid, "rank": count(r["rank"], "Rank"), "points": count(r["points"], "Points"),
                     "played": vals[0], "wins": vals[1], "draws": vals[2], "losses": vals[3],
                     "gf": vals[4], "ga": vals[5], "gd": r["goalsDiff"]})
    require(seen == set(agg) and TEAM in seen and sorted(r["rank"] for r in rows) == list(range(1,len(rows)+1)),
            "Incomplete standings")
    return sorted(rows, key=lambda r:r["rank"])


def players_rows(raw, season, max_matches):
    rows, ids, pages, expected, blocked = [], set(), [], None, []
    for filename in sorted(n for n in raw if n.startswith("players-page") and n.endswith(".json")):
        page = int(filename.removeprefix("players-page").removesuffix(".json"))
        record = json.loads(raw[filename])
        if record.get("errors"):
            # Explicit free-plan restriction is retained as a coverage limitation, never data.
            require(record.get("get") == "players" and all(str(record.get("parameters", {}).get(k)) == str(v)
                    for k,v in {"team":TEAM,"league":LEAGUE,"season":season,"page":page}.items())
                    and isinstance(record["errors"], dict) and set(record["errors"]) == {"plan"}
                    and not record["response"], "Unexpected player response failure")
            blocked.append(page)
            continue
        data = envelope(raw, filename, "players", season, LEAGUE, TEAM, page)
        total = data["paging"]["total"]
        require(expected is None or total == expected, "Inconsistent page total")
        expected = total
        pages.append(page)
        for item in data["response"]:
            p = item["player"]
            pid = count(p["id"], "Player id")
            require(pid > 0 and pid not in ids, "Duplicate player id")
            ids.add(pid)
            stats = [s for s in item["statistics"] if s["team"]["id"] == TEAM
                     and s["league"]["id"] == LEAGUE and s["league"]["season"] == season]
            require(len(stats) == 1, "Ambiguous player competition record")
            s = stats[0]
            name = " ".join(str(p.get(k) or "").strip() for k in ("firstname", "lastname")).strip()
            require(bool(name), "Missing player name")
            metrics = {k: count(s.get(group, {}).get(field), k, True) for k,(group,field) in METRICS.items()}
            pj, starts, minutes = (metrics[k] for k in ("played", "starts", "minutes"))
            require(pj is None or pj <= max_matches, "Too many appearances")
            require(starts is None or pj is None or starts <= pj, "Starts exceed appearances")
            require(minutes is None or pj is None or minutes <= pj * 120, "Invalid minutes")
            # A name match alone is deliberately not a canonical identity merge.
            candidate = LINKS.get(pid)
            rows.append({"id": pid, "name": name, "position": s["games"].get("position"),
                         "localCandidate": candidate[0] if candidate and name == candidate[1] else None,
                         "metrics": metrics})
    require(expected is not None and sorted(pages) == list(range(1,len(pages)+1))
            and all(p not in pages and p <= expected for p in blocked), "Invalid player page sequence")
    return rows, {"pages": sorted(pages), "expectedPages": expected, "blockedPages": sorted(blocked),
                  "records": len(rows), "positiveAppearances": sum((r["metrics"]["played"] or 0)>0 for r in rows),
                  "zeroAppearances": sum(r["metrics"]["played"] == 0 for r in rows),
                  "unknownAppearances": sum(r["metrics"]["played"] is None for r in rows)}


def build(raw, season):
    teams, ids = {}, set()
    matches, audit = [], {}
    for name, league in (("fixtures.json", LEAGUE), ("copa-chile-fixtures.json", CUP),
                         ("sudamericana-fixtures.json", SUDAMERICANA)):
        d = envelope(raw, name, "fixtures", season, league, TEAM if league == SUDAMERICANA else None)
        matches += fixture_rows(d, league, season, teams, ids, uc_only=league != LEAGUE)
        audit[str(league)] = len(d["response"])
    league_matches = [m for m in matches if m["competition"] == LEAGUE]
    table = standings_rows(envelope(raw, "standings.json", "standings", season, LEAGUE),
                           league_matches, teams, season)
    players, coverage = players_rows(raw, season, next(r["played"] for r in table if r["team"] == TEAM))
    teams = {str(t): teams[t] for t in sorted({m[k] for m in matches for k in ("home","away")})}
    return {"schemaVersion": 1, "season": season, "provider": "API-Football", "source": SOURCE,
            "team": TEAM, "competitions": LABELS, "teams": teams, "matches": matches, "standings": table,
            "players": players, "coverage": coverage, "downloadCounts": audit,
            "inputHashes": {n: hashlib.sha256(raw[n]).hexdigest() for n in sorted(raw)}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", help="ZIP or directory containing downloaded JSON")
    parser.add_argument("--season", type=int, required=True, choices=(2022,2023,2024))
    parser.add_argument("--output", type=Path, required=True, help="Independent generated .mjs file")
    args = parser.parse_args()
    archive = build(read_inputs(args.source), args.season)
    content = "export const apiFootballArchive = " + json.dumps(archive, ensure_ascii=False, indent=2) + ";\n"
    args.output.write_text(content, encoding="utf-8")
    print(json.dumps(archive["coverage"], ensure_ascii=False))
    print("League reconciled:", len(archive["standings"]), "teams;", len(archive["matches"]), "exported matches")


if __name__ == "__main__":
    main()
