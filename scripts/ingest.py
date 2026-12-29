"""Collect public source metadata, deduplicate it, and publish candidate news.

WordPress: title, publication date, permalink, public excerpt and slug.
Only derived name associations are stored; never persist the excerpt itself.
RSS: title, source, publication date and permalink only.
Never changes player states or marks a signing official automatically.
"""
from __future__ import annotations

import argparse
import datetime as dt
import email.utils
import hashlib
import html
import json
import os
import pathlib
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

from market import VERSION, assess, legacy_signal, norm
from entities import enrich_official, identify, match_players

ROOT = pathlib.Path(__file__).resolve().parents[1]
TRUSTED = (
    "cooperativa", "redgol", "la tercera", "adn", "bolavip", "as chile",
    "emol", "biobio", "en cancha", "al aire libre", "cruzados", "el litoral",
    "tnt sports", "tyc sports", "espacio cruzado",
)
UTC = dt.timezone.utc
MAX_BYTES = 1_500_000
USER_AGENT = "RadarCruzado/0.1 (+https://github.com/Felipe-M-dev/radar-cruzado)"
MARKET = re.compile(
    r"\b(fichajes?|ficha|refuerzos?|mercado|renovacion(?:es)?|renueva|renovo|"
    r"salidas?|acuerdo|oferta|sondeo|contratos?|contratacion(?:es)?|contrata|"
    r"negocia|negociacion(?:es)?|tratativas|partida|incorpora|incorporacion(?:es)?|"
    r"oficializa|oficializacion|transferencia|cierre de ciclo|vinculo contractual|"
    r"nuevo jugador|se suma a|se incorpora a|no continuara|no seguira|extiende su contrato|"
    r"descarta|desiste|despide|despedida|renovara|abrocha|abrocho|sondea|sondeo|pretende|"
    r"cierra|cerro|se va|se marcha|no sigue|no llegara|no vuelve|va por|interes|interesado|regreso|retorno)\b"
)


def now():
    return dt.datetime.now(UTC)


def stamp(x):
    return x.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def parsed(s):
    if not isinstance(s, str) or not s.strip():
        return None
    try:
        x = email.utils.parsedate_to_datetime(s)
    except (ValueError, TypeError, IndexError, OverflowError):
        try:
            x = dt.datetime.fromisoformat(s.replace("Z", "+00:00"))
        except (ValueError, TypeError, OverflowError):
            return None
    return (x if x.tzinfo else x.replace(tzinfo=UTC)).astimezone(UTC)


def text(node, tag):
    e = node.find(tag)
    return "".join(e.itertext()).strip() if e is not None else ""


def clean_title(s):
    if not isinstance(s, str):
        return ""
    return " ".join(html.unescape(re.sub(r"<[^>]*>", "", s)).split())


def signal(title):
    return legacy_signal(title)


def recent(date, reference):
    return date is not None and (
        reference - dt.timedelta(days=14) <= date <= reference + dt.timedelta(hours=6)
    )


def market_title(title):
    return bool(MARKET.search(norm(title)))


def https_url(value, hosts=None):
    if not isinstance(value, str) or len(value) > 1500:
        return False
    try:
        url = urllib.parse.urlparse(value)
        return (url.scheme == "https" and bool(url.hostname)
                and not url.username and not url.password
                and (hosts is None or url.hostname.lower() in hosts))
    except ValueError:
        return False


def news_id(source, title):
    key = norm(source) + "|" + norm(title)
    return "feed-" + hashlib.sha256(key.encode("utf-8")).hexdigest()[:32]


def candidate(title, source, url, date, players, official_source=False, editorial_at=None, *, excerpt="", slug=""):
    # Do not trust metadata from an aggregator or an unrelated publisher.
    official_source = official_source and https_url(url, {"cruzados.cl", "www.cruzados.cl"})
    entities = enrich_official(title, players, excerpt=excerpt, slug=slug) if official_source else identify(title, players)
    matched = entities["player_ids"]
    date_iso = stamp(date)
    assessment = assess(title, [p for p in players if p["id"] in matched], date_iso, official_source,
                        editorial_at=editorial_at, entities=entities)
    return {
        "id": news_id(source, title),
        "title": title[:350],
        "source": source[:150],
        "url": url,
        "published_at": date_iso,
        "summary": (
            "Publicación detectada en el sitio oficial de Cruzados; pendiente de revisión editorial."
            if official_source else
            "Titular detectado por RSS; requiere revisión editorial."
        ),
        "player_ids": matched,
        "signal": "" if official_source or len(matched) != 1 or entities["possible_names"] or entities.get("metadata_fields") else signal(title),
        "assessment": assessment,
        "origin": "feed",
    }


