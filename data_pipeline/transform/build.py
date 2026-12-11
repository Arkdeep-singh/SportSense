"""Step 2: build validated, Firestore-ready documents from raw snapshots.

Output: data/processed/firestore/<collection>.json  (list of {"id": ..., "data": {...}})
        data/processed/validation_report.json
Hard validation failures abort the pipeline before anything is uploaded.
"""

import json
import logging
import re
from collections import defaultdict
from datetime import UTC, datetime

import pandas as pd
from nba_api.stats.static import teams as static_teams

from ..config import (
    DOC_MAX_BYTES, DOCS_DIR, PIPELINE_VERSION, PROFILE_SEASON, PULL_LOG, RAW_DIR,
    SEASON_TYPE, VALIDATION_REPORT,
)
from . import shots as shot_agg
from .common import Report, clean, pick, ratio
from .indexes import build_indexes, index_doc, period_shooting

log = logging.getLogger(__name__)

BOX = {  # output key -> NBA Stats column (shared by game logs and dashboards)
    "min": "MIN", "pts": "PTS", "reb": "REB", "oreb": "OREB", "dreb": "DREB", "ast": "AST",
    "stl": "STL", "blk": "BLK", "tov": "TOV", "pf": "PF", "fgm": "FGM", "fga": "FGA",
    "fg3m": "FG3M", "fg3a": "FG3A", "ftm": "FTM", "fta": "FTA", "plus_minus": "PLUS_MINUS",
}
PCTS = {"fg_pct": "FG_PCT", "fg3_pct": "FG3_PCT", "ft_pct": "FT_PCT"}
PLAYER_ADV = {
    "off_rating": "OFF_RATING", "def_rating": "DEF_RATING", "net_rating": "NET_RATING",
    "ast_pct": "AST_PCT", "ast_to": "AST_TO", "ast_ratio": "AST_RATIO", "oreb_pct": "OREB_PCT",
    "dreb_pct": "DREB_PCT", "reb_pct": "REB_PCT", "tov_pct": "TM_TOV_PCT", "efg_pct": "EFG_PCT",
    "ts_pct": "TS_PCT", "usg_pct": "USG_PCT", "pace": "PACE", "pie": "PIE", "poss": "POSS",
}
TEAM_ADV = {k: v for k, v in PLAYER_ADV.items() if k not in ("usg_pct",)}
FOUR_FACTORS = {
    "efg_pct": "EFG_PCT", "fta_rate": "FTA_RATE", "tov_pct": "TM_TOV_PCT", "oreb_pct": "OREB_PCT",
    "opp_efg_pct": "OPP_EFG_PCT", "opp_fta_rate": "OPP_FTA_RATE", "opp_tov_pct": "OPP_TOV_PCT",
    "opp_oreb_pct": "OPP_OREB_PCT",
}


def _raw(season: str, name: str) -> pd.DataFrame:
    return pd.read_parquet(RAW_DIR / season / f"{name}.parquet")


def _fix_pcts(d: dict, made_att: dict[str, tuple[str, str]], src: dict) -> None:
    """NBA Stats reports 0.0 for a percentage with zero attempts; store None instead."""
    for key, (m, a) in made_att.items():
        if not src.get(a):
            d[key] = None


def _int_or_none(v) -> int | None:
    try:
        return int(float(v)) if v is not None and str(v).strip() not in ("", "nan", "None") else None
    except ValueError:
        return None


def _height_in(h) -> int | None:
    m = re.fullmatch(r"(\d)-(\d{1,2})", str(h or "").strip())
    return int(m[1]) * 12 + int(m[2]) if m else None


# --------------------------------------------------------------------------- builders

def build_teams(report: Report) -> dict[str, dict]:
    standings = _raw(PROFILE_SEASON, "standings").set_index("TeamID")
    docs = {}
    for t in static_teams.get_teams():
        s = standings.loc[t["id"]] if t["id"] in standings.index else None
        docs[str(t["id"])] = {
            "team_id": t["id"], "abbreviation": t["abbreviation"], "name": t["full_name"],
            "nickname": t["nickname"], "city": t["city"], "state": t["state"],
            "year_founded": t["year_founded"],
            "conference": s["Conference"] if s is not None else None,
            "division": s["Division"] if s is not None else None,
        }
    report.check("teams.count == 30", len(docs) == 30, len(docs))
    report.check("teams.conference_present", all(d["conference"] for d in docs.values()),
                 [d["abbreviation"] for d in docs.values() if not d["conference"]])
    return docs


