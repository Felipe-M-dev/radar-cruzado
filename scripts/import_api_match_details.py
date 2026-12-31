"""Import the 34 UC 2024 fixture details as an independent reference archive."""
import argparse
import hashlib
import json
import re
from collections import Counter
from pathlib import Path
from import_api_football import read_inputs, require, count

TEAM = 2994
METRICS = {"minutes": ("games", "minutes"), "assists": ("goals", "assists"),
           "shots": ("shots", "total"), "shotsOn": ("shots", "on"),
           "passes": ("passes", "total"), "keyPasses": ("passes", "key"),
           "tackles": ("tackles", "total"), "interceptions": ("tackles", "interceptions"),
           "saves": ("goals", "saves"), "yellow": ("cards", "yellow"), "red": ("cards", "red")}
TEAM_METRICS = {"Total Shots": "shots", "Shots on Goal": "shotsOn", "Ball Possession": "possession",
                "Total passes": "passes", "Passes accurate": "accuratePasses",
                "Corner Kicks": "corners", "Fouls": "fouls", "Goalkeeper Saves": "saves",
                "Offsides": "offsides", "Shots off Goal": "shotsOff", "Blocked Shots": "shotsBlocked",
                "Shots insidebox": "shotsInside", "Shots outsidebox": "shotsOutside",
                "Passes %": "passAccuracy", "Yellow Cards": "yellowCards",
                "Red Cards": "redCards", "expected_goals": "expectedGoals"}


# Fixture-level player pass accuracy is a count of completed passes in this
# archive (not a percentage). Keep the count and derive a ratio in the UI.
INDIVIDUAL_METRICS = {**METRICS,
    "goals": ("goals", "total"), "conceded": ("goals", "conceded"),
    "blocks": ("tackles", "blocks"), "duels": ("duels", "total"),
    "duelsWon": ("duels", "won"), "dribbles": ("dribbles", "attempts"),
    "dribblesWon": ("dribbles", "success"), "dribbledPast": ("dribbles", "past"),
    "foulsDrawn": ("fouls", "drawn"), "foulsCommitted": ("fouls", "committed"),
    "penaltiesSaved": ("penalty", "saved"), "penaltiesScored": ("penalty", "scored"),
    "penaltiesMissed": ("penalty", "missed")}


