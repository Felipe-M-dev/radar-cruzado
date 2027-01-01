"""Rebuild the public coach index from the verified local archive and coach transfer ZIP.
No network or production writes. Only valid non-repeated portrait files are staged.
"""
import argparse
from collections import Counter
from datetime import date
import hashlib
import json
from pathlib import Path
import sys
import zipfile

from api_football_backfill import ROOT, Invalid, atomic_write, positive, q, read_response, require
from api_football_coaches import ARCHIVE, discover
from api_football_media import image_info, MAX

# Explicit aliases supported by the supplied profiles; do not merge by
# initials, surname or club alone. Evidence is rechecked on every build.


# Reviewed unique non-portrait: a generic club graphic, not the coach.
NON_PORTRAIT_HASHES = {"72f0bbb253ab54961cd5d66148e55aceb3e6bc9823da43e57a6e0812e5427430"}


def string(value):
    return value.strip() if isinstance(value, str) and value.strip() else None


def iso(value):
    if not isinstance(value, str):
        return None
    try:
        return date.fromisoformat(value).isoformat() if len(value) == 10 else None
    except ValueError:
        return None


def full_name(p):
    return " ".join(v for v in (string(p.get("firstname")), string(p.get("lastname"))) if v) or string(p.get("name"))


def aliases_for(profiles):
    aliases = {}
    primary, duplicate = profiles.get(647), profiles.get(25821)
    if primary and duplicate:
        require(full_name(primary) == "Daniel Óscar Garnero" and duplicate["name"] == "Daniel Garnero"
                and all(any(isinstance(c, dict) and (c.get("team") or {}).get("id") == 2994
                            for c in p.get("career") or []) for p in (primary, duplicate)),
                "Verificar alias Garnero")
        aliases[25821] = 647
    primary, duplicate = profiles.get(1167), profiles.get(23569)
    if primary and duplicate:
        require(full_name(primary) == full_name(duplicate) and iso((primary.get("birth") or {}).get("date")) == "1968-12-05"
                and primary.get("birth") == duplicate.get("birth") and primary.get("nationality") == duplicate.get("nationality"),
                "Verificar alias Sierra")
        aliases[23569] = 1167
    return aliases


def normalized_profile(p, cid):
    birth = p.get("birth") if isinstance(p.get("birth"), dict) else {}
    career = []
    for entry in p.get("career") or []:
        if not isinstance(entry, dict) or not isinstance(entry.get("team"), dict):
            continue
        t = entry["team"]
        start, end = iso(entry.get("start")), iso(entry.get("end"))
        if not positive(t.get("id")) or not string(t.get("name")) or (start and end and end < start):
            continue
        career.append({"team": t["id"], "name": t["name"].strip(), "start": start, "end": end, "sourceId": cid})
    return {"name": full_name(p), "nationality": string(p.get("nationality")),
            "birth": {"date": iso(birth.get("date")), "place": string(birth.get("place")), "country": string(birth.get("country"))},
            "career": career}


def read_bundle(path, expected):
    """Only read fixed, expected ZIP members; do not extract arbitrary paths."""
    with zipfile.ZipFile(path) as z:
        members = [m for m in z.infolist() if not m.is_dir()]
        names = [m.filename for m in members]
        require(len(set(names)) == len(names), "Entradas ZIP duplicadas")
        require(all(m.file_size <= MAX for m in members), "Archivo ZIP demasiado grande")
        require("coaches-report.json" in names, "Falta informe")
        manifest = json.loads(z.read("coaches-report.json"))
        require(manifest.get("schemaVersion") == 1, "Informe incompatible")
        rows = manifest.get("coaches")
        require(isinstance(rows, list) and all(isinstance(r, dict) and positive(r.get("id")) for r in rows), "IDs del informe inválidos")
        require(len(rows) == len(expected) and {r["id"] for r in rows} == expected, "Los IDs de la descarga no corresponden al archivo")
        profiles, media = {}, {}
        allowed = {"coaches-report.json"}
        for r in rows:
            cid = r["id"]
            n = f"raw/coachs/id-{cid}.json"
            allowed.add(n)
            require(n in names, f"Falta perfil {cid}")
            _, envelope = read_response(z.read(n), q("coachs", id=cid))
            require(r["profile"] == ("available" if envelope["results"] else "not-found"), "Estado de perfil incompatible")
            if envelope["results"]:
                profiles[cid] = envelope["response"][0]
            photo = r["photo"]
            if photo["state"] != "downloaded-review":
                continue
            require(photo.get("kind") == "coachs" and photo.get("id") == cid and photo["format"] in ("png", "jpg"), "Identidad de retrato incompatible")
            n = f"media/coachs/{cid}.{photo['format']}"
            allowed.add(n)
            require(photo["filename"] == n.rsplit("/", 1)[1] and n in names, "Falta retrato")
            raw = z.read(n)
            fmt, w, h = image_info(raw)
            digest = hashlib.sha256(raw).hexdigest()
            require((fmt, w, h, len(raw), digest) == ("."+photo["format"], photo["width"], photo["height"], photo["bytes"], photo["sha256"]),
                    "Retrato no coincide con el informe")
            media[cid] = (fmt, w, h, digest, raw)
        require(set(names) == allowed, "El ZIP contiene entradas no previstas")
    return profiles, media