def parse_rss(raw, feed, players, reference=None, editorial_at=None):
    if len(raw) > MAX_BYTES:
        raise ValueError("feed exceeds max size")
    root = ET.fromstring(raw)
    if root.tag.split("}")[-1].lower() != "rss":
        raise ValueError("Not an RSS document")
    reference = reference or now()
    found = {}
    for item in root.findall(".//item")[:80]:
        title = clean_title(text(item, "title"))
        u = text(item, "link")
        source = (text(item, "source") if feed["kind"] == "aggregator"
                  else feed["source"])
        date = parsed(text(item, "pubDate"))
        if not title or not source or not recent(date, reference) or not https_url(u):
            continue
        if feed["kind"] == "aggregator":
            if not any(x in norm(source) for x in TRUSTED):
                continue
            if title.endswith(" - " + source):
                title = title[:-len(source) - 3].strip()
        if not title or not market_title(title):
            continue
        if feed["kind"] != "direct" and not re.search(
            r"\b(?:uc|catolica|cruzad[oa]s?|la franja)\b", norm(title)
        ):
            continue
        row = candidate(title, source, u, date, players, editorial_at=editorial_at)
        found[row["id"]] = row
    return list(found.values())


def parse_wordpress(raw, feed, players, reference=None, editorial_at=None):
    """Read only public metadata from a verified WordPress posts endpoint."""
    if len(raw) > MAX_BYTES:
        raise ValueError("feed exceeds max size")
    posts = json.loads(raw)
    if not isinstance(posts, list):
        raise ValueError("Expected a WordPress post list")
    reference = reference or now()
    hosts = set(feed["allowed_hosts"])
    found = {}
    for post in posts[:80]:
        if not isinstance(post, dict):
            continue
        raw_title = post.get("title")
        if not isinstance(raw_title, dict):
            continue
        title = clean_title(raw_title.get("rendered", ""))
        u = post.get("link")
        # WordPress explicitly exposes publication time in GMT. Never
        # interpret a naive local "date" field as UTC.
        date = parsed(post.get("date_gmt"))
        if not title or not recent(date, reference) or not https_url(u, hosts):
            continue
        if not market_title(title):
            continue
        raw_excerpt = post.get("excerpt")
        excerpt = clean_title(raw_excerpt.get("rendered", ""))[:700] if isinstance(raw_excerpt, dict) else ""
        slug = post.get("slug", "")
        slug = slug[:350] if isinstance(slug, str) else ""
        row = candidate(title, feed["source"], u, date, players, official_source=True,
                        editorial_at=editorial_at, excerpt=excerpt, slug=slug)
        found[row["id"]] = row
    return list(found.values())


def request(url, payload=None, token=None):
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "application/json, application/rss+xml, application/xml",
    }
    data = None
    if payload is not None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json"
        headers["Authorization"] = "Bearer " + token
    with urllib.request.urlopen(
        urllib.request.Request(url, data=data, headers=headers), timeout=25
    ) as response:
        buf = response.read(MAX_BYTES + 1)
        if len(buf) > MAX_BYTES:
            raise ValueError("response exceeds limit")
        return buf



