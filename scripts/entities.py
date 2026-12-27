"""Resolve a headline to roster IDs and flag unverified person-like mentions.

Short aliases are deliberately curated, not all last names. Never insert
unknown people into the roster or infer the identity behind unnamed headlines.
"""
from __future__ import annotations

import json
import pathlib
import re
import unicodedata

from market import norm

ROOT = pathlib.Path(__file__).resolve().parents[1]
RULES = json.loads((ROOT / "data/entity_aliases.json").read_text(encoding="utf-8"))

# Require two capitalized name components in explicit transaction context.
# This is a candidate heuristic, not identity resolution or a named entity model.
WORD = r"[A-ZÁÉÍÓÚÜÑ][a-záéíóúüñ]+(?:['’\-][A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)?"
NAME = rf"{WORD}(?:\s+(?:de la |del |de )?{WORD}){{1,2}}"
CONTEXT = re.compile(
    rf"(?i:\b(?:fichaje de|oferta(?: formal)? por|oferta a|negocia (?:por|con)|"
    rf"busca fichar a|busca a|quiere fichar a|oficializa a|contrataci[oó]n de|"
    rf"incorporaci[oó]n de|acuerdo (?:por|con)|descarta a|sondeo por))\s+({NAME})(?![\w])"
)
SUBJECT = re.compile(
    rf"(?:^|[:;]\s*)[¿\"“‘]?({NAME})\s+"
    rf"(?i:renueva|deja|no continuar[aá]|no seguir[aá]|define su futuro|"
    rf"se olvida|se acerca|se suma|se incorpora|es nuevo jugador|firma|fichar[aá])\b"
)


def has(text, alias):
    return bool(re.search(r"(?<!\w)" + re.escape(norm(alias)) + r"(?!\w)", norm(text)))


def short_match(title, alias):
    # Short alias must appear with capitalization in the headline. Avoid a
    # common mistake: matching a surname inside a different person's full name.
    def accentless(value):
        return "".join(c for c in unicodedata.normalize("NFKD", value.replace("’", "'"))
                       if not unicodedata.combining(c))
    folded = norm(alias)
    t = accentless(title)
    for m in re.finditer(r"(?<!\w)" + re.escape(accentless(alias)) + r"(?!\w)", t):
        prefix = t[:m.start()]
        previous = re.search(r"([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)\s+$", prefix)
        if previous and previous.group(1)[0].isupper() and norm(previous.group(1)) not in {
            "a", "de", "por", "con", "para", "la", "el", "uc", "cruzados",
            "catolica", "universidad", "oficial", "nuevo", "refuerzo", "tras",
        }:
            continue
        if norm(m.group()) == folded:
            return True
    return False


def identify(title, players, rules=RULES):
    matches = {}
    name_index = {}
    for p in players:
        aliases = list(dict.fromkeys([p["name"], *p.get("aliases", [])]))
        for a in aliases:
            if isinstance(a, str) and a:
                name_index.setdefault(norm(a), set()).add(p["id"])
    for p in players:
        aliases = [p["name"], *p.get("aliases", [])]
        if any(isinstance(a, str) and len(a.split()) >= 2 and
               len(name_index.get(norm(a), set())) == 1 and has(title, a)
               for a in aliases):
            matches[p["id"]] = "full"
    # If an unknown full name or another known player shares a surname,
    # use only the full match. The curated nickname/surname must be unique.
    short_index = {}
    for p in players:
        for a in rules.get("short_player_aliases", {}).get(p["id"], []):
            short_index.setdefault(norm(a), set()).add(p["id"])
    for p in players:
        if p["id"] in matches:
            continue
        for a in rules.get("short_player_aliases", {}).get(p["id"], []):
            surname_owners = {q["id"] for q in players if norm(q["name"]).endswith(" " + norm(a))}
            if len(short_index[norm(a)] | surname_owners) == 1 and short_match(title, a):
                matches[p["id"]] = "short_alias"
                break

    staff = rules.get("staff_names", [])
    blocked = rules.get("non_person_names", [])
    possible = []
    names = list(rules.get("unregistered_mentions", []))
    names = [name for name in names if has(title, name)]
    names.extend(m.group(1) for pattern in (CONTEXT, SUBJECT) for m in pattern.finditer(title))
    for name in names:
        name = " ".join(name.split())
        if any(has(name, s) for s in staff + blocked):
            continue
        if norm(name) in name_index or any(
            norm(name) in {norm(p["name"]), *(norm(a) for a in p.get("aliases", []))}
            for p in players if p["id"] in matches
        ):
            continue
        # A name with an explicitly configured non-person token is never
        # guessed from a truncated headline or all-caps acronym.
        if norm(name).split()[0] in {"la", "el", "los", "las", "club", "universidad", "deportes", "catolica", "cruzados", "liga", "mercado"}:
            continue
        if norm(name) not in {norm(x) for x in possible} and len(name) <= 100:
            possible.append(name)
    n = norm(title)
    staff_topic = bool(re.search(r"\b(?:nuevo dt|nuevo tecnico|contratacion del dt|"
        r"contratacion del entrenador|nuevo entrenador|despido del tecnico|"
        r"fin a su vinculo contractual)\b", n)) and any(has(title, s) for s in staff)
    other_team = bool(re.search(r"\b(?:se formo en (?:la )?uc|ex (?:jugador de la )?uc)\b", n)
                      and re.search(r"\b(?:primer|nuevo) fichaje de\b", n))
    if not matches and not possible and staff_topic:
        scope = "staff"
    elif not matches and other_team:
        scope = "other_team"
    elif matches or possible:
        scope = "player_market"
    else:
        scope = "unresolved"
    return {
        "player_ids": [p["id"] for p in players if p["id"] in matches],
        "match_methods": matches,
        "possible_names": possible[:8],
        "scope": scope,
    }


def match_players(title, players):
    return identify(title, players)["player_ids"]


def enrich_official(title, players, *, excerpt="", slug=""):
    """Use bounded metadata only if the title has no identified subject.

    The extract may contain background names, not the headline's protagonist.
    Supplemental associations always require review; never infer a player state.
    """
    result = identify(title, players)
    available = [field for field, value in (("excerpt", excerpt), ("slug", slug)) if value]
    result["metadata_available"] = available
    result["metadata_fields"] = []
    if result["player_ids"] or result["possible_names"] or result["scope"] != "unresolved":
        return result
    methods = {}
    possible = []
    # Slugs are lowercase, so only full/explicit multi-word aliases can match.
    if slug:
        slug_text = norm(re.sub(r"[-_]+", " ", slug))[:350]
        e = identify(slug_text, players)
        for pid, method in e["match_methods"].items():
            if method == "full":
                methods[pid] = "official_slug"
        if methods:
            result["metadata_fields"].append("slug")
    if excerpt:
        # Excerpts may mention multiple players. Preserve the ambiguity rather
        # than selecting the first name or claiming that the headline is about it.
        e = identify(excerpt[:700], players)
        excerpt_matches = {pid for pid, method in e["match_methods"].items() if method == "full"}
        for pid in excerpt_matches:
            methods.setdefault(pid, "official_excerpt")
        possible = e["possible_names"]
        if excerpt_matches or possible:
            result["metadata_fields"].append("excerpt")
    if methods or possible:
        result["player_ids"] = [p["id"] for p in players if p["id"] in methods]
        result["match_methods"] = methods
        result["possible_names"] = possible
        result["scope"] = "player_market"
    return result
