from ..core.errors import NotFoundError
from ..repositories.firestore_repo import FirestoreRepo
from . import metrics as M
from .common import games_index, mean, paginate, players_index, rnd, team_row, teams_index
from .players import list_item

# (block, key, higher_is_better, label). Pace/volume metrics rank "higher = rank 1" by convention.
OFFENSE = {
    "pts": ("per_game", "pts", True, "Points per game"),
    "off_rating": ("advanced", "off_rating", True, "Offensive rating (pts / 100 poss)"),
    "efg_pct": ("four_factors", "efg_pct", True, "Effective FG %"),
    "ts_pct": ("advanced", "ts_pct", True, "True shooting %"),
    "fg_pct": ("per_game", "fg_pct", True, "Field goal %"),
    "fg3_pct": ("per_game", "fg3_pct", True, "3-point %"),
    "ft_pct": ("per_game", "ft_pct", True, "Free throw %"),
    "fg3a": ("per_game", "fg3a", True, "3-point attempts per game"),
    "ast": ("per_game", "ast", True, "Assists per game"),
    "tov_pct": ("four_factors", "tov_pct", False, "Turnover % (0-1)"),
    "oreb_pct": ("four_factors", "oreb_pct", True, "Offensive rebound %"),
    "fta_rate": ("four_factors", "fta_rate", True, "Free throw rate (FTA/FGA)"),
    "pace": ("advanced", "pace", True, "Pace (possessions per 48)"),
}
DEFENSE = {
    "opp_pts": ("root", "opp_pts_per_game", False, "Opponent points per game"),
    "def_rating": ("advanced", "def_rating", False, "Defensive rating (opp pts / 100 poss)"),
    "opp_efg_pct": ("four_factors", "opp_efg_pct", False, "Opponent effective FG %"),
    "opp_tov_pct": ("four_factors", "opp_tov_pct", True, "Opponent turnover % (forced)"),
    "opp_oreb_pct": ("four_factors", "opp_oreb_pct", False, "Opponent offensive rebound %"),
    "opp_fta_rate": ("four_factors", "opp_fta_rate", False, "Opponent free throw rate"),
    "dreb": ("per_game", "dreb", True, "Defensive rebounds per game"),
    "stl": ("per_game", "stl", True, "Steals per game"),
    "blk": ("per_game", "blk", True, "Blocks per game"),
}


def list_teams(repo: FirestoreRepo) -> list[dict]:
    return sorted(repo.list_all("teams"), key=lambda t: t["name"])


def team_doc(repo: FirestoreRepo, team_id: int) -> dict:
    for t in list_teams(repo):
        if t["team_id"] == team_id:
            return t
    raise NotFoundError(f"Team {team_id} not found", code="team_not_found")


def profile(repo: FirestoreRepo, team_id: int, season: str) -> dict:
    team = team_doc(repo, team_id)
    roster = sorted((list_item(r) for r in players_index(repo, season) if r["team_id"] == team_id),
                    key=lambda p: -(p["min"] or 0) * p["gp"])
    return {"team": team, "season": team_row(repo, season, team_id), "roster": roster}


def standings(repo: FirestoreRepo, season: str) -> dict:
    out: dict[str, list] = {"East": [], "West": []}
    for t in teams_index(repo, season):
        r = t["record"]
        out.setdefault(t["conference"], []).append({
            "conference_rank": r.get("conference_rank"), "team_id": t["team_id"],
            "abbreviation": t.get("abbreviation"), "name": t["name"], "wins": r["wins"],
            "losses": r["losses"], "win_pct": r["win_pct"], "games_back": r.get("conference_games_back"),
            "home": r.get("home"), "road": r.get("road"), "last10": r.get("last10"), "streak": r.get("streak"),
            "pts": (t.get("per_game") or {}).get("pts"), "opp_pts": t.get("opp_pts_per_game"),
            "net_rating": (t.get("advanced") or {}).get("net_rating"),
        })
    for rows in out.values():
        rows.sort(key=lambda x: (x["conference_rank"] or 99, -x["win_pct"]))
    return {"season": season, "east": out["East"], "west": out["West"]}


def split_stats(repo: FirestoreRepo, team_id: int, season: str, side: str) -> dict:
    registry = OFFENSE if side == "offense" else DEFENSE
    rows = teams_index(repo, season)
    row = team_row(repo, season, team_id)
    metrics = {}
    for name, (block, key, hib, _label) in registry.items():
        all_vals = [M.value_of(t, block, key) for t in rows]
        v = M.value_of(row, block, key)
        metrics[name] = {"value": v, "rank": M.rank(v, all_vals, hib),
                         "league_avg": rnd(mean(all_vals), 4), "higher_is_better": hib}
    return {"team_id": team_id, "season": season, "side": side, "metrics": metrics}


def game_history(repo: FirestoreRepo, team_id: int, season: str, *, result: str | None, venue: str | None,
                 page: int, page_size: int, order: str) -> dict:
    team_row(repo, season, team_id)
    items = []
    for g in games_index(repo, season):
        if team_id not in (g["home"]["team_id"], g["away"]["team_id"]):
            continue
        me, opp = ("home", "away") if g["home"]["team_id"] == team_id else ("away", "home")
        home = None if g["neutral_site"] else me == "home"
        item = {"game_id": g["game_id"], "date": g["date"], "opponent_id": g[opp]["team_id"],
                "opponent": g[opp]["abbreviation"], "home": home, "neutral_site": g["neutral_site"],
                "wl": g[me]["wl"], "pts": g[me]["pts"], "opp_pts": g[opp]["pts"],
                "margin": g[me]["pts"] - g[opp]["pts"]}
        if result and item["wl"] != result:
            continue
        if venue == "home" and home is not True or venue == "away" and home is not False \
                or venue == "neutral" and not g["neutral_site"]:
            continue
        items.append(item)
    items.sort(key=lambda i: (i["date"], i["game_id"]), reverse=order == "desc")
    return paginate(items, page, page_size)
