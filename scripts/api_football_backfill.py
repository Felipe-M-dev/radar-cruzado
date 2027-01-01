"""Local, resumable API-Football archive. No dependencies or production writes."""
import argparse
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, build_opener, HTTPRedirectHandler
import zipfile

TEAM, LEAGUE = 2994, 265
KNOWN_COMPETITIONS = {265, 267, 11, 13}
FINAL = {"FT", "AET", "PEN"}
ROOT = Path(__file__).resolve().parents[1]
DEFAULT_ROOT = Path.home() / "Downloads" / "datos-cruzados-api-cache"
DEFAULT_SEASONS = (2025, 2026, 2024, 2023, 2022)
BASE = "https://v3.football.api-sports.io/"
MAX_BYTES = 32 * 1024 * 1024
RANKINGS = ("topscorers", "topassists", "topyellowcards", "topredcards")
# Only fixed, read-only endpoint shapes are supported. In particular, do not
# accept URLs, credentials or arbitrary search parameters from seeded files.
SHAPES = {
    "leagues": [{"country", "season"}],
    "teams": [{"league", "season"}],
    "fixtures": [{"team", "season"}, {"league", "season"}, {"team", "league", "season"}, {"id"}],
    "standings": [{"league", "season"}],
    "players": [{"team", "league", "season", "page"}, {"league", "season", "page"}],
    "players/profiles": [{"player"}],
    "coachs": [{"id"}],
    **{f"players/{key}": [{"league", "season"}] for key in RANKINGS},
}


class Invalid(ValueError):
    pass


class Paused(Exception):
    pass


def require(condition, message):
    if not condition:
        raise Invalid(message)


def positive(value):
    return type(value) is int and value > 0


@dataclass(frozen=True)
class Query:
    endpoint: str
    params: tuple

    @classmethod
    def make(cls, endpoint, params):
        require(endpoint in SHAPES and isinstance(params, dict) and set(params) in SHAPES[endpoint],
                "Endpoint o parámetros fuera del catálogo")
        normalized = {}
        for k, v in params.items():
            if k == "country":
                require(v == "Chile", "País no previsto")
                normalized[k] = v
            else:
                require(type(v) in (int, str) and re.fullmatch(r"[1-9][0-9]{0,9}", str(v)),
                        "Parámetro numérico inválido")
                normalized[k] = str(v)
        if "season" in normalized:
            require(1900 <= int(normalized["season"]) <= 2100, "Temporada inválida")
        return cls(endpoint, tuple(sorted(normalized.items())))

    @property
    def key(self):
        return self.endpoint + "?" + urlencode(self.params)

    @property
    def relative(self):
        return Path(self.endpoint.replace("/", "-")) / ("__".join(k+"-"+v for k, v in self.params)+".json")

    @property
    def values(self):
        return dict(self.params)


def q(endpoint, **params):
    return Query.make(endpoint, params)