def build(archive, bundle):
    matches = []
    rows, coverage = discover(archive, matches)
    profiles, media = read_bundle(bundle, {r["id"] for r in rows})
    aliases = aliases_for(profiles)
    hashes = Counter(v[3] for v in media.values())
    photos = {i: (m[0], m[4]) for i, m in media.items() if hashes[m[3]] == 1 and m[3] not in NON_PORTRAIT_HASHES and min(m[1], m[2]) >= 64}
    grouped = {}
    for r in rows:
        cid = r["id"]
        ident = aliases.get(cid, cid)
        grouped.setdefault(ident, []).append(r)
    coaches = []
    for cid, records in sorted(grouped.items()):
        ids = sorted(r["id"] for r in records)
        p = normalized_profile(profiles[cid], cid) if cid in profiles else {"name": records[0]["names"][0], "nationality": None, "birth": {}, "career": []}
        # Collapse exact duplicate spells only; do not infer the start/end of any
        # spell and keep provider variants with distinct dates visible.
        careers = {}
        names = {n for r in records for n in r["names"]}
        for i in ids:
            if i not in profiles:
                continue
            other = normalized_profile(profiles[i], i)
            names.update(v for v in (other["name"], profiles[i]["name"]) if v)
            for c in other["career"]:
                key = (c["team"], c["start"], c["end"])
                if key not in careers:
                    careers[key] = {**c, "sourceIds": []}
                    careers[key].pop("sourceId")
                careers[key]["sourceIds"].append(i)
        photo_id = next((i for i in [cid, *ids] if i in photos), None)
        coaches.append({"id": cid, "sourceIds": ids, "name": p["name"], "aliases": sorted(names),
                        "nationality": p["nationality"], "birth": p["birth"], "profileAvailable": cid in profiles,
                        "photo": f"historical-coaches/photos/{photo_id}{photos[photo_id][0]}" if photo_id else None,
                        "career": sorted(careers.values(), key=lambda c: (c["start"] or "", c["end"] or "", c["team"]), reverse=True)})
    ambiguous = 0
    for m in matches:
        for a in m["assignments"]:
            a["sourceId"] = a["coach"]
            a["coach"] = aliases.get(a["coach"], a["coach"])
        if len(m["assignments"]) == 2 and m["assignments"][0]["coach"] == m["assignments"][1]["coach"]:
            ambiguous += 2
            m["assignments"] = []
    assigned = [a for m in matches for a in m["assignments"]]
    coverage.update({"canonicalCoaches": len(coaches), "mergedAliases": len(aliases), "profiles": len(profiles),
                     "downloadedPhotos": len(media), "distinctPhotos": len(photos),
                     "sharedPhotoFiles": sum(hashes[v[3]] > 1 for v in media.values()),
                     "nonPortraitFiles": sum(v[3] in NON_PORTRAIT_HASHES for v in media.values()),
                     "aliasAmbiguousAssignments": ambiguous, "assignedTeamMatches": len(assigned),
                     "ucAssigned": sum(a["team"] == 2994 for a in assigned),
                     "canonicalUC": len({a["coach"] for a in assigned if a["team"] == 2994}),
                     "formations": sum(a["formation"] is not None for a in assigned)})
    data = {"schemaVersion": 1, "years": sorted({m["season"] for m in matches}, reverse=True),
            "coverage": coverage, "coaches": coaches, "matches": sorted(matches, key=lambda m: (m["date"] or "", m["id"]), reverse=True)}
    return data, photos


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bundle", type=Path)
    args = parser.parse_args()
    try:
        data, photos = build(ARCHIVE, args.bundle)
        dest = ROOT / "public" / "historical-coaches"
        for i, (fmt, raw) in photos.items():
            atomic_write(dest / "photos" / f"{i}{fmt}", raw)
        atomic_write(dest / "index.json", (json.dumps(data, ensure_ascii=False, separators=(",", ":"))+"\n").encode())
        print(json.dumps(data["coverage"], ensure_ascii=False, indent=2))
        return 0
    except (Invalid, ValueError, OSError, KeyError, TypeError, zipfile.BadZipFile) as e:
        print("REVISAR:", e, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
