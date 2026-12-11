from datetime import date

from ..core.errors import NotFoundError
from ..repositories.firestore_repo import FirestoreRepo
from .common import games_index, paginate, periods_index, resolve_team_id, safe_div

FORMULAS = {
    "game_score": "PTS + 0.4*FGM - 0.7*FGA - 0.4*(FTA-FTM) + 0.7*OREB + 0.3*DREB + STL + 0.7*AST "
                  "+ 0.7*BLK - 0.4*PF - TOV (John Hollinger)",
    "efg_pct": "(FGM + 0.5*FG3M) / FGA",
    "tov_pct": "TOV / (FGA + 0.44*FTA + TOV)",
    "oreb_pct": "OREB / (OREB + opponent DREB)",
    "ft_rate": "FTA / FGA",
}
COMPARE_STATS = ("pts", "fgm", "fga", "fg_pct", "fg3m", "fg3a", "fg3_pct", "ftm", "fta", "ft_pct",
                 "reb", "oreb", "dreb", "ast", "stl", "blk", "tov", "pf")
PERIOD_NOTE = ("Per-period values are field goals only, derived from NBA shot events. The source has no "
               "per-quarter free throws, rebounds or final points.")


def list_games(repo: FirestoreRepo, season: str, *, team: str | None, date_from: date | None,
               date_to: date | None, page: int, page_size: int, order: str) -> dict:
    rows = games_index(repo, season)
    if team:
        tid = resolve_team_id(repo, season, team)
        rows = [g for g in rows if tid in (g["home"]["team_id"], g["away"]["team_id"])]
    if date_from:
        rows = [g for g in rows if g["date"] >= date_from.isoformat()]
    if date_to:
        rows = [g for g in rows if g["date"] <= date_to.isoformat()]
    rows = sorted(rows, key=lambda g: (g["date"], g["game_id"]), reverse=order == "desc")
    return paginate(rows, page, page_size)


def game_score(p: dict) -> float:
    g = lambda k: p.get(k) or 0  # noqa: E731
    return round(g("pts") + 0.4 * g("fgm") - 0.7 * g("fga") - 0.4 * (g("fta") - g("ftm")) + 0.7 * g("oreb")
                 + 0.3 * g("dreb") + g("stl") + 0.7 * g("ast") + 0.7 * g("blk") - 0.4 * g("pf") - g("tov"), 1)


def _four_factors(box: dict, opp_box: dict) -> dict:
    return {
        "efg_pct": safe_div((box["fgm"] or 0) + 0.5 * (box["fg3m"] or 0), box["fga"]),
        "tov_pct": safe_div(box["tov"], (box["fga"] or 0) + 0.44 * (box["fta"] or 0) + (box["tov"] or 0)),
        "oreb_pct": safe_div(box["oreb"], (box["oreb"] or 0) + (opp_box["dreb"] or 0)),
        "ft_rate": safe_div(box["fta"], box["fga"]),
    }


def _periods(rows: list[dict]) -> list[dict]:
    return [{**p, "fg_pct": safe_div(p["fgm"], p["fga"]), "fg_points": 2 * p["fgm"] + p["fg3m"]}
            for p in sorted(rows, key=lambda p: p["period"])]


def game_detail(repo: FirestoreRepo, game_id: str) -> dict:
    g = repo.get("games", game_id)
    if g is None:
        raise NotFoundError(f"Game {game_id} not found", code="game_not_found")
    home, away = g["home"], g["away"]
    hb, ab = home["box"], away["box"]

    comparison = [{"stat": s, "home": hb.get(s), "away": ab.get(s),
                   "diff": round(hb[s] - ab[s], 4) if hb.get(s) is not None and ab.get(s) is not None else None}
                  for s in COMPARE_STATS]
    performers = sorted(({"player_id": p["player_id"], "name": p["name"], "team_id": p["team_id"],
                          "game_score": game_score(p), "pts": p.get("pts"), "reb": p.get("reb"),
                          "ast": p.get("ast")} for p in g["players"]),
                        key=lambda p: -p["game_score"])

    pdata = periods_index(repo, g["season"]).get(game_id)
    if pdata and pdata["teams"]:
        periods = {"available": True, "matches_box_score": pdata["matches_box_score"], "note": PERIOD_NOTE,
                   "home": _periods(pdata["teams"].get(str(home["team_id"]), [])),
                   "away": _periods(pdata["teams"].get(str(away["team_id"]), []))}
    else:
        periods = {"available": False, "matches_box_score": None, "note": "No shot events for this game.",
                   "home": [], "away": []}

    return {**g, "comparison": comparison,
            "four_factors": {"home": _four_factors(hb, ab), "away": _four_factors(ab, hb)},
            "top_performers": performers[:5], "periods": periods, "formulas": FORMULAS}