def read_response(raw, query=None):
    require(len(raw) <= MAX_BYTES, "Respuesta demasiado grande")
    try:
        data = json.loads(raw)
        require(isinstance(data, dict), "Respuesta no es objeto")
        found = Query.make(data.get("get"), data.get("parameters"))
        require(query is None or found == query, "Respuesta no coincide con la consulta")
        require(data.get("errors") in ([], {}), "Respuesta API con errors")
        rows, count, paging = data.get("response"), data.get("results"), data.get("paging")
        require(isinstance(rows, list) and type(count) is int and count == len(rows), "Conteo inconsistente")
        require(isinstance(paging, dict) and positive(paging.get("current")) and positive(paging.get("total"))
                and paging["current"] <= paging["total"], "Paginación inválida")
        require(paging["current"] == int(found.values.get("page", 1)), "Página incorrecta")
        require(found.endpoint == "players" or paging["total"] == 1, "Endpoint con paginación no prevista")
        p = found.values
        seen = set()
        for row in rows:
            require(isinstance(row, dict), "Registro inválido")
            if found.endpoint == "fixtures":
                fid = row["fixture"]["id"]
                home, away = (row["teams"][side]["id"] for side in ("home", "away"))
                require(positive(fid) and positive(home) and positive(away) and home != away, "Identidad de partido inválida")
                require(positive(row["league"]["id"]) and positive(row["league"]["season"]), "Competición inválida")
                require(isinstance(row["fixture"]["status"]["short"], str), "Estado partido inválido")
                if "id" in p:
                    require(all(isinstance(row.get(k), list) for k in ("events", "lineups", "statistics", "players")),
                            "Detalle sin bloques esperados")
                require("id" not in p or fid == int(p["id"]), "ID partido no coincide")
                require("team" not in p or int(p["team"]) in (home, away), "Equipo partido no coincide")
                require("league" not in p or row["league"]["id"] == int(p["league"]), "Liga partido no coincide")
                require("season" not in p or row["league"]["season"] == int(p["season"]), "Temporada partido no coincide")
                require(fid not in seen, "Partido duplicado")
                seen.add(fid)
            elif found.endpoint in ("players", "players/profiles") or found.endpoint in {f"players/{key}" for key in RANKINGS}:
                pid = row["player"]["id"]
                require(type(pid) is int and pid >= 0, "ID jugador inválido")
                require("player" not in p or pid == int(p["player"]), "ID perfil no coincide")
                if found.endpoint in {f"players/{key}" for key in RANKINGS}:
                    require(pid not in seen, "Jugador duplicado en ranking")
                    seen.add(pid)
                    stats = row.get("statistics")
                    require(isinstance(stats, list) and any(
                        isinstance(stat, dict) and isinstance(stat.get("league"), dict)
                        and stat["league"].get("id") == int(p["league"])
                        and stat["league"].get("season") == int(p["season"])
                        for stat in stats), "Ranking fuera de alcance")
            elif found.endpoint == "coachs":
                require(positive(row.get("id")) and row["id"] == int(p["id"]), "ID entrenador no coincide")
                require(isinstance(row.get("name"), str) and bool(row["name"].strip()), "Nombre entrenador inválido")
                require(row.get("career") is None or isinstance(row["career"], list), "Trayectoria entrenador inválida")
            elif found.endpoint in ("teams", "leagues", "standings"):
                entity = row["team"] if found.endpoint == "teams" else row["league"]
                require(positive(entity["id"]), "ID de equipo o liga inválido")
                if found.endpoint == "standings":
                    require(entity["id"] == int(p["league"]) and entity["season"] == int(p["season"]), "Tabla fuera de alcance")
        # Empty fixture-by-id can be a provider error/temporary absence; do not
        # mark it downloaded. Zero-results lists are valid snapshots.
        if found.endpoint == "fixtures" and "id" in p:
            require(count == 1, "Detalle de partido ausente")
        if found.endpoint in ("players/profiles", "coachs"):
            require(count <= 1, "Perfil ambiguo")
        if found.endpoint in {f"players/{key}" for key in RANKINGS}:
            require(count <= 20, "Ranking excede 20 registros")
        return found, data
    except (KeyError, TypeError, AttributeError, json.JSONDecodeError, UnicodeDecodeError) as e:
        raise Invalid("Formato API inválido") from e


def atomic_write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=".partial-", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


class Cache:
    def __init__(self, root):
        self.root = Path(root).resolve()
        require(self.root != ROOT and ROOT not in self.root.parents, "La caché debe quedar fuera del repositorio")

    def path(self, query):
        path = self.root / "raw" / query.relative
        require(self.root in path.resolve().parents, "Ruta de caché fuera de alcance")
        return path

    def get(self, query):
        path = self.path(query)
        if not path.exists():
            return None
        try:
            require(path.stat().st_size <= MAX_BYTES, "Archivo demasiado grande")
            return read_response(path.read_bytes(), query)[1]
        except Invalid as e:
            raise Invalid(f"Caché inválida {query.key}: {e}; no se sobrescribe") from e

    def put(self, query, raw):
        _, data = read_response(raw, query)
        existing = self.get(query)
        if existing is not None:
            return "duplicate" if existing == data else "conflict"
        atomic_write(self.path(query), raw)
        return "saved"

    @contextmanager
    def locked(self):
        self.root.mkdir(parents=True, exist_ok=True)
        lock = self.root / ".backfill.lock"
        try:
            fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        except FileExistsError as e:
            raise Invalid("Caché bloqueada. Comprueba que no haya otra descarga activa antes de retirar el lock.") from e
        try:
            with os.fdopen(fd, "w") as f:
                f.write(str(os.getpid()))
            yield
        finally:
            lock.unlink(missing_ok=True)


