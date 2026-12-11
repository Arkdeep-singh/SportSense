"""Pre-aggregated read indexes (collection `indexes`).

Each document is a compact projection of already-validated documents, stored as a single JSON string
field (`rows_json`). This lets the API load a whole season's player/team/game listing with ONE
Firestore read instead of hundreds, and avoids per-field index entries (strings >1500 bytes are not
indexed). No new statistics are introduced here.

Documents:
  players_{season}   full player_seasons rows + position
  teams_{season}     full team_seasons rows
  games_{season}     game summaries (no player lines)
  periods_{season}   field-goal shooting by game/team/period, derived from shot events
  players_directory  every player across all seasons (search/autocomplete)
"""

import json

import pandas as pd

from ..config import PIPELINE_VERSION
from .common import Report, clean


def index_doc(kind: str, season: str | None, rows) -> dict:
    rows = clean(rows)
    return {
        "kind": kind,
        "season": season,
        "row_count": len(rows),
        "pipeline_version": PIPELINE_VERSION,
        "rows_json": json.dumps(rows, separators=(",", ":"), allow_nan=False),
    }


def period_shooting(shots: pd.DataFrame, games: dict[str, dict], season: str, report: Report) -> dict:
    """FGA/FGM/3PA/3PM per game, team and period. Validated against each game's box score."""
    s = shots.assign(
        IS3=shots["SHOT_TYPE"].str.startswith("3"),
    )
    s["MADE3"] = s["IS3"] & (s["SHOT_MADE_FLAG"] == 1)
    agg = (
        s.groupby(["GAME_ID", "TEAM_ID", "PERIOD"])
        .agg(fga=("SHOT_MADE_FLAG", "size"), fgm=("SHOT_MADE_FLAG", "sum"),
             fg3a=("IS3", "sum"), fg3m=("MADE3", "sum"))
        .reset_index()
    )
    teams: dict[str, dict[str, list[dict]]] = {}
    for r in agg.itertuples(index=False):
        teams.setdefault(str(r.GAME_ID), {}).setdefault(str(r.TEAM_ID), []).append(
            {"period": int(r.PERIOD), "fga": int(r.fga), "fgm": int(r.fgm),
             "fg3a": int(r.fg3a), "fg3m": int(r.fg3m)})

    # The shot-event feed and the box score are separate NBA feeds; in rare games they disagree by a
    # shot. Values are kept as published and each game records whether they reconcile.
    rows: dict[str, dict] = {}
    mismatched, worst = [], 0
    for gid, g in games.items():
        ok = True
        for side in ("home", "away"):
            tid, box = str(g[side]["team_id"]), g[side]["box"]
            periods = teams.get(gid, {}).get(tid, [])
            sums = {k: sum(p[k] for p in periods) for k in ("fga", "fgm", "fg3a", "fg3m")}
            diff = max(abs(sums[k] - int(box[k])) for k in sums)
            if diff:
                ok = False
                worst = max(worst, diff)
                mismatched.append({"game_id": gid, "team_id": tid, "shots": sums,
                                   "box": {k: int(box[k]) for k in sums}})
        rows[gid] = {"matches_box_score": ok, "teams": teams.get(gid, {})}
    within = len(mismatched) <= 0.001 * 2 * len(games) and worst <= 2
    report.check(f"{season}.periods.sum ~= game box (<=0.1% team-games, diff<=2)", within,
                 {"mismatched": len(mismatched), "worst_diff": worst})
    report.check(f"{season}.periods.sum == game box exact", not mismatched, mismatched[:5], hard=False)
    return rows


def build_indexes(collections: dict[str, dict[str, dict]], seasons: list[str]) -> dict[str, dict]:
    players = collections["players"]
    docs: dict[str, dict] = {}
    for season in seasons:
        prow = [
            {**ps, "position": players.get(str(ps["player_id"]), {}).get("position")}
            for ps in collections["player_seasons"].values() if ps["season"] == season
        ]
        docs[f"players_{season}"] = index_doc("players", season, sorted(prow, key=lambda r: r["player_id"]))
        trow = [t for t in collections["team_seasons"].values() if t["season"] == season]
        docs[f"teams_{season}"] = index_doc("teams", season, sorted(trow, key=lambda r: r["team_id"]))
        grow = [
            {k: g[k] for k in ("game_id", "date", "neutral_site", "winner_team_id", "margin")}
            | {side: {k: g[side][k] for k in ("team_id", "abbreviation", "pts", "wl")} for side in ("home", "away")}
            for g in collections["games"].values() if g["season"] == season
        ]
        docs[f"games_{season}"] = index_doc("games", season, sorted(grow, key=lambda r: (r["date"], r["game_id"])))

    directory = [
        {k: p[k] for k in ("player_id", "name", "position", "last_team_id", "last_team", "seasons")}
        for p in players.values()
    ]
    docs["players_directory"] = index_doc("players_directory", None, sorted(directory, key=lambda r: r["name"]))
    return docs
