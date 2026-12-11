from ..core.errors import NotFoundError
from ..repositories.firestore_repo import FirestoreRepo
from . import metrics as M
from .common import fold, paginate, player_row, players_directory, players_index, resolve_team_id, rnd

SORT_FIELDS = {
    "name": None, "age": None, "gp": None,
    **{k: k for k in ("pts", "reb", "ast", "stl", "blk", "tov", "min", "fg_pct", "fg3_pct", "ft_pct",
                      "ts_pct", "usg_pct")},
}
TREND_STATS = ("pts", "reb", "ast", "stl", "blk", "tov", "min", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta",
               "oreb", "dreb", "plus_minus", "fg_pct", "fg3_pct", "ft_pct")
PCT_PARTS = {"fg_pct": ("fgm", "fga"), "fg3_pct": ("fg3m", "fg3a"), "ft_pct": ("ftm", "fta")}


def list_item(r: dict) -> dict:
    pg, adv = r.get("per_game") or {}, r.get("advanced") or {}
    return {
        "player_id": r["player_id"], "name": r["player_name"], "team_id": r["team_id"],
        "team": r["team_abbreviation"], "teams": r.get("teams") or [], "position": r.get("position"),
        "age": r.get("age"), "gp": r["gp"],
        **{k: pg.get(k) for k in ("min", "pts", "reb", "ast", "stl", "blk", "tov", "fg_pct", "fg3_pct", "ft_pct")},
        "ts_pct": adv.get("ts_pct"), "usg_pct": adv.get("usg_pct"),
    }


def _matches_position(pos: str | None, wanted: str) -> bool:
    return bool(pos) and wanted in pos.split("-")


def list_players(repo: FirestoreRepo, season: str, *, team: str | None, position: str | None, q: str | None,
                 min_gp: int, sort: str, order: str, page: int, page_size: int) -> dict:
    rows = players_index(repo, season)
    if team:
        tid = resolve_team_id(repo, season, team)
        rows = [r for r in rows if r["team_id"] == tid]
    if position:
        rows = [r for r in rows if _matches_position(r.get("position"), position)]
    if q:
        needle = fold(q)
        rows = [r for r in rows if needle in fold(r["player_name"])]
    rows = [r for r in rows if r["gp"] >= min_gp]
    items = [list_item(r) for r in rows]

    if sort == "name":
        items.sort(key=lambda i: fold(i["name"]), reverse=order == "desc")
    else:
        present = [i for i in items if i[sort] is not None]
        missing = [i for i in items if i[sort] is None]  # nulls always last
        present.sort(key=lambda i: (i[sort], -i["player_id"]), reverse=order == "desc")
        items = present + missing
    return paginate(items, page, page_size)


def search_players(repo: FirestoreRepo, q: str, limit: int) -> list[dict]:
    needle = fold(q.strip())
    scored = []
    for p in players_directory(repo):
        name = fold(p["name"])
        if needle not in name:
            continue
        tokens = name.split()
        score = 0 if name.startswith(needle) else 1 if any(t.startswith(needle) for t in tokens) else 2
        scored.append((score, -len(p["seasons"]), name, p))
    scored.sort(key=lambda s: s[:3])
    return [s[3] for s in scored[:limit]]


def profile(repo: FirestoreRepo, player_id: int) -> dict:
    doc = repo.get("players", str(player_id))
    if doc is None:
        raise NotFoundError(f"Player {player_id} not found", code="player_not_found")
    return doc


def season_stats(repo: FirestoreRepo, player_id: int, season: str) -> dict:
    return player_row(repo, season, player_id)


def gamelog(repo: FirestoreRepo, player_id: int, season: str) -> dict:
    player_row(repo, season, player_id)  # 404s with a precise reason, no extra read
    doc = repo.get("player_gamelogs", f"{player_id}_{season}")
    if doc is None:
        raise NotFoundError(f"Game log for player {player_id} in {season} not found", code="gamelog_not_found")
    return doc


def trend(repo: FirestoreRepo, player_id: int, season: str, stat: str, window: int) -> dict:
    games = gamelog(repo, player_id, season)["games"]
    points = []
    for i, g in enumerate(games):
        win = games[max(0, i - window + 1): i + 1]
        if stat in PCT_PARTS:
            made, att = PCT_PARTS[stat]
            value = rnd(g[made] / g[att], 4) if g.get(att) else None
            a = sum(x.get(att) or 0 for x in win)
            rolling = rnd(sum(x.get(made) or 0 for x in win) / a, 4) if a else None
        else:
            value = g.get(stat)
            vals = [x.get(stat) for x in win if x.get(stat) is not None]
            rolling = rnd(sum(vals) / len(vals), 2) if vals else None
        points.append({"game_number": i + 1, "game_id": g["game_id"], "date": g["date"], "opp": g["opp"],
                       "value": value, "rolling_avg": rolling})

    if stat in PCT_PARTS:
        made, att = PCT_PARTS[stat]
        tot_a = sum(g.get(att) or 0 for g in games)
        season_avg = rnd(sum(g.get(made) or 0 for g in games) / tot_a, 4) if tot_a else None
        method = f"Rolling {window}-game ratio of summed {made}/{att} (not an average of per-game percentages)"
    else:
        vals = [g.get(stat) for g in games if g.get(stat) is not None]
        season_avg = rnd(sum(vals) / len(vals), 2) if vals else None
        method = f"Trailing {window}-game mean (shorter at the start of the season)"
    return {"player_id": player_id, "season": season, "stat": stat, "window": window, "method": method,
            "season_avg": season_avg, "last_window_avg": points[-1]["rolling_avg"] if points else None,
            "points": points}


def advanced(repo: FirestoreRepo, player_id: int, season: str) -> dict:
    row = player_row(repo, season, player_id)
    return {
        "player_id": player_id, "season": season, "player_name": row["player_name"],
        "qualified": M.in_pool(row),
        "pool": {"definition": M.POOL_DEFINITION, "size": M.pool_size(repo, season)},
        "advanced": row.get("advanced"),
        "percentiles": M.player_percentiles(repo, season, row),
    }