def seed_files(inputs):
    for item in inputs:
        path = Path(item)
        if path.is_dir():
            for file in sorted(path.rglob("*.json")):
                if file.is_file() and file.stat().st_size <= MAX_BYTES:
                    yield str(file), file.read_bytes()
        elif path.suffix.lower() == ".zip":
            with zipfile.ZipFile(path) as archive:
                for f in archive.infolist():
                    if not f.is_dir() and f.filename.lower().endswith(".json") and f.file_size <= MAX_BYTES:
                        # No extraction: archive names cannot escape cache.
                        yield f.filename, archive.read(f)
        elif path.is_file() and path.suffix.lower() == ".json" and path.stat().st_size <= MAX_BYTES:
            yield str(path), path.read_bytes()
        else:
            raise Invalid("Entrada no disponible o no compatible: "+str(path))


def seed(cache, inputs, emit=print):
    totals = {"saved": 0, "duplicate": 0, "conflict": 0, "invalid": 0}
    with cache.locked():
        for name, raw in seed_files(inputs):
            try:
                query, _ = read_response(raw)
            except Invalid as e:
                totals["invalid"] += 1
                emit(f"Omitido {name}: {e}")
                continue
            status = cache.put(query, raw)
            totals[status] += 1
            if status == "conflict":
                emit("Conflicto conservado sin sobrescribir: "+query.key)
    return totals


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def http_get(query, key):
    request = Request(BASE + query.key, headers={"x-apisports-key": key, "Accept": "application/json",
                                                   "User-Agent": "DatosCruzadosBackfill/1.0"})
    try:
        with build_opener(NoRedirect()).open(request, timeout=35) as response:
            return response.read(MAX_BYTES + 1), dict(response.headers.items())
    except HTTPError as e:
        raise Paused(f"HTTP {e.code}. No se reintenta automáticamente.") from None
    except (URLError, TimeoutError, OSError):
        raise Paused("Error de conexión. Reanuda más tarde; no se reintenta automáticamente.") from None


class Client:
    def __init__(self, cache, key, max_requests, interval, daily_reserve=5, http=http_get,
                 clock=time.monotonic, sleep=time.sleep, emit=print):
        self.cache, self.key, self.max_requests = cache, key, max_requests
        self.interval, self.reserve, self.http = interval, daily_reserve, http
        self.clock, self.sleep, self.emit = clock, sleep, emit
        self.attempts, self.last_start, self.stop_reason = 0, None, None

    def get(self, query):
        cached = self.cache.get(query)
        if cached is not None:
            return cached
        if self.stop_reason:
            raise Paused(self.stop_reason)
        if self.attempts >= self.max_requests:
            raise Paused("Presupuesto de consultas de esta ejecución alcanzado.")
        if self.last_start is not None:
            self.sleep(max(0, self.interval - (self.clock() - self.last_start)))
        self.last_start = self.clock()
        self.attempts += 1
        raw, headers = self.http(query, self.key)
        try:
            _, data = read_response(raw, query)
        except Invalid as e:
            raise Paused(f"{query.key}: {e}. No se guarda como respuesta válida.") from None
        require(self.cache.put(query, raw) == "saved", "La caché cambió durante la descarga")
        headers = {k.lower(): v for k, v in headers.items()}
        def header(k):
            value = headers.get(k)
            return int(value) if value is not None and re.fullmatch(r"[0-9]+", str(value)) else None
        daily, minute, limit = (header(k) for k in ("x-ratelimit-requests-remaining", "x-ratelimit-remaining", "x-ratelimit-limit"))
        self.emit(f"[{self.attempts}/{self.max_requests}] {query.key} · {data['results']} · día restante: {daily} · minuto restante: {minute}")
        # Fail closed if headers unavailable; the completed response is kept.
        if daily is None or minute is None or not limit:
            self.stop_reason = "Cabeceras de cuota ausentes o inválidas."
        elif daily <= self.reserve:
            self.stop_reason = "Reserva diaria alcanzada."
        elif minute <= 1:
            self.stop_reason = "Cuota por minuto cercana al límite; reanuda más tarde."
        if limit:
            self.interval = max(self.interval, 60 / limit + 0.2)
        return data


