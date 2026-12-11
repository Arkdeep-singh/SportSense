"""Season resolution, index access and small numeric helpers shared by all services."""

import math
import unicodedata
from typing import Any

from ..core.config import get_settings
from ..core.errors import DataUnavailableError, NotFoundError
from ..repositories.firestore_repo import FirestoreRepo


def dataset_meta(repo: FirestoreRepo) -> dict:
    meta = repo.get("meta", "dataset")
    if not meta:
        raise DataUnavailableError("Dataset metadata not found; has the data pipeline been run?",
                                   code="dataset_not_loaded")
    return meta


def available_seasons(repo: FirestoreRepo) -> list[str]:
    return list(dataset_meta(repo)["seasons"])


def default_season(repo: FirestoreRepo) -> str:
    seasons = available_seasons(repo)
    configured = get_settings().default_season
    return configured if configured in seasons else seasons[-1]


def resolve_season(repo: FirestoreRepo, season: str | None) -> str:
    seasons = available_seasons(repo)
    s = season or default_season(repo)
    if s not in seasons:
        raise NotFoundError(f"Season {s} is not in the dataset", code="season_not_found",
                            details={"available_seasons": seasons})
    return s


def _index(repo: FirestoreRepo, doc_id: str) -> Any:
    rows = repo.get_index(doc_id)
    if rows is None:
        raise DataUnavailableError(f"Index '{doc_id}' is missing; re-run the data pipeline.",
                                   code="index_missing")
    return rows


def players_index(repo: FirestoreRepo, season: str) -> list[dict]:
    return _index(repo, f"players_{season}")


def teams_index(repo: FirestoreRepo, season: str) -> list[dict]:
    return _index(repo, f"teams_{season}")


def games_index(repo: FirestoreRepo, season: str) -> list[dict]:
    return _index(repo, f"games_{season}")


def periods_index(repo: FirestoreRepo, season: str) -> dict:
    return _index(repo, f"periods_{season}")


def players_directory(repo: FirestoreRepo) -> list[dict]:
    return _index(repo, "players_directory")


def player_row(repo: FirestoreRepo, season: str, player_id: int) -> dict:
    """Season row for one player; distinguishes unknown player from no games that season."""
    by_id = repo.cache.get_or_compute(f"pmap:{season}", lambda: {r["player_id"]: r for r in players_index(repo, season)})
    row = by_id.get(player_id)
    if row is None:
        if not any(p["player_id"] == player_id for p in players_directory(repo)):
            raise NotFoundError(f"Player {player_id} not found", code="player_not_found")
        raise NotFoundError(f"Player {player_id} has no games in {season}", code="player_season_not_found")
    return row


def team_row(repo: FirestoreRepo, season: str, team_id: int) -> dict:
    for t in teams_index(repo, season):
        if t["team_id"] == team_id:
            return t
    raise NotFoundError(f"Team {team_id} not found", code="team_not_found")


def resolve_team_id(repo: FirestoreRepo, season: str, team: str) -> int:
    """Accepts a numeric team id or an abbreviation (case-insensitive)."""
    rows = teams_index(repo, season)
    key = team.strip().upper()
    for t in rows:
        if str(t["team_id"]) == key or (t.get("abbreviation") or "").upper() == key:
            return t["team_id"]
    raise NotFoundError(f"Team '{team}' not found", code="team_not_found",
                        details={"valid": sorted(t["abbreviation"] for t in rows if t.get("abbreviation"))})


def fold(text: str) -> str:
    """Lowercase and strip accents so 'jokic' matches 'Jokić'."""
    return "".join(c for c in unicodedata.normalize("NFKD", text) if not unicodedata.combining(c)).lower()


def mean(values: list[float]) -> float | None:
    vals = [v for v in values if v is not None]
    return sum(vals) / len(vals) if vals else None


def rnd(v: float | None, digits: int = 3) -> float | None:
    return None if v is None or (isinstance(v, float) and math.isnan(v)) else round(v, digits)


def safe_div(a: float | None, b: float | None, digits: int = 4) -> float | None:
    return round(a / b, digits) if a is not None and b else None


def paginate(items: list, page: int, page_size: int) -> dict:
    total = len(items)
    start = (page - 1) * page_size
    return {"items": items[start:start + page_size], "page": page, "page_size": page_size,
            "total": total, "total_pages": max(1, math.ceil(total / page_size))}