def build_season(season: str, report: Report, team_abbr: dict[int, str]) -> dict[str, dict[str, dict]]:
    out: dict[str, dict[str, dict]] = defaultdict(dict)
    missing: set[str] = set()
    p = f"{season}."

    pgl = _raw(season, "player_gamelog")
    tgl = _raw(season, "team_gamelog")
    # Neutral-site games (international games, NBA Cup knockout rounds) list BOTH teams as "@",
    # so the source provides no home team. We flag them rather than guessing a home side.
    home_rows = tgl["MATCHUP"].str.contains(" vs. ", regex=False).groupby(tgl["GAME_ID"]).sum()
    neutral_games = set(home_rows[home_rows == 0].index)
    for df in (pgl, tgl):
        df["HOME"] = df["MATCHUP"].str.contains(" vs. ", regex=False)
        df["NEUTRAL"] = df["GAME_ID"].isin(neutral_games)
        df["OPP"] = df["MATCHUP"].str.split().str[-1]
    report.checks[p + "games.neutral_site"] = {"ok": True, "detail": sorted(neutral_games)}

    report.check(p + "player_gamelog.unique(player,game)",
                 not pgl.duplicated(["PLAYER_ID", "GAME_ID"]).any(),
                 int(pgl.duplicated(["PLAYER_ID", "GAME_ID"]).sum()))
    report.check(p + "player_gamelog.no_null_keys",
                 not pgl[["PLAYER_ID", "GAME_ID", "GAME_DATE", "TEAM_ID"]].isna().any().any(), "null keys")
    report.check(p + "player_gamelog.non_negative_box",
                 bool((pgl[["PTS", "REB", "AST", "FGA", "FGM", "MIN"]].fillna(0) >= 0).all().all()), "negatives")
    report.check(p + "player_gamelog.fgm<=fga", bool((pgl.FGM <= pgl.FGA).all()),
                 int((pgl.FGM > pgl.FGA).sum()))

    # ---- games (pair team rows by GAME_ID) ----
    lines_by_game = {gid: g for gid, g in pgl.groupby("GAME_ID")}
    bad_pairs, pts_mismatch = [], []
    team_games = tgl.groupby("TEAM_ID").size()
    report.check(p + "team_games == 82 each", bool((team_games == 82).all()),
                 team_games[team_games != 82].to_dict() or "all 82")
    opp_pts: dict[int, list[int]] = defaultdict(list)

    for gid, g in tgl.groupby("GAME_ID"):
        neutral = gid in neutral_games
        if len(g) != 2 or (not neutral and int(g.HOME.sum()) != 1):
            bad_pairs.append(gid)
            continue
        if neutral:  # no home team in source: fill the two slots in alphabetical order, flagged
            h, a = g.sort_values("TEAM_ABBREVIATION").iloc[0], g.sort_values("TEAM_ABBREVIATION").iloc[1]
        else:
            h, a = g[g.HOME].iloc[0], g[~g.HOME].iloc[0]
        lines = lines_by_game.get(gid, pd.DataFrame())
        sides = {}
        for side, row in (("home", h), ("away", a)):
            box = pick(row, BOX | PCTS, missing)
            _fix_pcts(box, {"fg_pct": ("fgm", "fga"), "fg3_pct": ("fg3m", "fg3a"), "ft_pct": ("ftm", "fta")}, box)
            sides[side] = {"team_id": int(row.TEAM_ID), "abbreviation": row.TEAM_ABBREVIATION,
                           "pts": int(row.PTS), "wl": row.WL, "box": box}
            player_pts = int(lines[lines.TEAM_ID == row.TEAM_ID].PTS.sum()) if len(lines) else 0
            if player_pts != int(row.PTS):
                pts_mismatch.append((gid, int(row.TEAM_ID), player_pts, int(row.PTS)))
        if h.WL == a.WL or h.PTS == a.PTS:
            bad_pairs.append(gid)
            continue
        opp_pts[int(h.TEAM_ID)].append(int(a.PTS))
        opp_pts[int(a.TEAM_ID)].append(int(h.PTS))
        players = [
            {"player_id": int(r.PLAYER_ID), "name": r.PLAYER_NAME, "team_id": int(r.TEAM_ID),
             **pick(r, BOX, missing)}
            for r in lines.sort_values("PTS", ascending=False).itertuples(index=False)
            for r in [pd.Series(r._asdict())]
        ]
        out["games"][str(gid)] = {
            "game_id": str(gid), "season": season, "date": str(h.GAME_DATE)[:10], "neutral_site": neutral,
            "home": sides["home"], "away": sides["away"],
            "winner_team_id": int(h.TEAM_ID) if h.WL == "W" else int(a.TEAM_ID),
            "margin": abs(int(h.PTS) - int(a.PTS)), "players": players,
        }
    report.check(p + "games.valid_pairs", not bad_pairs, bad_pairs[:10])
    report.check(p + "games.count == 1230", len(out["games"]) == 1230, len(out["games"]))
    report.check(p + "games.player_pts_sum == team_pts", not pts_mismatch, pts_mismatch[:10])

    # ---- player season stats ----
    tot = _raw(season, "player_base_totals").set_index("PLAYER_ID")
    pg = _raw(season, "player_base_pergame").set_index("PLAYER_ID")
    adv = _raw(season, "player_advanced").set_index("PLAYER_ID")
    gl_by_player = {pid: g.sort_values("GAME_DATE") for pid, g in pgl.groupby("PLAYER_ID")}
    report.check(p + "dash_players == gamelog_players", set(tot.index) == set(gl_by_player),
                 {"dash_only": len(set(tot.index) - set(gl_by_player)),
                  "gamelog_only": len(set(gl_by_player) - set(tot.index))})

    pts_diff = []
    for pid, t in tot.iterrows():
        gl = gl_by_player.get(pid)
        totals = pick(t, BOX | {"dd2": "DD2", "td3": "TD3"}, missing)
        per_game = pick(pg.loc[pid], BOX | PCTS, missing) if pid in pg.index else None
        if per_game:
            _fix_pcts(per_game, {"fg_pct": ("fgm", "fga"), "fg3_pct": ("fg3m", "fg3a"), "ft_pct": ("ftm", "fta")}, totals)
        advanced = pick(adv.loc[pid], PLAYER_ADV, missing) if pid in adv.index else None
        if gl is not None and int(gl.PTS.sum()) != int(t.PTS):
            pts_diff.append((int(pid), int(gl.PTS.sum()), int(t.PTS)))
        teams_played = list(dict.fromkeys(gl.TEAM_ABBREVIATION)) if gl is not None else []
        out["player_seasons"][f"{pid}_{season}"] = {
            "player_id": int(pid), "season": season, "player_name": t.PLAYER_NAME,
            "team_id": int(t.TEAM_ID), "team_abbreviation": t.TEAM_ABBREVIATION, "teams": teams_played,
            "age": t.get("AGE"), "gp": int(t.GP), "w": int(t.W), "l": int(t.L),
            "totals": totals, "per_game": per_game, "advanced": advanced,
            "totals_fg_pct": ratio(t.FGM, t.FGA), "totals_fg3_pct": ratio(t.FG3M, t.FG3A),
            "totals_ft_pct": ratio(t.FTM, t.FTA),
        }
    # NBA stat corrections are not always propagated to both endpoints. Values are kept exactly as
    # published; small differences are reported as warnings, larger or widespread ones fail the run.
    big = [d for d in pts_diff if abs(d[1] - d[2]) > 2]
    report.check(p + "player_totals.pts ~= sum(gamelog.pts) (<=2)", not big and len(pts_diff) <= 10,
                 {"over_tolerance": big[:10], "count": len(pts_diff)})
    report.check(p + "player_totals.pts == sum(gamelog.pts) exact", not pts_diff,
                 [{"player_id": a, "gamelog_pts": b, "dashboard_pts": c} for a, b, c in pts_diff[:10]], hard=False)

    # ---- player game logs (one doc per player-season) ----
    for pid, g in gl_by_player.items():
        games = [
            {"game_id": str(r.GAME_ID), "date": str(r.GAME_DATE)[:10], "team_id": int(r.TEAM_ID),
             "team": r.TEAM_ABBREVIATION, "opp": r.OPP, "home": None if r.NEUTRAL else bool(r.HOME), "wl": r.WL,
             **pick(pd.Series(r._asdict()), BOX, missing)}
            for r in g.itertuples(index=False)
        ]
        out["player_gamelogs"][f"{pid}_{season}"] = {
            "player_id": int(pid), "season": season, "player_name": g.PLAYER_NAME.iloc[-1],
            "gp": len(games), "games": games,
        }

    # ---- team season stats ----
    st = _raw(season, "standings").set_index("TeamID")
    tb = _raw(season, "team_base_pergame").set_index("TEAM_ID")
    ta = _raw(season, "team_advanced").set_index("TEAM_ID")
    tf = _raw(season, "team_four_factors").set_index("TEAM_ID")
    for tid in st.index:
        s = st.loc[tid]
        per_game = pick(tb.loc[tid], BOX | PCTS, missing) if tid in tb.index else None
        out["team_seasons"][f"{tid}_{season}"] = {
            "team_id": int(tid), "season": season, "abbreviation": team_abbr.get(int(tid)),
            "name": f"{s.TeamCity} {s.TeamName}", "conference": s.Conference, "division": s.Division,
            "record": {
                "wins": int(s.WINS), "losses": int(s.LOSSES), "win_pct": float(s.WinPCT),
                "home": s.HOME, "road": s.ROAD, "last10": s.L10, "streak": s.get("strCurrentStreak"),
                "conference_rank": _int_or_none(s.PlayoffRank), "division_rank": _int_or_none(s.DivisionRank),
                "league_rank": _int_or_none(s.get("LeagueRank")),
                "conference_games_back": s.get("ConferenceGamesBack"),
            },
            "per_game": per_game,
            "opp_pts_per_game": round(sum(opp_pts[int(tid)]) / len(opp_pts[int(tid)]), 1) if opp_pts[int(tid)] else None,
            "advanced": pick(ta.loc[tid], TEAM_ADV, missing) if tid in ta.index else None,
            "four_factors": pick(tf.loc[tid], FOUR_FACTORS, missing) if tid in tf.index else None,
        }
    report.check(p + "team_seasons.count == 30", len(st) == 30, len(st))
    wins = sum(d["record"]["wins"] for k, d in out["team_seasons"].items())
    report.check(p + "standings.total_wins == 1230", wins == 1230, wins)

    # ---- shots ----
    shot_files = sorted((RAW_DIR / season / "shots").glob("*.parquet"))
    shots = pd.concat([pd.read_parquet(f) for f in shot_files], ignore_index=True)
    dup = int(shots.duplicated(["GAME_ID", "GAME_EVENT_ID", "PLAYER_ID"]).sum())
    report.check(p + "shots.no_duplicates", dup == 0, dup)
    shots = shots.drop_duplicates(["GAME_ID", "GAME_EVENT_ID", "PLAYER_ID"])
    report.check(p + "shots.team_files == 30", len(shot_files) == 30, len(shot_files))

    out["indexes"][f"periods_{season}"] = index_doc(
        "periods", season, period_shooting(shots, out["games"], season, report))

    lg_detail, lg_basic = shot_agg.league_zone_table(shots)
    official = _raw(season, "shots_league_averages")
    off_fga = int(official.FGA.sum())
    report.check(p + "shots.total == official_league_FGA", len(shots) == off_fga,
                 {"ours": len(shots), "official": off_fga})
    dash_fga = int(tot.FGA.sum())
    report.check(p + "shots.total == player_dash_FGA", abs(len(shots) - dash_fga) <= dash_fga * 0.001,
                 {"shots": len(shots), "dash": dash_fga}, hard=False)

    names = shots.groupby("PLAYER_ID").PLAYER_NAME.last()
    fga_mismatch = 0
    for pid, g in shots.groupby("PLAYER_ID"):
        agg = shot_agg.aggregate(g, lg_detail, lg_basic)
        if pid in tot.index and agg["totals"]["fga"] != int(tot.loc[pid].FGA):
            fga_mismatch += 1
        out["shot_zones"][f"player_{pid}_{season}"] = {
            "entity_type": "player", "entity_id": int(pid), "name": names[pid], "season": season,
            "teams": list(dict.fromkeys(g.TEAM_NAME)), **agg,
        }
    report.check(p + "shots.player_fga == dash_fga", fga_mismatch == 0,
                 f"{fga_mismatch} players differ", hard=False)
    for tid, g in shots.groupby("TEAM_ID"):
        out["shot_zones"][f"team_{tid}_{season}"] = {
            "entity_type": "team", "entity_id": int(tid), "name": g.TEAM_NAME.iloc[0], "season": season,
            **shot_agg.aggregate(g, lg_detail, lg_basic),
        }
    out["shot_zones"][f"league_{season}"] = {
        "entity_type": "league", "entity_id": None, "name": "NBA", "season": season,
        **shot_agg.aggregate(shots, lg_detail, lg_basic),
    }

    if missing:
        report.error(f"{season}: expected source columns missing: {sorted(missing)}")
    return out


