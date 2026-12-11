"""Shot-chart aggregation: zones, distance profile, 2x2 ft location grid, shot types.

Raw shots (~200k/season) are not stored in Firestore; these aggregates are.
"""

import numpy as np
import pandas as pd

from ..config import GRID_CELL, GRID_Y_MAX
from .common import ratio

ZONE_KEYS = ["SHOT_ZONE_BASIC", "SHOT_ZONE_AREA", "SHOT_ZONE_RANGE"]


def _counts(g: pd.DataFrame) -> tuple[int, int]:
    return int(len(g)), int(g["SHOT_MADE_FLAG"].sum())


def league_zone_table(shots: pd.DataFrame) -> tuple[dict, dict]:
    """League FG% (and attempt share) by detailed zone and by basic zone."""
    total = len(shots)
    detailed = {
        k: {"fga": int(len(g)), "fgm": int(g.SHOT_MADE_FLAG.sum())}
        for k, g in shots.groupby(ZONE_KEYS, sort=False)
    }
    basic = {
        k: {"fga": int(len(g)), "fgm": int(g.SHOT_MADE_FLAG.sum()), "freq": round(len(g) / total, 4)}
        for k, g in shots.groupby("SHOT_ZONE_BASIC", sort=False)
    }
    return detailed, basic


def aggregate(shots: pd.DataFrame, league_detailed: dict, league_basic: dict) -> dict:
    fga, fgm = _counts(shots)
    is3 = shots["SHOT_TYPE"].str.startswith("3")
    fg3a, fg3m = _counts(shots[is3])
    fg2a, fg2m = fga - fg3a, fgm - fg3m

    zones = []
    for key, g in shots.groupby(ZONE_KEYS, sort=True):
        a, m = _counts(g)
        lg = league_detailed.get(key)
        zones.append({
            "basic": key[0], "area": key[1], "range": key[2], "fga": a, "fgm": m,
            "fg_pct": ratio(m, a), "freq": round(a / fga, 4),
            "league_fg_pct": ratio(lg["fgm"], lg["fga"]) if lg else None,
        })

    zones_basic = []
    for key, g in shots.groupby("SHOT_ZONE_BASIC", sort=True):
        a, m = _counts(g)
        lg = league_basic.get(key)
        zones_basic.append({
            "zone": key, "fga": a, "fgm": m, "fg_pct": ratio(m, a), "freq": round(a / fga, 4),
            "league_fg_pct": ratio(lg["fgm"], lg["fga"]) if lg else None,
            "league_freq": lg["freq"] if lg else None,
        })

    dist_bin = (shots["SHOT_DISTANCE"].clip(upper=40) // 2 * 2).astype(int)
    distance = [
        {"ft": int(ft), "fga": int(len(g)), "fgm": int(g.SHOT_MADE_FLAG.sum())}
        for ft, g in shots.groupby(dist_bin, sort=True)
    ]

    in_grid = shots[(shots.LOC_Y <= GRID_Y_MAX) & (shots.LOC_X.abs() <= 250)]
    gx = (np.floor((in_grid.LOC_X + 250) / GRID_CELL) * GRID_CELL - 250 + GRID_CELL / 2).astype(int)
    gy = (np.floor((in_grid.LOC_Y + 50) / GRID_CELL) * GRID_CELL - 50 + GRID_CELL / 2).astype(int)
    grid = [
        {"x": int(x), "y": int(y), "a": int(len(g)), "m": int(g.SHOT_MADE_FLAG.sum())}
        for (x, y), g in in_grid.groupby([gx, gy], sort=True)
    ]

    actions = (
        shots.groupby("ACTION_TYPE")["SHOT_MADE_FLAG"].agg(["count", "sum"])
        .sort_values("count", ascending=False).head(10)
    )
    action_types = [
        {"action": a, "fga": int(r["count"]), "fgm": int(r["sum"]), "fg_pct": ratio(r["sum"], r["count"])}
        for a, r in actions.iterrows()
    ]

    return {
        "totals": {
            "fga": fga, "fgm": fgm, "fg_pct": ratio(fgm, fga),
            "fg2a": fg2a, "fg2m": fg2m, "fg2_pct": ratio(fg2m, fg2a),
            "fg3a": fg3a, "fg3m": fg3m, "fg3_pct": ratio(fg3m, fg3a),
            "efg_pct": ratio(fgm + 0.5 * fg3m, fga),
            "avg_distance_ft": round(float(shots["SHOT_DISTANCE"].mean()), 2) if fga else None,
            "grid_excluded_fga": int(fga - len(in_grid)),
        },
        "zones_basic": zones_basic,
        "zones": zones,
        "distance": distance,
        "grid": grid,
        "action_types": action_types,
        "grid_cell_ft": GRID_CELL / 10,
    }
