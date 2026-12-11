from ..core.errors import NotFoundError
from ..repositories.firestore_repo import FirestoreRepo
from . import metrics as M
from .common import players_index

COMPARE_METRICS = ["pts", "reb", "ast", "stl", "blk", "tov", "min", "fg_pct", "fg3_pct", "ft_pct", "efg_pct",
                   "ts_pct", "usg_pct", "ast_pct", "reb_pct", "off_rating", "def_rating", "net_rating", "pie"]


def compare_players(repo: FirestoreRepo, season: str, ids: list[int]) -> dict:
    by_id = {r["player_id"]: r for r in players_index(repo, season)}
    missing = [i for i in ids if i not in by_id]
    if missing:
        raise NotFoundError(f"No {season} data for player(s) {missing}", code="player_season_not_found",
                            details={"missing_player_ids": missing})

    players = []
    for pid in ids:
        r = by_id[pid]
        players.append({
            "player_id": pid, "name": r["player_name"], "team": r["team_abbreviation"],
            "position": r.get("position"), "gp": r["gp"], "qualified": M.in_pool(r),
            "per_game": r.get("per_game"), "advanced": r.get("advanced"),
            "percentiles": M.player_percentiles(repo, season, r, COMPARE_METRICS),
        })

    leaders = {}
    for metric in COMPARE_METRICS:
        vals = {p["player_id"]: p["percentiles"][metric]["value"] for p in players}
        valid = {k: v for k, v in vals.items() if v is not None}
        if valid:
            best = (max if M.PLAYER_METRICS[metric].higher_is_better else min)(valid.values())
            leaders[metric] = [k for k, v in valid.items() if v == best]
    return {"season": season, "pool": {"definition": M.POOL_DEFINITION, "size": M.pool_size(repo, season)},
            "players": players, "leaders": leaders}