def fixture_id(m):
    return m["fixture"]["id"]


def is_uc(m):
    return TEAM in (m["teams"]["home"]["id"], m["teams"]["away"]["id"])


def final(m):
    return m["fixture"]["status"]["short"] in FINAL


class Planner:
    """The same deterministic traversal drives dry-run, report and fetch."""
    def __init__(self, get, seasons=DEFAULT_SEASONS, league_wide=False, profiles=False,
                 extra_competitions=(), peek=None, rankings=False, all_profiles=False):
        self.get = get
        self.peek = peek or get
        self.seasons = seasons
        self.league_wide = league_wide
        self.profiles = profiles
        self.rankings = rankings
        self.all_profiles = all_profiles
        self.extra = set(extra_competitions)
        self.requests = {}
        self.coverage = []
        self.players, self.teams, self.competitions = {}, {}, {}
        self.uc_players = set()
        self.seen_fixtures = {}

    def obtain(self, query):
        if query not in self.requests:
            self.requests[query] = self.get(query)
        return self.requests[query]

    def media(self, kind, entity, season, uc=False):
        i = entity.get("id")
        if not positive(i):
            return
        catalog = {"players": self.players, "teams": self.teams, "leagues": self.competitions}[kind]
        rec = catalog.setdefault(i, {"id": i, "names": set(), "seasons": set(), "uc": False})
        if isinstance(entity.get("name"), str) and entity["name"]:
            rec["names"].add(entity["name"])
        rec["seasons"].add(season)
        rec["uc"] |= uc
        if kind == "players" and uc:
            self.uc_players.add(i)

    def fixture_media(self, m, season):
        self.media("leagues", m["league"], season)
        for t in m["teams"].values():
            self.media("teams", t, season, t["id"] == TEAM)
        for l in m.get("lineups") or []:
            for p in (l.get("startXI") or []) + (l.get("substitutes") or []):
                self.media("players", p["player"], season, l["team"]["id"] == TEAM)
        for block in m.get("players") or []:
            for p in block.get("players") or []:
                self.media("players", p["player"], season, block["team"]["id"] == TEAM)

    def player_pages(self, league, season, uc, coverage):
        params = {"league": league, "season": season}
        if uc:
            params["team"] = TEAM
        label = f"{league}/"+("UC" if uc else "liga")
        info = coverage["playerPages"][label] = {"known": 0, "total": None, "rows": 0}
        first = self.obtain(q("players", **params, page=1))
        if first is None:
            return
        pages = first["paging"]["total"]
        require(pages <= 500, "Total de páginas inesperado; revisar antes de continuar")
        info["total"] = pages
        for page in range(1, pages + 1):
            d = self.obtain(q("players", **params, page=page))
            if d is None:
                continue
            require(d["paging"]["total"] == pages, "Paginación cambió; requiere nueva revisión de caché")
            info["known"] += 1
            info["rows"] += len(d["response"])
            for row in d["response"]:
                stats = row.get("statistics") or []
                known_uc = any(s.get("team", {}).get("id") == TEAM for s in stats)
                # Query scope is not sufficient for identity/team membership; inspect stats.
                self.media("players", row["player"], season, known_uc)
                for stat in stats:
                    if isinstance(stat.get("team"), dict):
                        self.media("teams", stat["team"], season, stat["team"].get("id") == TEAM)

    def league_rankings(self, year, coverage):
        # These are provider top-20 references, not official/full standings.
        # Preserve response order and all fields in the raw cache.
        coverage["rankings"] = {}
        for key in RANKINGS:
            d = self.obtain(q("players/"+key, league=LEAGUE, season=year))
            coverage["rankings"][key] = None if d is None else d["results"]
            if d is None:
                continue
            for row in d["response"]:
                stats = [s for s in row["statistics"] if isinstance(s, dict)
                         and isinstance(s.get("league"), dict) and s["league"].get("id") == LEAGUE
                         and s["league"].get("season") == year]
                known_uc = any(s.get("team", {}).get("id") == TEAM for s in stats)
                self.media("players", row["player"], year, known_uc)
                for stat in stats:
                    if isinstance(stat.get("team"), dict):
                        self.media("teams", stat["team"], year, stat["team"].get("id") == TEAM)

    def season(self, year):
        c = {"season": year, "ucFixtures": None, "leagueFixtures": None, "competitions": [],
             "excludedCompetitions": [], "selectedFinal": None, "details": 0,
             "events": 0, "lineupsBoth": 0, "teamStatsBoth": 0, "playerStatsBoth": 0, "playerPages": {}}
        self.coverage.append(c)
        # Prioritize UC match list, full Chilean league results, standings, and
        # league team identities. Competition discovery comes from Chile metadata.
        uc = self.obtain(q("fixtures", team=TEAM, season=year))
        league = self.obtain(q("fixtures", league=LEAGUE, season=year))
        metadata = self.obtain(q("leagues", country="Chile", season=year))
        standings = self.obtain(q("standings", league=LEAGUE, season=year))
        teams = self.obtain(q("teams", league=LEAGUE, season=year))
        c["standingsRows"] = None if standings is None else standings["results"]
        c["teamsRows"] = None if teams is None else teams["results"]
        domestic = set()
        if metadata:
            for row in metadata["response"]:
                if row.get("country", {}).get("name") == "Chile":
                    domestic.add(row["league"]["id"])
        if teams:
            for row in teams["response"]:
                self.media("teams", row["team"], year, row["team"]["id"] == TEAM)
        allowed = KNOWN_COMPETITIONS | domestic | self.extra
        fixtures = {}
        if league is not None:
            c["leagueFixtures"] = len(league["response"])
            for m in league["response"]:
                self.fixture_media(m, year)
                if self.league_wide or is_uc(m):
                    fixtures[fixture_id(m)] = m
        if uc is None:
            # Existing 2024 and partially downloaded seasons may have
            # competition-specific lists but not the all-UC list. Reuse them
            # for a *partial* offline view, without marking UC list complete.
            for lid in sorted(allowed - {LEAGUE}):
                for query in (q("fixtures", league=lid, season=year), q("fixtures", league=lid, team=TEAM, season=year)):
                    saved = self.peek(query)
                    if saved is not None:
                        self.requests[query] = saved
                        for m in saved["response"]:
                            if is_uc(m):
                                self.fixture_media(m, year)
                                fixtures[fixture_id(m)] = m
        if uc is not None:
            c["ucFixtures"] = len(uc["response"])
            excluded = {}
            for m in uc["response"]:
                lid = m["league"]["id"]
                if lid not in allowed:
                    excluded[lid] = m["league"].get("name", str(lid))
                    continue
                self.fixture_media(m, year)
                previous = fixtures.get(fixture_id(m))
                if previous:
                    require(previous["league"]["id"] == lid
                            and all(previous["teams"][side]["id"] == m["teams"][side]["id"] for side in ("home","away"))
                            and (not final(previous) or not final(m) or previous.get("goals") == m.get("goals")),
                            "Conflicto entre listados de partido; revisar antes de descargar detalles")
                fixtures[fixture_id(m)] = m
            c["excludedCompetitions"] = [{"id": i, "name": name} for i, name in sorted(excluded.items())]
        comps = {m["league"]["id"] for m in fixtures.values() if is_uc(m)}
        c["competitions"] = sorted(comps)
        # The league players endpoint can be paginated even on the free plan.
        for lid in sorted(comps | {LEAGUE}):
            self.player_pages(lid, year, True, c)
        if self.league_wide:
            self.player_pages(LEAGUE, year, False, c)
        if self.rankings:
            self.league_rankings(year, c)
        selected = [m for m in fixtures.values() if final(m)]
        c["knownFinal"] = len(selected)
        c["selectedFinal"] = len(selected) if uc is not None and league is not None and metadata is not None else None
        # In league-wide mode, UC is always first.
        for m in sorted(selected, key=lambda m: (not is_uc(m), m["fixture"].get("date", ""), fixture_id(m))):
            fid = fixture_id(m)
            self.seen_fixtures[fid] = m
            d = self.obtain(q("fixtures", id=fid))
            if d is None:
                continue
            detail = d["response"][0]
            require(final(detail) and detail["league"]["id"] == m["league"]["id"]
                    and detail["league"]["season"] == year
                    and all(detail["teams"][side]["id"] == m["teams"][side]["id"] for side in ("home","away"))
                    and detail.get("goals") == m.get("goals"),
                    f"Detalle no concilia con listado: {fid}")
            c["details"] += 1
            c["events"] += bool(detail.get("events"))
            expected = {m["teams"][side]["id"] for side in ("home","away")}
            for key, field in (("lineupsBoth","lineups"), ("teamStatsBoth","statistics"), ("playerStatsBoth","players")):
                blocks = detail.get(field) or []
                c[key] += len(blocks) == 2 and {b["team"]["id"] for b in blocks} == expected
            self.fixture_media(detail, year)

    def run(self):
        for year in self.seasons:
            self.season(year)
        if self.profiles or self.all_profiles:
            ids = self.players if self.all_profiles else self.uc_players
            for pid in sorted(ids):
                self.obtain(q("players/profiles", player=pid))
        return self

    def report(self):
        def inventory(kind, rows):
            return [{**r, "names": sorted(r["names"]), "seasons": sorted(r["seasons"]),
                     "candidate": f"https://media.api-sports.io/football/{kind}/{r['id']}.png"}
                    for _, r in sorted(rows.items())]
        requests = []
        for query, data in self.requests.items():
            requests.append({"request": query.key, "cache": str(query.relative).replace("\\","/"),
                             "state": "pending" if data is None else ("empty" if not data["results"] else "cached"),
                             "results": None if data is None else data["results"]})
        return {"schemaVersion": 1, "provider": "API-Football", "generatedAt": datetime.now(timezone.utc).isoformat(),
                "seasons": list(self.seasons), "leagueWide": self.league_wide, "profiles": self.profiles,
                "rankings": self.rankings, "allProfiles": self.all_profiles,
                "coverage": self.coverage, "requests": requests,
                "inventory": {"players": inventory("players", self.players), "teams": inventory("teams", self.teams),
                              "leagues": inventory("leagues", self.competitions)}}