def build_players(report: Report, seasons: list[str], gamelogs: dict[str, dict]) -> dict[str, dict]:
    idx = pd.read_parquet(RAW_DIR / "player_index.parquet").drop_duplicates("PERSON_ID").set_index("PERSON_ID")
    seen: dict[int, dict] = {}
    for doc in sorted(gamelogs.values(), key=lambda d: d["season"]):
        info = seen.setdefault(doc["player_id"], {"seasons": [], "name": doc["player_name"]})
        info["seasons"].append(doc["season"])
        info["name"] = doc["player_name"]
        info["last_team_id"] = doc["games"][-1]["team_id"]
        info["last_team"] = doc["games"][-1]["team"]

    docs, no_profile = {}, []
    for pid, info in seen.items():
        r = idx.loc[pid] if pid in idx.index else None
        if r is None:
            no_profile.append(pid)
        docs[str(pid)] = {
            "player_id": pid, "name": info["name"], "search_name": info["name"].lower(),
            "first_name": r.PLAYER_FIRST_NAME if r is not None else None,
            "last_name": r.PLAYER_LAST_NAME if r is not None else None,
            "slug": r.PLAYER_SLUG if r is not None else None,
            "position": (r.POSITION or None) if r is not None else None,
            "height": (r.HEIGHT or None) if r is not None else None,
            "height_in": _height_in(r.HEIGHT) if r is not None else None,
            "weight_lb": _int_or_none(r.WEIGHT) if r is not None else None,
            "jersey": (r.JERSEY_NUMBER or None) if r is not None else None,
            "college": (r.COLLEGE or None) if r is not None else None,
            "country": (r.COUNTRY or None) if r is not None else None,
            "draft_year": _int_or_none(r.DRAFT_YEAR) if r is not None else None,
            "draft_round": _int_or_none(r.DRAFT_ROUND) if r is not None else None,
            "draft_number": _int_or_none(r.DRAFT_NUMBER) if r is not None else None,
            "from_year": _int_or_none(r.FROM_YEAR) if r is not None else None,
            "to_year": _int_or_none(r.TO_YEAR) if r is not None else None,
            "profile_team_id": _int_or_none(r.TEAM_ID) if r is not None else None,
            "last_team_id": info["last_team_id"], "last_team": info["last_team"],
            "seasons": info["seasons"], "profile_complete": r is not None,
        }
    report.check("players.profile_found", not no_profile, f"{len(no_profile)} without PlayerIndex row: {no_profile[:10]}",
                 hard=False)
    return docs