def reclassify_backlog(stored_news, current_ids, editorial, limit=50):
    """Upgrade visible old feed records in place, preserving their identity.
    Freshly collected rows take precedence. Never rewrite editorial stories.
    """
    if not isinstance(stored_news, list):
        raise ValueError("Expected news list from state API")
    upgraded = []
    seen = set(current_ids)
    for old in stored_news:
        if len(upgraded) >= limit:
            break
        if not isinstance(old, dict) or old.get("origin") != "feed":
            continue
        old_id = old.get("id")
        if not isinstance(old_id, str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,100}", old_id) or old_id in seen:
            continue
        old_assessment = old.get("assessment")
        if isinstance(old_assessment, dict) and isinstance(old_assessment.get("version"), int) and old_assessment["version"] >= VERSION:
            continue
        title, source, u = old.get("title"), old.get("source"), old.get("url")
        date = parsed(old.get("published_at"))
        if not isinstance(title, str) or not title or not isinstance(source, str) or not source or not date or not https_url(u):
            continue
        direct = source == "Cruzados" and https_url(u, {"cruzados.cl", "www.cruzados.cl"})
        row = candidate(title, source, u, date, editorial["players"], official_source=direct,
                        editorial_at=editorial["editorial_at"])
        # Preserve id and original source metadata even if normalization changed.
        row["id"] = old_id
        row["published_at"] = old["published_at"]
        row["summary"] = old.get("summary", row["summary"])
        upgraded.append(row)
        seen.add(old_id)
    return upgraded

def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("--dry-run", action="store_true")
    cli.add_argument("--fixture", type=pathlib.Path, help="Parse a local RSS fixture; dry-run required")
    args = cli.parse_args()
    if args.fixture and not args.dry_run:
        cli.error("--fixture requires --dry-run")
    editorial = json.loads((ROOT / "data/editorial.json").read_text(encoding="utf-8"))
    feeds = json.loads((ROOT / "data/feeds.json").read_text(encoding="utf-8"))
    rows = {}
    successes = failures = 0
    if args.fixture:
        feeds = [{"name": "fixture", "kind": "aggregator", "url": "fixture"}]
    for feed in feeds:
        try:
            raw = args.fixture.read_bytes() if args.fixture else request(feed["url"])
            parser = parse_wordpress if feed["kind"] == "wordpress" else parse_rss
            partial = parser(raw, feed, editorial["players"], editorial_at=editorial["editorial_at"])
            successes += 1
            for news in partial:
                # In feeds.json, the direct official source comes first.
                # Preserve its original URL when the normalized title/source
                # matches an item later returned by an RSS aggregator.
                rows.setdefault(news["id"], news)
            print(f"{feed['name']}: {len(partial)} relevant articles", file=sys.stderr)
        except Exception as error:
            failures += 1
            print(f"{feed['name']}: {type(error).__name__}", file=sys.stderr)
    news = sorted(rows.values(), key=lambda n: n["published_at"], reverse=True)[:75]
    ingestion = {
        "last_checked_at": stamp(now()),
        "status": "error" if not successes else "partial" if failures else "ok",
        "count": len(news),
    }
    if args.dry_run:
        print(json.dumps({"news": news, "ingestion": ingestion}, ensure_ascii=False, indent=2))
        return 1 if not successes else 0
    base = os.environ["RADAR_URL"].rstrip("/")
    endpoint = base + "/api/ingest"
    token = os.environ["INGEST_TOKEN"]
    backlog = []
    backlog_status = "ok"
    try:
        stored = json.loads(request(base + "/api/state"))
        backlog = reclassify_backlog(stored["news"], {n["id"] for n in news}, editorial)
    except Exception as error:
        backlog_status = "error"
        print(f"Historical reclassification unavailable: {type(error).__name__}", file=sys.stderr)
        if ingestion["status"] == "ok":
            ingestion["status"] = "partial"
    combined = news + backlog
    for start in range(0, len(combined), 20):
        request(endpoint, {"news": combined[start:start + 20]}, token)
    ingestion.update({
        "reclassified": len(backlog),
        "assessment_version": VERSION,
        "enriched": sum(bool(n["assessment"]["metadata_fields"]) for n in news),
        "backlog_status": backlog_status,
    })
    request(endpoint, {"news": [], "ingestion": ingestion}, token)
    print(f"Published {len(news)} candidate headlines; {successes} feeds available, {failures} failed.")
    print(f"Historical reclassified: {len(backlog)}; enriched via official metadata: {ingestion['enriched']}; backlog: {backlog_status}")
    from collections import Counter
    print("Assessment priorities:", json.dumps(dict(Counter(n["assessment"]["priority"] for n in combined)), sort_keys=True))
    return 1 if not successes else 0


if __name__ == "__main__":
    sys.exit(main())