def print_report(report):
    req = report["requests"]
    print(f"Consultas conocidas: {len(req)} | caché: {sum(r['state']!='pending' for r in req)} | pendientes conocidas: {sum(r['state']=='pending' for r in req)}")
    for c in report["coverage"]:
        print(f"{c['season']}: UC listados={c['ucFixtures']} | liga listados={c['leagueFixtures']} | detalles={c['details']}/{c['knownFinal']} conocidos | bloques ambos: XI={c['lineupsBoth']}, colectivos={c['teamStatsBoth']}, individuales={c['playerStatsBoth']}")
        for label, page in c["playerPages"].items():
            print(f"  jugadores {label}: {page['known']}/{page['total']} páginas, {page['rows']} filas")
        if "rankings" in c:
            print("  rankings proveedor: "+", ".join(k+"="+("pendiente" if v is None else str(v)) for k,v in c["rankings"].items()))
        if c["excludedCompetitions"]:
            print("  Competiciones excluidas (revisar): "+str(c["excludedCompetitions"]))
    print("El total pendiente es un mínimo: las consultas dependientes aparecen al recibir listados y páginas iniciales.")
    print("Candidatos de medios (disponibilidad, fecha y derechos por revisar): "+str({k:len(v) for k,v in report["inventory"].items()}))