def build_meta(counts: dict, report: Report, seasons: list[str]) -> dict:
    pulls = json.loads(PULL_LOG.read_text())
    by_endpoint: dict[str, dict] = {}
    for e in pulls:
        b = by_endpoint.setdefault(e["endpoint"], {"endpoint": e["endpoint"], "requests": 0, "rows": 0,
                                                    "first_pulled_at": e["pulled_at"], "last_pulled_at": e["pulled_at"]})
        b["requests"] += 1
        b["rows"] += e["rows"]
        b["first_pulled_at"] = min(b["first_pulled_at"], e["pulled_at"])
        b["last_pulled_at"] = max(b["last_pulled_at"], e["pulled_at"])
    return {
        "name": "SportSense CAP NBA dataset",
        "pipeline_version": PIPELINE_VERSION,
        "generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "seasons": seasons, "season_type": SEASON_TYPE, "league": "NBA",
        "sources": [{
            "name": "NBA Stats (stats.nba.com) via nba_api",
            "url": "https://github.com/swar/nba_api",
            "owner": "NBA.com / NBA Media Ventures",
            "terms": "Publicly accessible statistics; used for non-commercial educational analytics.",
            "endpoints": sorted(by_endpoint.values(), key=lambda b: b["endpoint"]),
        }],
        "collection_counts": counts,
        "validation": {"ok": not report.errors, "errors": len(report.errors), "warnings": report.warnings[:20]},
        "limitations": [
            "Regular season only; playoffs and play-in games are excluded.",
            "Player biographical fields (position, height, weight, team) reflect the PlayerIndex snapshot "
            f"for {PROFILE_SEASON}, not each historical season.",
            "Game logs list only games a player appeared in; DNP/inactive games are absent, not zero-filled.",
            "Neutral-site games (international games, NBA Cup knockout rounds) have no home team in the "
            "source: they carry neutral_site=true, teams fill the home/away slots alphabetically, and "
            "player game-log entries have home=null. The NBA Cup final is not a regular-season game and is excluded.",
            "NBA stat corrections are not always reflected in every endpoint: a few player-season point "
            "totals differ by 1 point between season dashboards and game logs; both are stored as published.",
            "Quarter-level data is field-goal shooting only (FGA/FGM/3PA/3PM per period from shot events); the "
            "source has no per-quarter free throws, rebounds or points. In 3 of 7,380 team-games the shot feed "
            "differs from the box score by one attempt; those games carry matches_box_score=false.",
            "Raw shot events are not stored; shots are aggregated into zones, 2-ft distance bins and a "
            "2x2 ft location grid. Heaves beyond ~42 ft are excluded from the grid but kept in totals/zones.",
            "Advanced metrics (ratings, USG%, PIE, pace, four factors) are NBA Stats' published values.",
            "stats.nba.com is an undocumented public API; values may be revised by the NBA after collection.",
        ],
    }


