"""Rule-based statistical insights. Every insight is computed from Firestore data at request time and
carries the numbers it is based on (`evidence`). No language model and no hardcoded statistics.
"""

import math
import re

from ..repositories.firestore_repo import FirestoreRepo
from . import metrics as M
from .common import (
    available_seasons, games_index, mean, player_row, players_index, rnd, team_row, teams_index,
)
from .dashboard import league_averages
from .players import gamelog
from .shots import THREE_POINT_ZONES
from .teams import DEFENSE, OFFENSE, team_doc

PLAYER_METHOD = (
    "Percentile standouts: >= 90th (or <= 10th for efficiency/turnover metrics) percentile within the "
    "qualified pool. Recent form and home/away splits: Welch z-statistic |z| >= 2 plus a minimum practical "
    "difference. Season-over-season: change above a fixed per-metric threshold, both seasons >= 20 games. "
    "Shooting zones: >= 50 attempts and FG% >= 6 points from league average; shot-diet share >= 15 points "
    "from league average."
)
TEAM_METHOD = (
    "League rank in the top 3 or bottom 3 of 30 teams; home/road and close-game (margin <= 5) win-rate gaps "
    ">= 15 points; Pythagorean expectation (exponent 13.91) vs actual wins >= 4; season-over-season win change "
    ">= 10; shot-diet share >= 5 points from league average."
)
LEAGUE_METHOD = "Season-over-season comparisons of league aggregates and league shot-zone efficiency."

PCT_KEYS = {"fg_pct", "fg3_pct", "ft_pct", "ts_pct", "efg_pct", "usg_pct", "ast_pct", "reb_pct", "pie",
            "opp_efg_pct", "opp_oreb_pct", "oreb_pct", "fta_rate", "opp_fta_rate", "opp_tov_pct", "fg3a_rate"}


def _fmt(metric: str, v: float | None) -> str:
    if v is None:
        return "n/a"
    if metric in PCT_KEYS or (metric == "tov_pct" and v <= 1):
        return f"{v * 100:.1f}%"
    return f"{v:.1f}" if abs(v) < 1000 else f"{v:,.0f}"


def _ordinal(n: float, percentile: bool = False) -> str:
    n = int(round(n))
    if percentile:  # by convention percentiles are reported 1st..99th
        n = min(99, max(1, n))
    suffix = "th" if 10 <= n % 100 <= 20 else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


def _insight(id_: str, category: str, title: str, statement: str, direction: str, metric: str,
             value: float | None, reference: float | None, reference_label: str, evidence: dict) -> dict:
    return {"id": id_, "category": category, "title": title, "statement": statement, "direction": direction,
            "metric": metric, "value": value, "reference_value": reference, "reference_label": reference_label,
            "evidence": evidence}


def _welch(a: list[float], b: list[float]) -> dict | None:
    if len(a) < 2 or len(b) < 2:
        return None
    ma, mb = sum(a) / len(a), sum(b) / len(b)
    va = sum((x - ma) ** 2 for x in a) / (len(a) - 1)
    vb = sum((x - mb) ** 2 for x in b) / (len(b) - 1)
    se = math.sqrt(va / len(a) + vb / len(b))
    if se == 0:
        return None
    return {"mean_a": round(ma, 2), "mean_b": round(mb, 2), "sd_a": round(math.sqrt(va), 2),
            "sd_b": round(math.sqrt(vb), 2), "n_a": len(a), "n_b": len(b), "z": round((ma - mb) / se, 2)}


def _prev_season(repo: FirestoreRepo, season: str) -> str | None:
    seasons = available_seasons(repo)
    i = seasons.index(season)
    return seasons[i - 1] if i > 0 else None


# =============================================================================== players
VOLUME = {"pts", "reb", "ast", "stl", "blk", "min"}
EFFICIENCY = {"fg_pct", "fg3_pct", "ft_pct", "ts_pct", "efg_pct", "tov", "net_rating", "def_rating", "ast_to"}
FORM_THRESHOLDS = {"pts": 3.0, "reb": 1.5, "ast": 1.5, "min": 3.0}
YOY_THRESHOLDS = {"pts": 3.0, "reb": 2.0, "ast": 2.0, "min": 4.0, "ts_pct": 0.03, "usg_pct": 0.03}


