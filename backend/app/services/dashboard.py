from ..repositories.firestore_repo import FirestoreRepo
from . import metrics as M
from .common import available_seasons, games_index, mean, players_index, rnd, safe_div, teams_index
from .teams import standings

LEADER_STATS = ("pts", "reb", "ast", "stl", "blk", "fg3m", "min")


def leaders(repo: FirestoreRepo, season: str, stat: str, limit: int) -> dict:
    min_gp = M.leaders_min_gp(repo, season)
    rows = [r for r in players_index(repo, season)
            if r["gp"] >= min_gp and (r.get("per_game") or {}).get(stat) is not None]
    rows.sort(key=lambda r: (-r["per_game"][stat], r["player_name"]))
    out, prev, prev_rank = [], None, 0
    for i, r in enumerate(rows[:limit]):
        v = r["per_game"][stat]
        prev_rank = prev_rank if v == prev else i + 1
        prev = v
        out.append({"rank": prev_rank, "player_id": r["player_id"], "name": r["player_name"],
                    "team": r["team_abbreviation"], "gp": r["gp"], "value": v})
    return {"season": season, "stat": stat,
            "qualification": f"Per-game average; minimum {min_gp} games played (70% of the team schedule)",
            "leaders": out}


def league_averages(repo: FirestoreRepo, season: str) -> dict:
    def compute() -> dict:
        teams = teams_index(repo, season)
        games = games_index(repo, season)
        pg = [t.get("per_game") or {} for t in teams]
        s = lambda k: sum(p.get(k) or 0 for p in pg)  # noqa: E731
        per_team_game = {k: rnd(mean([p.get(k) for p in pg]), 2)
                         for k in ("pts", "reb", "oreb", "dreb", "ast", "stl", "blk", "tov", "pf",
                                   "fgm", "fga", "fg3m", "fg3a", "ftm", "fta")}
        per_team_game |= {"fg_pct": safe_div(s("fgm"), s("fga")), "fg3_pct": safe_div(s("fg3m"), s("fg3a")),
                          "ft_pct": safe_div(s("ftm"), s("fta")), "fg3a_rate": safe_div(s("fg3a"), s("fga"))}
        adv = {k: rnd(mean([(t.get("advanced") or {}).get(k) for t in teams]), 3)
               for k in ("pace", "off_rating", "def_rating", "efg_pct", "ts_pct")}
        non_neutral = [g for g in games if not g["neutral_site"]]
        return {
            "season": season,
            "method": "Counting stats: mean of the 30 teams' per-game averages. Percentages: ratio of summed "
                      "team per-game makes/attempts (every team plays the same number of games). Advanced: "
                      "mean of team values published by NBA Stats.",
            "teams": len(teams), "games": len(games), "per_team_game": per_team_game, "advanced": adv,
            "avg_total_points": rnd(mean([g["home"]["pts"] + g["away"]["pts"] for g in games]), 2),
            "home_win_pct": safe_div(sum(1 for g in non_neutral if g["home"]["wl"] == "W"), len(non_neutral)),
            "neutral_site_games": len(games) - len(non_neutral),
        }
    return repo.cache.get_or_compute(f"league_avg:{season}", compute)


def summary(repo: FirestoreRepo, season: str, limit: int) -> dict:
    teams = teams_index(repo, season)
    games = games_index(repo, season)
    best = max(teams, key=lambda t: (t["record"]["win_pct"], t["record"]["wins"]))
    best_net = max(teams, key=lambda t: (t.get("advanced") or {}).get("net_rating") or -999)
    return {
        "season": season,
        "available_seasons": available_seasons(repo),
        "summary": {
            "games": len(games), "teams": len(teams), "players": len(players_index(repo, season)),
            "total_points": sum(g["home"]["pts"] + g["away"]["pts"] for g in games),
            "best_record": {"team_id": best["team_id"], "abbreviation": best["abbreviation"],
                            "wins": best["record"]["wins"], "losses": best["record"]["losses"]},
            "best_net_rating": {"team_id": best_net["team_id"], "abbreviation": best_net["abbreviation"],
                                "net_rating": best_net["advanced"]["net_rating"]},
        },
        "averages": league_averages(repo, season),
        "leaders": {s: leaders(repo, season, s, limit) for s in ("pts", "reb", "ast")},
        "standings": standings(repo, season),
    }