# --------------------------------------------------------------------------- orchestration

def _write_collection(name: str, docs: dict[str, dict], report: Report) -> None:
    rows, oversized = [], []
    for doc_id, data in docs.items():
        data = clean(data)
        size = len(json.dumps(data, allow_nan=False))
        if size > DOC_MAX_BYTES * 0.9:
            oversized.append((doc_id, size))
        rows.append({"id": doc_id, "data": data})
    report.check(f"{name}.doc_size_under_limit", not oversized, oversized[:5])
    DOCS_DIR.mkdir(parents=True, exist_ok=True)
    (DOCS_DIR / f"{name}.json").write_text(json.dumps(rows, allow_nan=False), encoding="utf-8")


def run_transform(seasons: list[str]) -> bool:
    report = Report()
    teams = build_teams(report)
    team_abbr = {d["team_id"]: d["abbreviation"] for d in teams.values()}

    collections: dict[str, dict[str, dict]] = {"teams": teams}
    for season in seasons:
        log.info("building %s", season)
        for name, docs in build_season(season, report, team_abbr).items():
            collections.setdefault(name, {}).update(docs)
    collections["players"] = build_players(report, seasons, collections["player_gamelogs"])
    collections.setdefault("indexes", {}).update(build_indexes(collections, seasons))

    counts = {name: len(docs) for name, docs in collections.items()}
    collections["meta"] = {"dataset": build_meta(counts, report, seasons)}
    for name, docs in collections.items():
        _write_collection(name, docs, report)

    VALIDATION_REPORT.write_text(json.dumps(report.as_dict(), indent=2, default=str), encoding="utf-8")
    log.info("document counts: %s", counts)
    for w in report.warnings:
        log.warning("validation warning: %s", w)
    for e in report.errors:
        log.error("validation ERROR: %s", e)
    log.info("validation %s (%d checks, %d errors, %d warnings) -> %s",
             "PASSED" if not report.errors else "FAILED", len(report.checks), len(report.errors),
             len(report.warnings), VALIDATION_REPORT)
    return not report.errors