def player_insights(repo: FirestoreRepo, player_id: int, season: str) -> dict:
    row = player_row(repo, season, player_id)
    name = row["player_name"]
    out: list[dict] = []

    # 1. Percentile standouts within the qualified pool
    if M.in_pool(row):
        size = M.pool_size(repo, season)
        cands = []
        for metric, p in M.player_percentiles(repo, season, row).items():
            perc = p["percentile"]
            if perc is None or (metric in ("fg3_pct", "ft_pct") and not M.in_pool(row, metric)):
                continue
            if perc >= 90 or (perc <= 10 and metric in EFFICIENCY):
                cands.append((abs(perc - 50), metric, p))
        for _, metric, p in sorted(cands, key=lambda c: -c[0])[:5]:
            label = M.PLAYER_METRICS[metric].label
            good = p["percentile"] >= 90
            out.append(_insight(
                f"percentile:{metric}", "percentile", f"{'Elite' if good else 'Weak'} {label.lower()}",
                f"{name}'s {label.lower()} of {_fmt(metric, p['value'])} is in the {_ordinal(p['percentile'], percentile=True)} "
                f"percentile of {size} qualified players (pool average {_fmt(metric, p['league_avg'])}).",
                "positive" if good else "negative", metric, p["value"], p["league_avg"], "qualified pool average",
                {"percentile": p["percentile"], "pool_size": size, "pool": M.POOL_DEFINITION,
                 "higher_is_better": p["higher_is_better"]}))
    else:
        pg = row.get("per_game") or {}
        out.append(_insight(
            "percentile:not_qualified", "percentile", "Limited sample",
            f"{name} played {row['gp']} games at {_fmt('min', pg.get('min'))} minutes per game, below the "
            f"percentile pool threshold, so league-percentile insights are not reported.",
            "neutral", "gp", row["gp"], M.POOL_MIN_GP, "minimum games for pool",
            {"gp": row["gp"], "mpg": pg.get("min"), "pool": M.POOL_DEFINITION}))

    # 2. Recent form: last 10 games vs the rest of the season; 3. home/away scoring split
    games = gamelog(repo, player_id, season)["games"]
    if len(games) >= 20:
        last, prior = games[-10:], games[:-10]
        for stat, thr in FORM_THRESHOLDS.items():
            w = _welch([g[stat] for g in last if g.get(stat) is not None],
                       [g[stat] for g in prior if g.get(stat) is not None])
            if w and abs(w["z"]) >= 2 and abs(w["mean_a"] - w["mean_b"]) >= thr:
                up = w["mean_a"] > w["mean_b"]
                out.append(_insight(
                    f"form:{stat}", "recent_form", f"{stat.upper()} {'up' if up else 'down'} over the last 10 games",
                    f"{name} averaged {w['mean_a']} {stat} over the last 10 games versus {w['mean_b']} in the "
                    f"previous {w['n_b']} (z = {w['z']}).",
                    "positive" if up != (stat == "tov") else "negative", stat, w["mean_a"], w["mean_b"],
                    "earlier-season average",
                    {**w, "window": "last 10 games vs earlier games", "last_game_date": games[-1]["date"]}))
        home = [g["pts"] for g in games if g.get("home") is True]
        away = [g["pts"] for g in games if g.get("home") is False]
        if len(home) >= 10 and len(away) >= 10:
            w = _welch(home, away)
            if w and abs(w["z"]) >= 2 and abs(w["mean_a"] - w["mean_b"]) >= 3:
                out.append(_insight(
                    "split:home_away_pts", "split", "Home/away scoring split",
                    f"{name} scored {w['mean_a']} points per game at home versus {w['mean_b']} on the road "
                    f"(z = {w['z']}); neutral-site games are excluded.",
                    "neutral", "pts", w["mean_a"], w["mean_b"], "road average", {**w, "a": "home", "b": "road"}))

    # 4. Season-over-season change
    prev = _prev_season(repo, season)
    if prev:
        prev_row = next((r for r in players_index(repo, prev) if r["player_id"] == player_id), None)
        if prev_row and prev_row["gp"] >= 20 and row["gp"] >= 20:
            for metric, thr in YOY_THRESHOLDS.items():
                now, before = M.player_value(row, metric), M.player_value(prev_row, metric)
                if now is None or before is None or abs(now - before) < thr:
                    continue
                up = now > before
                label = M.PLAYER_METRICS[metric].label
                out.append(_insight(
                    f"yoy:{metric}", "season_change", f"{label} {'rose' if up else 'fell'} from {prev}",
                    f"{name}'s {label.lower()} changed from {_fmt(metric, before)} in {prev} to "
                    f"{_fmt(metric, now)} in {season}.",
                    "neutral" if metric in ("min", "usg_pct") else ("positive" if up else "negative"),
                    metric, now, before, f"{prev} value",
                    {"previous_season": prev, "previous_value": before, "current_value": now,
                     "change": rnd(now - before, 4), "threshold": thr,
                     "gp": {"current": row["gp"], "previous": prev_row["gp"]}}))

    # 5. Shooting zones vs league
    shots = repo.get("shot_zones", f"player_{player_id}_{season}")
    if shots:
        for z in shots["zones_basic"]:
            if z["zone"] == "Backcourt" or z["fga"] < 50 or z["fg_pct"] is None or z["league_fg_pct"] is None:
                continue
            diff = z["fg_pct"] - z["league_fg_pct"]
            if abs(diff) >= 0.06:
                out.append(_insight(
                    f"zone:{z['zone']}", "shooting_zone", f"{'Efficient' if diff > 0 else 'Inefficient'} from {z['zone']}",
                    f"{name} shot {_fmt('fg_pct', z['fg_pct'])} on {z['fga']} attempts from {z['zone']} versus a "
                    f"league average of {_fmt('fg_pct', z['league_fg_pct'])}.",
                    "positive" if diff > 0 else "negative", "fg_pct", z["fg_pct"], z["league_fg_pct"],
                    "league average in zone",
                    {"zone": z["zone"], "fga": z["fga"], "fgm": z["fgm"], "difference": round(diff, 4)}))
        three = sum(z["freq"] for z in shots["zones_basic"] if z["zone"] in THREE_POINT_ZONES)
        league = repo.get("shot_zones", f"league_{season}")  # cached; exact league reference
        lg_three = sum(z["freq"] for z in league["zones_basic"] if z["zone"] in THREE_POINT_ZONES) if league else None
        if lg_three is not None and shots["totals"]["fga"] >= 100 and abs(three - lg_three) >= 0.15:
            out.append(_insight(
                "shot_diet:three_share", "shot_diet", "Three-point heavy" if three > lg_three else "Inside-focused",
                f"{_fmt('fg3a_rate', three)} of {name}'s {shots['totals']['fga']} field-goal attempts were "
                f"threes, versus {_fmt('fg3a_rate', lg_three)} league-wide.",
                "neutral", "fg3a_rate", round(three, 4), round(lg_three, 4), "league share",
                {"fga": shots["totals"]["fga"], "fg3a": shots["totals"]["fg3a"]}))

    return {"entity_type": "player", "entity_id": player_id, "name": name, "season": season,
            "method": PLAYER_METHOD, "insights": out}


