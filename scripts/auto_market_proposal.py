"""Prepare a conservative market proposal for human review; never publish to D1.

Only exact, unambiguous headlines with an independently re-read original URL
are eligible. Aggregator links, direct social posts not read by this tool,
uncertain identities, conflicts and incomplete provenance stay in the queue.
"""
from __future__ import annotations

import argparse
import datetime as dt
from html.parser import HTMLParser
import json
import pathlib
import re
import sys
import urllib.parse
import urllib.request

from apply_editorial import (EVIDENCE, apply_proposal, formatted, is_official_link,
                             require, stable_id, timestamp, validate_snapshot)
from entities import identify
from ingest import clean_title, parse_wordpress, USER_AGENT, MAX_BYTES, stamp
from market import classify, norm

ROOT = pathlib.Path(__file__).resolve().parents[1]
CLUB = r"(?:universidad catolica|la uc|cruzados)"
PRESS = {
    "cooperativa.cl": "Cooperativa Deportes",
    "redgol.cl": "RedGol",
    "latercera.com": "La Tercera",
    "adnradio.cl": "ADN",
    "biobiochile.cl": "BioBioChile",
    "encancha.cl": "En Cancha",
    "espaciocruzado.cl": "Espacio Cruzado",
    "ellitoral.com": "El Litoral",
}
# Use only forward transitions that this narrow set of title patterns supports.
PENDING = {"rumor", "negociacion", "acuerdo"}
TRANSITIONS = {
    "oficial": PENDING,
    "acuerdo": {"rumor", "negociacion"},
    "renovacion_oficial": {"vigente", "renovacion_pendiente"},
    "salida_oficial": {"vigente", "oficial", "renovacion_oficial",
                       "renovacion_pendiente", "salida_reportada"},
    "salida_reportada": {"vigente", "oficial", "renovacion_oficial",
                         "renovacion_pendiente"},
}


def source_host(url):
    try:
        u = urllib.parse.urlsplit(url)
        if (u.scheme != "https" or not u.hostname or u.username or u.password
                or u.port not in (None, 443) or not u.path.strip("/") or len(url) > 1500):
            return None
        return u.hostname.removeprefix("www.")
    except (TypeError, ValueError, AttributeError):
        return None


def canonical(url):
    if not source_host(url):
        return ""
    u = urllib.parse.urlsplit(url)
    query = urllib.parse.parse_qsl(u.query, keep_blank_values=True)
    query = [(k, v) for k, v in query if not k.lower().startswith("utm_")
             and k.lower() not in {"fbclid", "gclid"}]
    return source_host(url) + u.path.rstrip("/") + ("?" + urllib.parse.urlencode(sorted(query)) if query else "")


def title_claim(title, player, official):
    """Full title templates, not a keyword classifier; reject all trailing qualifiers."""
    if not isinstance(title, str) or any(c in title for c in "?¿"):
        return None
    name = re.escape(norm(player["name"]))
    t = norm(title).strip("¡! .")
    if official:
        patterns = {
            "oficial": [rf"{CLUB} oficializa a {name}",
                        rf"{name} es (?:nuevo jugador|nuevo refuerzo) de {CLUB}",
                        rf"{name} se (?:incorpora|suma) a {CLUB}"],
            "renovacion_oficial": [rf"{name} renueva(?: su contrato)? con {CLUB}",
                                  rf"{name} (?:extiende|prolonga) su (?:contrato|vinculo) con {CLUB}",
                                  rf"{CLUB} (?:anuncia|oficializa) la renovacion de {name}"],
            "salida_oficial": [rf"{name} no (?:continuara|seguira) en {CLUB}",
                               rf"{CLUB} despide a {name}"],
        }
    else:
        patterns = {
            "acuerdo": [rf"{CLUB} (?:cerro|cierra|abrocho|abrocha) (?:el|un) fichaje de {name}",
                        rf"{CLUB} (?:cerro|cierra|abrocho|abrocha) el fichaje del (?:volante|defensor|delantero|arquero|lateral|extremo) {name}",
                        rf"{CLUB} (?:cerro|cierra|llego a) un acuerdo (?:por|con) {name}"],
            "salida_reportada": [rf"{name} no (?:continuara|seguira) en {CLUB}",
                                 rf"{name} deja {CLUB}"],
        }
    for status, rules in patterns.items():
        if any(re.fullmatch(rule, t) for rule in rules):
            return status
    return None