def individual_record(row, fid):
    require(len(row["statistics"]) == 1, f"Ambiguous individual stats {fid}")
    s = row["statistics"][0]
    pid = row["player"]["id"]
    metrics = {k: count(s.get(group, {}).get(field), f"Individual {k}/{fid}/{pid}", nullable=True)
               for k, (group, field) in INDIVIDUAL_METRICS.items()}
    precise = s.get("passes", {}).get("accuracy")
    if precise is not None:
        require(isinstance(precise, str) and re.fullmatch(r"[0-9]+", precise), f"Invalid accurate passes {fid}/{pid}")
        precise = int(precise)
        require(metrics["passes"] is not None and precise <= metrics["passes"], f"Invalid accurate passes {fid}/{pid}")
    metrics["accuratePasses"] = precise
    rating = s["games"].get("rating")
    if rating is not None:
        require(isinstance(rating, str) and re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", rating), f"Invalid rating {fid}/{pid}")
        rating = float(rating)
        require(0 <= rating <= 10, f"Invalid rating {fid}/{pid}")
    metrics["rating"] = rating
    return {"sourceStatsId": pid, "name": row["player"]["name"],
            "position": s["games"]["position"], "metrics": metrics}


def individual_blocks(blocks, lineups, events, uc_stats, fid):
    result = {}
    for tid, block in blocks.items():
        lineup = display_lineup(lineups[tid], events, fid)
        roster = {p["id"]: p for p in lineup["players"]}
        # Reuse only the already verified UC alias from the original importer.
        rows = uc_stats if tid == TEAM else unique_by(block["players"], lambda r: r["player"]["id"])
        players, unmatched = {}, []
        for pid, row in rows.items():
            record = individual_record(row, fid)
            if pid not in roster:
                unmatched.append(record)
                continue
            require(not record["metrics"]["minutes"] or roster[pid]["played"],
                    f"Individual minutes without appearance {fid}/{pid}")
            players[str(pid)] = record
        result[str(tid)] = {"players": players, "unmatched": unmatched}
    return result


def read_archive(path):
    return json.loads(Path(path).read_text(encoding="utf-8").split("=", 1)[1].strip().rstrip(";"))


def unique_by(items, key):
    result = {}
    for item in items:
        k = key(item)
        require(k not in result, f"Duplicate identity: {k}")
        result[k] = item
    return result



def display_lineup(lineup, events, fid):
    """Keep source-lineup names and coordinates for either side, independent of UC aggregates."""
    team = lineup["team"]["id"]
    starters = [x["player"] for x in lineup["startXI"]]
    bench = [x["player"] for x in lineup["substitutes"]]
    require(len(starters) == 11, f"Starting XI {fid}/{team}")
    roster = unique_by(starters + bench, lambda p: p["id"])
    require(all(type(i) is int and i > 0 for i in roster), f"Invalid lineup ID {fid}/{team}")
    require(all(isinstance(p["name"], str) and p["name"].strip() for p in roster.values()),
            f"Invalid lineup name {fid}/{team}")
    start = {p["id"] for p in starters}
    active, played = set(start), set(start)
    for e in events:
        if e["team"] != team or e["type"] != "subst":
            continue
        out, incoming = e["playerId"], e["otherId"]
        require(out in active and incoming in roster and incoming not in played,
                f"Invalid substitution {fid}/{team}")
        active.remove(out)
        active.add(incoming)
        played.add(incoming)
    return {"team": team, "formation": lineup["formation"], "coach": lineup["coach"]["name"],
            "players": [{"id": p["id"], "name": p["name"], "number": p["number"],
                         "position": p["pos"], "grid": p["grid"], "started": p["id"] in start,
                         "played": p["id"] in played} for p in roster.values()]}

def historical_venue(fixture):
    """Use the venue from the match response, never the current home stadium."""
    venue = fixture.get("venue")
    if venue is None:
        return {"id": None, "name": None, "city": None}
    require(isinstance(venue, dict), "Invalid venue")
    vid = venue.get("id")
    require(vid is None or (type(vid) is int and vid > 0), "Invalid venue ID")
    def name(field):
        value = venue.get(field)
        require(value is None or isinstance(value, str), f"Invalid venue {field}")
        return value.strip() or None if value is not None else None
    return {"id": vid, "name": name("name"), "city": name("city")}


def build_archive(raw, archive):
    require(archive["season"] == 2024 and archive["team"] == TEAM, "Wrong reference archive")
    expected = {m["id"]: m for m in archive["matches"] if TEAM in (m["home"], m["away"])}
    require(len(expected) == 34 and set(raw) == {f"{i}.json" for i in expected}, "Incomplete or unexpected fixture set")
    names = {}
    matches = []
    issues = []
    for fid, ref in sorted(expected.items(), key=lambda x: (x[1]["date"], x[0])):
        content = raw[f"{fid}.json"]
        d = json.loads(content)
        require(d["get"] == "fixtures" and str(d["parameters"].get("id")) == str(fid)
                and not d["errors"] and d["results"] == 1 and len(d["response"]) == 1
                and d["paging"] == {"current": 1, "total": 1}, f"Invalid envelope {fid}")
        m = d["response"][0]
        f, league = m["fixture"], m["league"]
        require(f["id"] == fid and f["date"] == ref["date"] and league["season"] == 2024
                and league["id"] == ref["competition"] and league["round"] == ref["round"]
                and f["status"]["short"] in ("FT", "AET", "PEN")
                and m["teams"]["home"]["id"] == ref["home"] and m["teams"]["away"]["id"] == ref["away"]
                and m["goals"]["home"] == ref["hg"] and m["goals"]["away"] == ref["ag"], f"Fixture mismatch {fid}")
        penalty = m["score"]["penalty"]
        require((None if penalty["home"] is None and penalty["away"] is None else
                 [penalty["home"], penalty["away"]]) == ref["penalties"], f"Penalty mismatch {fid}")
        lineups = unique_by(m["lineups"], lambda x: x["team"]["id"])
        require(set(lineups) == {ref["home"], ref["away"]}, f"Lineup teams {fid}")
        lineup = lineups[TEAM]
        starters = [x["player"] for x in lineup["startXI"]]
        bench = [x["player"] for x in lineup["substitutes"]]
        require(len(starters) == 11, f"Starting XI {fid}")
        roster = unique_by(starters + bench, lambda x: x["id"])
        require(all(type(i) is int and i > 0 for i in roster), f"Invalid lineup ID {fid}")
        start = {x["id"] for x in starters}
        active, played = set(start), set(start)
        goals, assists = Counter(), Counter()
        events = []
        for e in m["events"]:
            tid, p, a = e["team"]["id"], e["player"]["id"], e["assist"]["id"]
            require(tid in lineups, f"Unknown event team {fid}")
            events.append({"team": tid, "minute": e["time"]["elapsed"], "extra": e["time"]["extra"],
                           "type": e["type"], "detail": e["detail"], "player": e["player"]["name"],
                           "other": e["assist"]["name"], "playerId": p, "otherId": a})
            if tid != TEAM:
                continue
            if e["type"] == "subst":
                require(p in active and a in roster and a not in played, f"Invalid substitution {fid}")
                active.remove(p)
                active.add(a)
                played.add(a)
            elif e["type"] == "Goal":
                require(e["detail"] in ("Normal Goal", "Penalty") and p in played, f"Unresolved goal {fid}")
                goals[p] += 1
                if a is not None:
                    require(a in played and a != p, f"Invalid assist {fid}")
                    assists[a] += 1
        require(sum(goals.values()) == (ref["hg"] if ref["home"] == TEAM else ref["ag"]), f"Goal mismatch {fid}")
        blocks = unique_by(m["players"], lambda x: x["team"]["id"])
        require(not blocks or set(blocks) == set(lineups), f"Player block teams {fid}")
        raw_stats = unique_by(blocks.get(TEAM, {}).get("players", []), lambda x: x["player"]["id"])
        # The same goalkeeper has two IDs in this provider. Match-specific
        # name, unique shirt number and keeper position must all agree.
        if 352295 in raw_stats:
            row = raw_stats[352295]
            g = row["statistics"][0]["games"]
            target = roster.get(311291, {})
            require(311291 not in raw_stats and target.get("name") == "T. Gillier"
                    and row["player"]["name"] == "Thomas Gillier" and target.get("number") == 13
                    and g["number"] == 13 and g["position"] == "G"
                    and sum(x["number"] == 13 for x in roster.values()) == 1, f"Gillier identity {fid}")
            raw_stats[311291] = raw_stats.pop(352295)
        for pid in raw_stats.keys() - roster.keys():
            row = raw_stats[pid]
            require(pid == 0 and row["statistics"][0]["games"]["minutes"] in (None, 0), f"Unknown player stats {fid}/{pid}")
            issues.append({"fixture": fid, "sourceId": pid, "reason": "Unresolved ID; no participation transferred"})
        players = []
        for pid, p in roster.items():
            row = raw_stats.get(pid)
            name = row["player"]["name"] if row else p["name"]
            if pid not in names or len(name) > len(names[pid]):
                names[pid] = name
            record = {"id": pid, "number": p["number"], "position": p["pos"], "grid": p["grid"],
                      "started": pid in start, "played": pid in played, "goals": goals[pid],
                      "assistEvents": assists[pid], "sourceStatsId": row["player"]["id"] if row else None,
                      "metrics": {}}
            if row:
                require(len(row["statistics"]) == 1, f"Ambiguous player stats {fid}/{pid}")
                stats = row["statistics"][0]
                metrics = {k: count(stats[group][field], f"Metric {k}/{fid}/{pid}", nullable=True)
                           for k, (group, field) in METRICS.items()}
                require(not metrics["minutes"] or pid in played, f"Minutes without appearance {fid}/{pid}")
                require(metrics["assists"] is None or metrics["assists"] == assists[pid], f"Assist conflict {fid}/{pid}")
                record["metrics"] = metrics
                if stats["games"]["position"] == "G":
                    record["position"] = "G"
            players.append(record)
        collective = unique_by(m["statistics"], lambda x: x["team"]["id"])
        require(not collective or set(collective) == set(lineups), f"Team stats {fid}")
        team_stats = {}
        for tid, block in collective.items():
            metrics = unique_by(block["statistics"], lambda x: x["type"])
            values = {}
            for label, key in TEAM_METRICS.items():
                v = metrics.get(label, {}).get("value")
                if key in ("possession", "passAccuracy") and v is not None:
                    require(isinstance(v, str) and re.fullmatch(r"[0-9]{1,3}%", v), f"Invalid {key}")
                    v = int(v[:-1])
                    require(v <= 100, f"Invalid {key}")
                if key == "expectedGoals" and v is not None:
                    require(isinstance(v, str) and re.fullmatch(r"[0-9]{1,3}(?:\.[0-9]{1,6})?", v), "Invalid expectedGoals")
                    values[key] = float(v)
                else:
                    values[key] = count(v, f"Team metric {key}/{fid}", nullable=True)
            team_stats[str(tid)] = values
        matches.append({"id": fid, "venue": historical_venue(f), "formation": lineup["formation"], "coach": lineup["coach"]["name"],
                        "players": players, "events": events, "teamStats": team_stats,
                        "lineups": [display_lineup(lineups[tid], events, fid) for tid in (ref["home"], ref["away"])],
                        "individualStats": individual_blocks(blocks, lineups, events, raw_stats, fid),
                        "sha256": hashlib.sha256(content).hexdigest()})
    # Prefer names from the season endpoint only for identical IDs.
    for p in archive["players"]:
        if p["id"] in names and len(p["name"]) > len(names[p["id"]]):
            names[p["id"]] = p["name"]
    return {"schemaVersion": 2, "season": 2024, "provider": "API-Football", "team": TEAM,
            "identityAliases": [{"lineupId": 311291, "statsId": 352295, "name": "Thomas Gillier"}],
            "issues": issues, "players": [{"id": i, "name": n} for i, n in sorted(names.items())],
            "matches": matches}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input")
    parser.add_argument("--archive", default="public/api-football-data.mjs")
    parser.add_argument("--output", default="public/api-match-details-data.mjs")
    args = parser.parse_args()
    result = build_archive(read_inputs(args.input), read_archive(args.archive))
    # One compact line per fixture keeps the generated snapshot small and diffable.
    head = {k: v for k, v in result.items() if k != "matches"}
    output = "export const apiMatchDetails = " + json.dumps(head, ensure_ascii=False, indent=2)[:-2]
    output += ',\n  "matches": [\n' + ",\n".join("    " + json.dumps(m, ensure_ascii=False, separators=(",", ":")) for m in result["matches"]) + "\n  ]\n};\n"
    Path(args.output).write_text(output, encoding="utf-8")
    print(f"Imported {len(result['matches'])} fixtures, {len(result['players'])} lineup identities")


if __name__ == "__main__":
    main()