def write_report(cache, report):
    # Local evidence only, raw response SHA-256 is calculated without rewriting.
    for row in report["requests"]:
        if row["state"] != "pending":
            path = cache.root / "raw" / row["cache"]
            row["sha256"] = hashlib.sha256(path.read_bytes()).hexdigest()
    path = cache.root / "report.json"
    atomic_write(path, (json.dumps(report, ensure_ascii=False, indent=2)+"\n").encode("utf-8"))
    return path


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=DEFAULT_ROOT, help="Caché local fuera del repositorio")
    sub = parser.add_subparsers(dest="command", required=True)
    imp = sub.add_parser("seed", help="Reutilizar JSON/ZIP existentes, sin consultar red")
    imp.add_argument("inputs", nargs="+")
    for cmd in ("plan", "report", "fetch"):
        p = sub.add_parser(cmd)
        p.add_argument("--seasons", nargs="+", type=int, default=DEFAULT_SEASONS)
        p.add_argument("--league-wide", action="store_true", help="También detalles y jugadores de toda Primera División")
        p.add_argument("--profiles", action="store_true", help="Perfiles actuales por ID de jugadores UC encontrados")
        p.add_argument("--rankings", action="store_true", help="Top 20 del proveedor: goleadores, asistencias, amarillas y rojas de Primera División")
        p.add_argument("--all-profiles", action="store_true", help="Perfiles actuales de todos los IDs encontrados, incluidos rivales; puede consumir muchas consultas")
        p.add_argument("--extra-competition", action="append", type=int, default=[])
        if cmd == "fetch":
            p.add_argument("--max-requests", type=int, required=True)
            p.add_argument("--interval", type=float, default=7.0, help="Segundos entre llamadas (mínimo 1)")
            p.add_argument("--daily-reserve", type=int, default=5)
    args = parser.parse_args(argv)
    try:
        cache = Cache(args.root)
        if args.command == "seed":
            print(json.dumps(seed(cache, args.inputs), ensure_ascii=False))
            return 0
        require(len(set(args.seasons)) == len(args.seasons) and all(1900 <= y <= 2100 for y in args.seasons), "Temporadas inválidas o duplicadas")
        require(all(positive(x) for x in args.extra_competition), "ID de competición inválido")
        options = (args.seasons, args.league_wide, args.profiles, args.extra_competition)
        paused = False
        if args.command == "fetch":
            require(1 <= args.max_requests <= 7500 and 1 <= args.interval <= 300 and 1 <= args.daily_reserve <= 7500,
                    "Presupuesto, intervalo o reserva inválidos")
            key = os.environ.get("API_FOOTBALL_KEY", "").strip()
            require(bool(key), "Configura API_FOOTBALL_KEY en el entorno (no en el repositorio)")
            with cache.locked():
                client = Client(cache, key, args.max_requests, args.interval, args.daily_reserve)
                try:
                    Planner(client.get, *options, peek=cache.get, rankings=args.rankings, all_profiles=args.all_profiles).run()
                except Paused as e:
                    print("Pausado: "+str(e))
                    paused = True
                print(f"Consultas intentadas: {client.attempts}")
        report = Planner(cache.get, *options, rankings=args.rankings, all_profiles=args.all_profiles).run().report()
        print_report(report)
        if args.command != "plan":
            print("Informe local:", write_report(cache, report))
        return 2 if paused else 0
    except (Invalid, OSError, zipfile.BadZipFile, KeyError, TypeError) as e:
        print("Revisar: "+str(e), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