# =============================================================================== teams
def _wl(s: str | None) -> tuple[int, int] | None:
    m = re.fullmatch(r"(\d+)-(\d+)", s or "")
    return (int(m[1]), int(m[2])) if m else None


def team_insights(repo: FirestoreRepo, team_id: int, season: str) -> dict:
    rows = teams_index(repo, season)
    row = team_row(repo, season, team_id)
    name = team_doc(repo, team_id)["name"]
    out: list[dict] = []

    # 1. League-rank extremes
    registry = {**{k: (*v, "offense") for k, v in OFFENSE.items()},
                **{k: (*v, "defense") for k, v in DEFENSE.items()},
                "net_rating": ("advanced", "net_rating", True, "Net rating", "overall")}
    cands = []
    for metric, (block, key, hib, label, side) in registry.items():
        vals = [M.value_of(t, block, key) for t in rows]
        v = M.value_of(row, block, key)
        r = M.rank(v, vals, hib)
        if r is not None and (r <= 3 or r >= len(rows) - 2):
            cands.append((min(r, len(rows) + 1 - r), metric, block, key, hib, label, side, v, r, mean(vals)))
    for _, metric, block, key, hib, label, side, v, r, avg in sorted(cands)[:6]:
        top = r <= 3
        direction = "neutral" if metric in ("pace", "fg3a") else ("positive" if top else "negative")
        out.append(_insight(
            f"rank:{metric}", f"{side}_rank", f"{_ordinal(r)} in {label.lower()}",
            f"The {name} rank {_ordinal(r)} of {len(rows)} in {label.lower()} ({_fmt(key, v)}; league average "
            f"{_fmt(key, avg)}).",
            direction, metric, v, rnd(avg, 4), "league average",
            {"rank": r, "teams": len(rows), "higher_is_better": hib, "source": f"{block}.{key}"}))

    rec = row["record"]
    # 2. Home vs road
    h, a = _wl(rec.get("home")), _wl(rec.get("road"))
    if h and a and sum(h) and sum(a):
        hp, ap = h[0] / sum(h), a[0] / sum(a)
        if abs(hp - ap) >= 0.15:
            out.append(_insight(
                "split:home_road", "split", "Large home/road gap",
                f"The {name} went {rec['home']} at home ({hp:.1%}) and {rec['road']} on the road ({ap:.1%}).",
                "neutral", "win_pct", round(hp, 3), round(ap, 3), "road win %",
                {"home": rec["home"], "road": rec["road"],
                 "note": "Official home/road records; neutral-site games are assigned by the NBA."}))

    # 3. Close games
    mine = [g for g in games_index(repo, season) if team_id in (g["home"]["team_id"], g["away"]["team_id"])]
    close = [g for g in mine if g["margin"] <= 5]
    if len(close) >= 10:
        cw = sum(1 for g in close if g["winner_team_id"] == team_id)
        cp, wp = cw / len(close), rec["win_pct"]
        if abs(cp - wp) >= 0.15:
            out.append(_insight(
                "close_games", "close_games", f"{'Strong' if cp > wp else 'Poor'} in close games",
                f"The {name} were {cw}-{len(close) - cw} ({cp:.1%}) in games decided by 5 points or fewer, versus "
                f"a {wp:.1%} win rate overall.",
                "positive" if cp > wp else "negative", "close_win_pct", round(cp, 3), wp, "overall win %",
                {"close_games": len(close), "close_wins": cw, "margin_threshold": 5}))

    # 4. Pythagorean expectation (Daryl Morey, exponent 13.91)
    pts, opp = (row.get("per_game") or {}).get("pts"), row.get("opp_pts_per_game")
    gp = rec["wins"] + rec["losses"]
    if pts and opp:
        exp_wins = gp * pts ** 13.91 / (pts ** 13.91 + opp ** 13.91)
        diff = rec["wins"] - exp_wins
        if abs(diff) >= 4:
            out.append(_insight(
                "pythagorean", "luck", f"{'Outperformed' if diff > 0 else 'Underperformed'} point differential",
                f"Scoring {pts} and allowing {opp} per game projects to {exp_wins:.1f} wins; the {name} won "
                f"{rec['wins']}.",
                "neutral", "wins", rec["wins"], round(exp_wins, 1), "Pythagorean expected wins",
                {"pts_per_game": pts, "opp_pts_per_game": opp, "games": gp, "exponent": 13.91,
                 "difference": round(diff, 1)}))

    # 5. Season-over-season wins
    prev = _prev_season(repo, season)
    if prev:
        p = next((t for t in teams_index(repo, prev) if t["team_id"] == team_id), None)
        if p and abs(rec["wins"] - p["record"]["wins"]) >= 10:
            d = rec["wins"] - p["record"]["wins"]
            out.append(_insight(
                "yoy:wins", "season_change", f"{abs(d)} {'more' if d > 0 else 'fewer'} wins than {prev}",
                f"The {name} went {rec['wins']}-{rec['losses']} after {p['record']['wins']}-{p['record']['losses']} "
                f"in {prev}.",
                "positive" if d > 0 else "negative", "wins", rec["wins"], p["record"]["wins"], f"{prev} wins",
                {"previous_season": prev, "change": d}))

    # 6. Shot diet vs league
    ts, ls = repo.get("shot_zones", f"team_{team_id}_{season}"), repo.get("shot_zones", f"league_{season}")
    if ts and ls:
        for zone_set, label, key in ((THREE_POINT_ZONES, "three-point attempts", "three"),
                                     ({"Restricted Area"}, "restricted-area attempts", "rim")):
            share = sum(z["freq"] for z in ts["zones_basic"] if z["zone"] in zone_set)
            lg = sum(z["freq"] for z in ls["zones_basic"] if z["zone"] in zone_set)
            if abs(share - lg) >= 0.05:
                out.append(_insight(
                    f"shot_diet:{key}", "shot_diet", f"{'More' if share > lg else 'Fewer'} {label} than average",
                    f"{share:.1%} of field-goal attempts by the {name} were {label} versus {lg:.1%} league-wide.",
                    "neutral", f"{key}_share", round(share, 4), round(lg, 4), "league share",
                    {"team_fga": ts["totals"]["fga"], "league_fga": ls["totals"]["fga"]}))

    return {"entity_type": "team", "entity_id": team_id, "name": name, "season": season,
            "method": TEAM_METHOD, "insights": out}