class NoOtherHost(urllib.request.HTTPRedirectHandler):
    """Never follow a redirect out of the requested publisher's HTTPS host."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if source_host(newurl) != source_host(req.full_url):
            raise ValueError("Redirect outside source")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def read_original(url):
    opener = urllib.request.build_opener(NoOtherHost())
    with opener.open(urllib.request.Request(url, headers={"User-Agent": USER_AGENT,
                     "Accept": "application/json, text/html"}), timeout=12) as response:
        if source_host(response.geturl()) != source_host(url):
            raise ValueError("Unexpected source host")
        data = response.read(MAX_BYTES + 1)
        require(len(data) <= MAX_BYTES, "Source response exceeds limit")
        return data


class ArticleMetadata(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.values = {}

    def handle_starttag(self, tag, attrs):
        if tag != "meta":
            return
        a = dict(attrs)
        key = a.get("property") or a.get("name")
        if key and a.get("content") and key in {"og:title", "og:url", "article:published_time"}:
            self.values.setdefault(key, set()).add(a["content"])


def verify_press(row, raw):
    """Require a matching publisher article, URL, headline and explicit TZ date."""
    m = ArticleMetadata()
    m.feed(raw.decode("utf-8"))
    require(all(len(m.values.get(k, ())) == 1 for k in
                ("og:title", "og:url", "article:published_time")), "Incomplete article metadata")
    title, url, published = (next(iter(m.values[k])) for k in
                              ("og:title", "og:url", "article:published_time"))
    d = dt.datetime.fromisoformat(published.replace("Z", "+00:00"))
    return (d.tzinfo is not None and stamp(d) == row["published_at"]
            and canonical(url) == canonical(row["url"])
            and norm(clean_title(title)) == norm(row["title"]))


class Verifier:
    """Fetch at most one official feed and a bounded number of press articles."""
    def __init__(self, snapshot, feeds, reference, read=read_original):
        self.snapshot, self.feeds, self.reference, self.read = snapshot, feeds, reference, read
        self.club_rows = None
        self.press_attempts = 0

    def __call__(self, row, official):
        try:
            if official:
                if self.club_rows is None:
                    self.club_rows = []
                    feed = next(f for f in self.feeds if f["kind"] == "wordpress"
                                and source_host(f["url"]) == "cruzados.cl")
                    self.club_rows = parse_wordpress(self.read(feed["url"]), feed,
                        self.snapshot["players"], self.reference, self.snapshot["editorial_at"])
                return any(canonical(r["url"]) == canonical(row["url"])
                           and r["title"] == row["title"] and r["published_at"] == row["published_at"]
                           and r["player_ids"] == row["player_ids"] for r in self.club_rows)
            if self.press_attempts >= 4:
                return False
            self.press_attempts += 1
            return verify_press(row, self.read(row["url"]))
        except (OSError, ValueError, TypeError, StopIteration, KeyError):
            return False


def make_plan(snapshot, state, ledger, reference, verify):
    """No writes. The caller may stage the returned proposal in an isolated branch."""
    validate_snapshot(snapshot)
    require(state["editorial_at"] == snapshot["editorial_at"], "Production editorial cutoff differs from Git")
    require({p["id"]: p for p in state["players"]} == {p["id"]: p for p in snapshot["players"]}
            and len(state["players"]) == len(snapshot["players"]), "Production roster differs from Git")
    ingestion = state.get("ingestion", {})
    if ingestion.get("status") != "ok":
        return None, {"reason": "Ingestión parcial o no disponible; no se prepara ningún cambio."}
    age = reference - timestamp(ingestion["last_checked_at"])
    if not dt.timedelta(0) <= age <= dt.timedelta(minutes=30):
        return None, {"reason": "Ingestión no reciente; no se prepara ningún cambio."}
    cutoff = timestamp(snapshot["editorial_at"])
    require(reference > cutoff, "Review time must advance cutoff")
    reviewed = {r["id"] for r in ledger} | {r["id"] for r in state.get("news_reviews", [])}
    old_urls = {canonical(r["url"]) for r in snapshot["news"]}
    old_titles = {norm(r["title"]) for r in snapshot["news"]}
    players = {p["id"]: p for p in snapshot["players"]}
    groups, skipped = {}, {}
    for row in state["news"]:
        if row.get("origin") != "feed":
            continue
        date = timestamp(row["published_at"])
        if not cutoff < date <= reference:
            continue
        identity = identify(row["title"], snapshot["players"])
        # Group also by previously linked metadata so ambiguous evidence
        # prevents a competing automatic proposal for that player.
        for pid in set(identity["player_ids"]) | set(row.get("player_ids", [])):
            if pid in players:
                groups.setdefault(pid, []).append((row, identity))
    changes = []
    for pid, entries in sorted(groups.items()):
        p = players[pid]
        if p["contradiction"]:
            skipped[pid] = "Versiones cruzadas ya registradas"
            continue
        candidates, claims = [], set()
        for row, identity in entries:
            official = source_host(row["url"]) == "cruzados.cl" and is_official_link(row["url"]) and row.get("assessment", {}).get("source_type") == "club_direct"
            exact = title_claim(row["title"], p, official)
            claim = exact or classify(row["title"])
            # Different descriptions of the same official departure are not
            # independent contradictions. Other distinct known claims block.
            if claim == "salida_oficial":
                claim = "salida_reportada"
            if claim != "unclear":
                claims.add(claim)
            if (identity["player_ids"] != [pid] or identity["possible_names"]
                    or identity["match_methods"].get(pid) != "full"
                    or row.get("player_ids") != [pid]
                    or row.get("assessment", {}).get("metadata_fields")
                    or row["id"] in reviewed or canonical(row["url"]) in old_urls
                    or norm(row["title"]) in old_titles or not exact
                    or p["status"] not in TRANSITIONS.get(exact, set())
                    or timestamp(row["published_at"]) <= timestamp(p["updated_at"])
                    or not (official or source_host(row["url"]) in PRESS)):
                continue
            candidates.append((row, official, exact))
        if len(claims) != 1 or any(r.get("assessment", {}).get("priority") in {"possible_conflict", "ambiguous"}
                                  or identity["possible_names"] or len(identity["player_ids"]) > 1
                                  for r, identity in entries):
            skipped[pid] = "Indicios contradictorios o no concluyentes"
            continue
        if not candidates:
            skipped[pid] = "Sin evidencia original inequívoca nueva"
            continue
        # Official sources win over press. A count of reports is not proof of
        # independent sources. Only one directly re-read source becomes evidence.
        candidates.sort(key=lambda x: (not x[1], -timestamp(x[0]["published_at"]).timestamp(), x[0]["id"]))
        for row, official, target in candidates:
            if not verify(row, official):
                continue
            source = "Cruzados" if official else PRESS[source_host(row["url"])]
            label = "publicación institucional" if official else "reporte de prensa (no oficial)"
            changes.append({"player_id": pid, "expected_status": p["status"], "status": target,
                "contradiction": False,
                "note": f"Fuente original contrastada por metadatos: {label}. Titular: {row['title']}.",
                "evidence": {"kind": EVIDENCE[target], "source": source,
                    "reporter": source, "url": row["url"], "published_at": row["published_at"],
                    "title": row["title"], "summary": f"Titular de {source} contrastado con su publicación original. "
                    "Sin inferir contrato, destino ni condiciones adicionales."}})
            break
        else:
            skipped[pid] = "No se pudo verificar la publicación original"
    report = {"eligible": len(changes), "pending": skipped}
    if not changes or len(changes) > 10:
        if len(changes) > 10:
            report["reason"] = "Más de diez candidatos; requiere revisión manual del lote completo."
        return None, report
    # One automatic batch per cutoff, even if the candidate set changes.
    # Closing it stops repeated requests until a new approved editorial cutoff.
    proposal = {"proposal_id": stable_id("auto-market", snapshot["editorial_at"]),
                "expected_editorial_at": snapshot["editorial_at"], "reviewed_at": stamp(reference),
                "reviewed_by": "Preclasificación automática; aprobación humana pendiente",
                "changes": changes}
    apply_proposal(snapshot, proposal, reference=reference)
    return proposal, report


def markdown(proposal, report):
    def plain(v):
        return re.sub(r"[\r\n\x00-\x1f<>&\[\]`*_#\\]", " ", str(v))
    lines = ["# Radar editorial automático", "", "Solo propuesta; no publicada. "
             "Lee cada fuente original y comprueba la identidad, el sentido del movimiento y el estado antes de fusionar.",
             "Los metadatos no reemplazan la lectura humana. No se han inferido contratos, destinos ni posiciones.", ""]
    if proposal:
        for c in proposal["changes"]:
            e = c["evidence"]
            lines.extend([f"- {plain(c['player_id'])}: {plain(c['expected_status'])} → {plain(c['status'])}",
                          f"  - {plain(e['title'])} · {plain(e['source'])} · {e['published_at']}",
                          f"  - Fuente original: <{urllib.parse.quote(e['url'], safe=':/?&=%#@+;,$-_.~')}> "])
    else:
        lines.append("Sin propuesta automática.")
    if report.get("reason"):
        lines.append(plain(report["reason"]))
    lines.extend(["", "Detecciones restantes (revisión manual):"])
    lines.extend(f"- {plain(pid)}: {plain(reason)}" for pid, reason in report.get("pending", {}).items())
    lines.extend(["", "Revisar también la bandeja antes de fusionar: el corte editorial avanzará y "
                  "las detecciones anteriores quedarán en los filtros históricos.", ""])
    return "\n".join(lines)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--state", type=pathlib.Path, required=True)
    cli.add_argument("--output", type=pathlib.Path, required=True)
    cli.add_argument("--summary", type=pathlib.Path, required=True)
    args = cli.parse_args()
    try:
        require(not args.output.exists() and not args.summary.exists(), "Use new report and proposal paths")
        snapshot = json.loads((ROOT / "data/editorial.json").read_text(encoding="utf-8"))
        state = json.loads(args.state.read_text(encoding="utf-8"))
        ledger = json.loads((ROOT / "data/news_reviews.json").read_text(encoding="utf-8"))
        feeds = json.loads((ROOT / "data/feeds.json").read_text(encoding="utf-8"))
        reference = dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
        proposal, report = make_plan(snapshot, state, ledger, reference,
                                      Verifier(snapshot, feeds, reference))
        args.summary.write_text(markdown(proposal, report), encoding="utf-8")
        if proposal:
            args.output.write_text(formatted(proposal), encoding="utf-8")
            print(proposal["proposal_id"])
        else:
            print("Sin propuesta automática.")
        return 0
    except (OSError, ValueError, KeyError, TypeError) as exc:
        print("Automatic proposal rejected: " + str(exc), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
