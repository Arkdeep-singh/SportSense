"""Metric registry, qualification pools, percentiles and league ranks.

All values come from the season indexes; nothing here is hardcoded data.
"""

import math
from dataclasses import dataclass

from ..repositories.firestore_repo import FirestoreRepo
from .common import mean, players_index, rnd, teams_index


@dataclass(frozen=True)
class Metric:
    block: str          # per_game | advanced | four_factors | root
    key: str
    higher_is_better: bool
    label: str


PLAYER_METRICS: dict[str, Metric] = {
    "pts": Metric("per_game", "pts", True, "Points per game"),
    "reb": Metric("per_game", "reb", True, "Rebounds per game"),
    "ast": Metric("per_game", "ast", True, "Assists per game"),
    "stl": Metric("per_game", "stl", True, "Steals per game"),
    "blk": Metric("per_game", "blk", True, "Blocks per game"),
    "tov": Metric("per_game", "tov", False, "Turnovers per game"),
    "min": Metric("per_game", "min", True, "Minutes per game"),
    "fg_pct": Metric("per_game", "fg_pct", True, "Field goal %"),
    "fg3_pct": Metric("per_game", "fg3_pct", True, "3-point %"),
    "ft_pct": Metric("per_game", "ft_pct", True, "Free throw %"),
    "efg_pct": Metric("advanced", "efg_pct", True, "Effective FG %"),
    "ts_pct": Metric("advanced", "ts_pct", True, "True shooting %"),
    "usg_pct": Metric("advanced", "usg_pct", True, "Usage %"),
    "ast_pct": Metric("advanced", "ast_pct", True, "Assist %"),
    "reb_pct": Metric("advanced", "reb_pct", True, "Rebound %"),
    "ast_to": Metric("advanced", "ast_to", True, "Assist/turnover ratio"),
    "off_rating": Metric("advanced", "off_rating", True, "Offensive rating"),
    "def_rating": Metric("advanced", "def_rating", False, "Defensive rating"),
    "net_rating": Metric("advanced", "net_rating", True, "Net rating"),
    "pie": Metric("advanced", "pie", True, "Player impact estimate"),
}

POOL_MIN_GP = 20
POOL_MIN_MPG = 15.0
POOL_DEFINITION = (
    f"Players with >= {POOL_MIN_GP} games and >= {POOL_MIN_MPG:g} minutes per game in the season; "
    "3P% additionally requires >= 1.0 3PA per game and FT% >= 1.0 FTA per game."
)


def value_of(row: dict, block: str, key: str) -> float | None:
    src = row if block == "root" else (row.get(block) or {})
    v = src.get(key)
    return float(v) if v is not None else None


def player_value(row: dict, metric: str) -> float | None:
    m = PLAYER_METRICS[metric]
    return value_of(row, m.block, m.key)


def in_pool(row: dict, metric: str | None = None) -> bool:
    pg = row.get("per_game") or {}
    if row.get("gp", 0) < POOL_MIN_GP or (pg.get("min") or 0) < POOL_MIN_MPG:
        return False
    if metric == "fg3_pct":
        return (pg.get("fg3a") or 0) >= 1.0
    if metric == "ft_pct":
        return (pg.get("fta") or 0) >= 1.0
    return True


def pool_values(repo: FirestoreRepo, season: str, metric: str) -> list[float]:
    def compute() -> list[float]:
        rows = players_index(repo, season)
        return sorted(v for r in rows if in_pool(r, metric) and (v := player_value(r, metric)) is not None)
    return repo.cache.get_or_compute(f"pool:{season}:{metric}", compute)


def pool_size(repo: FirestoreRepo, season: str) -> int:
    return repo.cache.get_or_compute(
        f"poolsize:{season}", lambda: sum(1 for r in players_index(repo, season) if in_pool(r)))


def percentile(value: float | None, values: list[float], higher_is_better: bool) -> float | None:
    """Mid-rank percentile: share of the pool below the value (+ half of ties), 0-100."""
    if value is None or not values:
        return None
    below = sum(1 for v in values if v < value)
    equal = sum(1 for v in values if v == value)
    p = 100.0 * (below + 0.5 * equal) / len(values)
    return round(p if higher_is_better else 100.0 - p, 1)


def player_percentiles(repo: FirestoreRepo, season: str, row: dict, metrics: list[str] | None = None) -> dict:
    out = {}
    for name in metrics or list(PLAYER_METRICS):
        m = PLAYER_METRICS[name]
        vals = pool_values(repo, season, name)
        v = player_value(row, name)
        out[name] = {"value": v, "percentile": percentile(v, vals, m.higher_is_better),
                     "league_avg": rnd(mean(vals), 4), "higher_is_better": m.higher_is_better}
    return out


def leaders_min_gp(repo: FirestoreRepo, season: str) -> int:
    """NBA per-game leader qualification: >= 70% of the season's scheduled team games."""
    max_games = max(t["record"]["wins"] + t["record"]["losses"] for t in teams_index(repo, season))
    return math.ceil(0.7 * max_games)


def rank(value: float | None, values: list[float | None], higher_is_better: bool) -> int | None:
    """Competition rank (1 = best); ties share the better rank."""
    if value is None:
        return None
    valid = [v for v in values if v is not None]
    better = sum(1 for v in valid if (v > value if higher_is_better else v < value))
    return better + 1