# =============================================================================== league
def league_insights(repo: FirestoreRepo, season: str) -> dict:
    out: list[dict] = []
    cur = league_averages(repo, season)
    prev = _prev_season(repo, season)
    lg_shots = repo.get("shot_zones", f"league_{season}")

    if prev:
        old = league_averages(repo, prev)
        for metric, label, getter in (
            ("avg_total_points", "Combined points per game", lambda a: a["avg_total_points"]),
            ("pace", "Average pace", lambda a: a["advanced"]["pace"]),
            ("off_rating", "Average offensive rating", lambda a: a["advanced"]["off_rating"]),
            ("fg3a", "Team 3-point attempts per game", lambda a: a["per_team_game"]["fg3a"]),
        ):
            now, before = getter(cur), getter(old)
            if now is None or before is None:
                continue
            d = now - before
            out.append(_insight(
                f"league:{metric}", "league_trend", f"{label} {'up' if d > 0 else 'down' if d < 0 else 'flat'} vs {prev}",
                f"{label} was {now:.1f} in {season} versus {before:.1f} in {prev} ({d:+.1f}).",
                "neutral", metric, now, before, f"{prev} value",
                {"previous_season": prev, "change": round(d, 2), "method": cur["method"]}))

    if cur["home_win_pct"] is not None:
        hw = cur["home_win_pct"]
        non_neutral = cur["games"] - cur["neutral_site_games"]
        out.append(_insight(
            "league:home_win_pct", "home_court", "Home-court advantage",
            f"Home teams won {hw:.1%} of {non_neutral} non-neutral games in {season}.",
            "neutral", "home_win_pct", hw, 0.5, "no advantage (50%)",
            {"games": non_neutral, "neutral_site_games_excluded": cur["neutral_site_games"]}))

    if lg_shots:
        zones = []
        for z in lg_shots["zones_basic"]:
            if z["zone"] == "Backcourt" or not z["fga"]:
                continue
            value = 3 if z["zone"] in THREE_POINT_ZONES else 2
            zones.append((round(value * z["fg_pct"], 3), z))
        zones.sort(key=lambda t: -t[0])
        best, worst = zones[0], zones[-1]
        out.append(_insight(
            "league:zone_efficiency", "shot_value", f"{best[1]['zone']} is the most valuable shot",
            f"League-wide, {best[1]['zone']} attempts produced {best[0]:.2f} points per shot versus "
            f"{worst[0]:.2f} for {worst[1]['zone']}.",
            "neutral", "points_per_shot", best[0], worst[0], f"{worst[1]['zone']} points per shot",
            {"zones": [{"zone": z["zone"], "points_per_shot": pps, "fga": z["fga"], "fg_pct": z["fg_pct"],
                        "share": z["freq"]} for pps, z in zones],
             "note": "Points per shot = shot value x FG%; excludes free throws and and-ones."}))

    return {"entity_type": "league", "entity_id": None, "name": "NBA", "season": season,
            "method": LEAGUE_METHOD, "insights": out}
