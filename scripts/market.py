"""Conservative, deterministic classification of football-market headlines.

A classification is a review candidate, never a player event. Headlines
cannot establish direction of a transfer, contract execution or roster status.
"""
from __future__ import annotations

import re
import unicodedata

VERSION = 3
PRIORITY = frozenset({
    "official_review", "possible_change", "possible_conflict", "same_state",
    "before_cutoff", "unlinked", "ambiguous", "unclear", "new_name_review", "out_of_scope", "metadata_review",
})


def norm(value):
    value = unicodedata.normalize("NFKD", value.casefold())
    value = "".join(c for c in value if not unicodedata.combining(c))
    return " ".join(value.replace("’", "'").replace("‘", "'").split())


def matches(pattern, text):
    return bool(re.search(pattern, text))


def classify(title):
    """Return the kind of claim, not a confirmed status."""
    n = norm(title)
    # Denying an agreement is different from saying a contract is not
    # signed; neither asserts that negotiations have ended.
    if matches(r"\b(no (?:hay|existe|tiene|alcanzo|llego a) (?:un )?acuerdo|"
               r"sin acuerdo|desmiente (?:el |un )?acuerdo)\b", n):
        return "acuerdo_negado"
    if matches(r"\b(solo (?:un )?(?:sondeo|consultas?|interes))\b", n):
        return "rumor"
    if matches(r"\b(no (?:ha )?(?:firmado|cerrado|oficializado)|"
               r"no (?:se )?concreta|aun no (?:firma|se firma|es oficial)|"
               r"no (?:se )?oficializa)\b", n):
        return "unclear"
    if matches(r"\b(podria|se espera que|pretende|planea) (?:\w+ ){0,2}"
               r"(?:oficializ\w*|renov\w*|firm\w*|contrat\w*)\b", n):
        return "rumor"
    if matches(r"\b(no descarta|no se descarta|no descartan)\b", n):
        return "rumor"
    if matches(r"\b(descarta(?:n|do)?|desiste(?:n)?|se cae el fichaje|"
               r"fichaje descartado|no llegara a (?:la uc|catolica))\b", n):
        return "descartado"
    if matches(r"\b(renovacion pendiente|busca renovar|quiere renovar|"
               r"quiere retener|negoci\w* (?:su |la )?renovacion|"
               r"renovacion en duda|espera renovar)\b", n):
        return "renovacion_pendiente"
    if matches(r"\b(renueva|renovo|renovaron|renueva su contrato|"
               r"extiende su (?:contrato|vinculo)|prolonga su (?:contrato|vinculo)|"
               r"anuncia la renovacion|oficializa la renovacion)\b", n):
        return "renovacion_oficial" if "?" not in n and "¿" not in n else "renovacion_pendiente"
    if matches(r"\b(sale|salidas?|despide|despedida|deja|dejo|"
               r"no continuara|no seguira|fin de ciclo|se marcha|se va)\b", n):
        # Only the verified direct source can trigger official review.
        return "salida_reportada"
    if matches(r"\b(oficializ\w*|anuncio oficial|anuncia (?:la )?(?:contratacion|"
               r"incorporacion|fichaje)|(?:es|como) nuevo (?:jugador|refuerzo)|"
               r"nuevo jugador de|se incorpora a|se suma a)\b", n):
        return "oficial" if "?" not in n and "¿" not in n else "rumor"
    if matches(r"\b(oferta|negocia\w*|tratativas|avanza\w*|conversaciones)\b", n):
        # An offer or discussions are not an agreement; a failed offer does
        # not rule out future negotiations.
        if matches(r"\b(acuerdo (?:total|cerrado|alcanzado)|cerro (?:un )?acuerdo|"
                   r"cierra (?:un )?acuerdo|llego a (?:un )?acuerdo)\b", n):
            return "acuerdo"
        return "negociacion"
    if matches(r"\b(acuerdo|trato hecho|cerro el fichaje|acordaron|"
               r"llegaron a un acuerdo)\b", n):
        return "rumor" if "?" in n or "¿" in n else "acuerdo"
    if matches(r"\b(sondeos?|interes|interesa|en la mira|rumores?|"
               r"podria|pretende|busca|quiere|se acerca|opcion)\b", n):
        return "rumor"
    return "unclear"


def assess(title, matched_players, published_at, direct_official=False, *, editorial_at=None, entities=None):
    entities = entities or {
        "scope": "player_market" if matched_players else "unresolved",
        "possible_names": [],
        "match_methods": {p["id"]: "full" for p in matched_players},
    }
    claim = classify(title)
    source_type = "club_direct" if direct_official else "press"
    # A definitive departure claim from the verified club is a candidate for
    # official review, never an automatically published departure.
    if claim == "salida_reportada" and direct_official and matches(
        r"\b(no continuara|no seguira|despide|despedida|deja|finaliza su vinculo)\b",
        norm(title),
    ):
        claim = "salida_oficial"
    current = matched_players[0]["status"] if len(matched_players) == 1 else None
    cutoff = matched_players[0]["updated_at"] if len(matched_players) == 1 else None
    if entities["scope"] in {"staff", "other_team"}:
        priority = "out_of_scope"
    elif entities.get("metadata_fields"):
        if (editorial_at and published_at <= editorial_at) or (cutoff and published_at <= cutoff):
            priority = "before_cutoff"
        elif len(matched_players) > 1 or (matched_players and entities["possible_names"]):
            priority = "ambiguous"
        else:
            priority = "metadata_review"
    elif not matched_players or len(matched_players) != 1 or entities["possible_names"]:
        # A headline without a unique roster subject is compared to the
        # global editorial cutoff. This does not prove it was reviewed.
        if editorial_at and published_at <= editorial_at:
            priority = "before_cutoff"
        elif len(matched_players) > 1 or (matched_players and entities["possible_names"]):
            priority = "ambiguous"
        elif entities["possible_names"]:
            priority = "new_name_review"
        else:
            priority = "unlinked"
    else:
        if published_at <= cutoff:
            priority = "before_cutoff"
        elif claim == "unclear":
            priority = "unclear"
        elif claim == "acuerdo_negado":
            priority = "possible_conflict" if current == "acuerdo" else "unclear"
        elif claim == current:
            priority = "same_state"
        elif claim in {"oficial", "renovacion_oficial", "salida_oficial"}:
            priority = "official_review" if direct_official else "possible_change"
        elif claim == "rumor" and current in {"negociacion", "acuerdo"}:
            priority = "possible_conflict"
        elif claim == "negociacion" and current == "acuerdo":
            priority = "possible_conflict"
        elif claim in {"rumor", "negociacion", "acuerdo"} and current in {
            "oficial", "renovacion_oficial", "salida_oficial", "descartado"
        }:
            priority = "possible_conflict"
        elif claim == "descartado" and current in {"negociacion", "acuerdo", "oficial"}:
            priority = "possible_conflict"
        else:
            priority = "possible_change"
    return {
        "version": VERSION,
        "claim": claim,
        "priority": priority,
        "source_type": source_type,
        "baseline_status": current,
        "baseline_at": cutoff,
        "editorial_at": editorial_at,
        "scope": entities["scope"],
        "possible_names": entities["possible_names"],
        "match_methods": entities["match_methods"],
        "metadata_available": entities.get("metadata_available", []),
        "metadata_fields": entities.get("metadata_fields", []),
    }


def legacy_signal(title):
    """Only non-official claim labels are exposed through the legacy field."""
    claim = classify(title)
    return claim if claim in {
        "rumor", "negociacion", "acuerdo", "renovacion_pendiente", "salida_reportada"
    } else ""
