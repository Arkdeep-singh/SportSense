"""Leakage-safe feature engineering for next-game prediction (feature version in config.FEATURE_VERSION).

Rules (enforced by construction and covered by ml/tests):
  * A row's player features use only that player's EARLIER games in the SAME season
    (cumulative sums shifted by one game; the current game's box score is never read).
  * Opponent features use only the opponent's games played BEFORE this game.
  * Season-level advanced stats (usage, TS%) come only from the PREVIOUS season.
  * Context known before tip-off is allowed: home/away and days of rest.

Inference for an upcoming game appends an empty "next game" row and runs the SAME functions, so
training and serving features are computed identically.
"""

import numpy as np
import pandas as pd

from .config import MIN_PRIOR_GAMES, REST_DAYS_CAP

TARGETS = ["pts", "reb", "ast"]
ROLL_STATS = ["pts", "reb", "ast", "min", "fga", "fg3a", "fta", "tov", "oreb", "dreb", "stl", "blk"]
WINDOWS = (3, 5, 10)
STD_STATS = ["pts", "reb", "ast", "min"]
LAST_GAME_STATS = ["pts", "reb", "ast", "min"]
PREV_SEASON_STATS = ["pts", "reb", "ast", "min", "gp", "usg_pct", "ts_pct", "ast_pct", "reb_pct"]
OPP_STATE = ["opp_pts_allowed", "opp_reb_allowed", "opp_ast_allowed", "opp_fg3a_allowed", "opp_pace",
             "opp_pts_allowed_l10", "opp_games_before"]
SUM_STATS = sorted(set(ROLL_STATS) | {"fgm", "fg3m", "ftm"})


def feature_columns() -> list[str]:
    cols = ["games_before"]
    for s in ROLL_STATS:
        cols += [f"{s}_l{w}" for w in WINDOWS] + [f"{s}_season"]
    cols += [f"{s}_std_l10" for s in STD_STATS]
    cols += [f"{s}_last" for s in LAST_GAME_STATS]
    cols += ["fg_pct_season", "fg3_pct_season", "ft_pct_season", "ts_pct_l10", "usage_per_min_l10",
             "pts_per_min_l10", "reb_per_min_l10", "ast_per_min_l10", "min_trend", "pts_trend",
             "rest_days", "back_to_back", "home"]
    cols += [f"prev_{s}" for s in PREV_SEASON_STATS]
    cols += OPP_STATE
    return cols


def previous_season(season: str) -> str:
    y = int(season[:4])
    return f"{y - 1}-{str(y)[2:]}"


def _prior_window(cum: pd.Series, keys: list[pd.Series], n_before: pd.Series, w: int | None) -> pd.Series:
    """Mean over the previous w rows (all previous rows when w is None) of the series whose inclusive
    cumulative sum is `cum`, within groups. The current row is excluded."""
    grp = cum.groupby(keys, sort=False)
    prev = grp.shift(1).fillna(0.0)
    if w is None:
        count = n_before
        prior_sum = prev
    else:
        prior_sum = prev - grp.shift(w + 1).fillna(0.0)
        count = n_before.clip(upper=w)
    return prior_sum.where(count > 0) / count.where(count > 0)


def _prior_sum(cum: pd.Series, keys: list[pd.Series], w: int | None) -> pd.Series:
    grp = cum.groupby(keys, sort=False)
    prev = grp.shift(1).fillna(0.0)
    return prev if w is None else prev - grp.shift(w + 1).fillna(0.0)


def player_features(pg: pd.DataFrame) -> pd.DataFrame:
    """Features for each row of `pg` (one player-game per row, any order). Returns rows aligned to the
    input index. Only earlier games of the same player and season are used."""
    df = pg.copy()
    df["_d"] = pd.to_datetime(df["date"])
    df = df.sort_values(["player_id", "season", "_d", "game_id"])
    keys = [df["player_id"], df["season"]]
    g = df.groupby(["player_id", "season"], sort=False)
    n = g.cumcount().astype(float)
    out = pd.DataFrame(index=df.index)
    out["games_before"] = n

    cums = {s: df[s].astype(float).groupby(keys, sort=False).cumsum() for s in SUM_STATS}
    for s in ROLL_STATS:
        for w in WINDOWS:
            out[f"{s}_l{w}"] = _prior_window(cums[s], keys, n, w)
        out[f"{s}_season"] = _prior_window(cums[s], keys, n, None)

    for s in STD_STATS:
        out[f"{s}_std_l10"] = g[s].transform(lambda x: x.astype(float).shift(1).rolling(10, min_periods=2).std())
    for s in LAST_GAME_STATS:
        out[f"{s}_last"] = g[s].shift(1).astype(float)

    def ratio(num: pd.Series, den: pd.Series) -> pd.Series:
        return num.where(den > 0) / den.where(den > 0)

    sp = {s: _prior_sum(cums[s], keys, None) for s in ("fgm", "fga", "fg3m", "fg3a", "ftm", "fta")}
    out["fg_pct_season"] = ratio(sp["fgm"], sp["fga"])
    out["fg3_pct_season"] = ratio(sp["fg3m"], sp["fg3a"])
    out["ft_pct_season"] = ratio(sp["ftm"], sp["fta"])
    s10 = {s: _prior_sum(cums[s], keys, 10) for s in ("pts", "fga", "fta", "tov", "min", "reb", "ast")}
    out["ts_pct_l10"] = ratio(s10["pts"], 2 * (s10["fga"] + 0.44 * s10["fta"]))
    out["usage_per_min_l10"] = ratio(s10["fga"] + 0.44 * s10["fta"] + s10["tov"], s10["min"])
    out["pts_per_min_l10"] = ratio(s10["pts"], s10["min"])
    out["reb_per_min_l10"] = ratio(s10["reb"], s10["min"])
    out["ast_per_min_l10"] = ratio(s10["ast"], s10["min"])
    out["min_trend"] = out["min_l3"] - out["min_l10"]
    out["pts_trend"] = out["pts_l5"] - out["pts_season"]

    rest = (df["_d"] - g["_d"].shift(1)).dt.days.astype(float)
    out["rest_days"] = rest.clip(upper=REST_DAYS_CAP)
    out["back_to_back"] = (rest == 1).astype(float).where(rest.notna())
    # True -> 1 (home), False -> 0 (away), None -> 0.5 (neutral site: no home team in the source)
    out["home"] = df["home"].map(lambda h: 0.5 if h is None or (isinstance(h, float) and np.isnan(h)) else float(bool(h)))
    return out.reindex(pg.index)


def team_state(tg: pd.DataFrame) -> pd.DataFrame:
    """Defensive/pace state of each team BEFORE each of its games (columns OPP_STATE, keyed by
    team_id, season, game_id). The state of the current game is excluded."""
    df = tg.copy()
    df["_d"] = pd.to_datetime(df["date"])
    df = df.sort_values(["team_id", "season", "_d", "game_id"])
    keys = [df["team_id"], df["season"]]
    n = df.groupby(["team_id", "season"], sort=False).cumcount().astype(float)
    poss = 0.5 * ((df["own_fga"] + 0.44 * df["own_fta"] - df["own_oreb"] + df["own_tov"])
                  + (df["opp_fga"] + 0.44 * df["opp_fta"] - df["opp_oreb"] + df["opp_tov"]))
    series = {"opp_pts_allowed": df["opp_pts"], "opp_reb_allowed": df["opp_reb"], "opp_ast_allowed": df["opp_ast"],
              "opp_fg3a_allowed": df["opp_fg3a"], "opp_pace": poss}
    out = df[["team_id", "season", "game_id"]].copy()
    for name, s in series.items():
        cum = s.astype(float).groupby(keys, sort=False).cumsum()
        out[name] = _prior_window(cum, keys, n, None)
    cum_pts = df["opp_pts"].astype(float).groupby(keys, sort=False).cumsum()
    out["opp_pts_allowed_l10"] = _prior_window(cum_pts, keys, n, 10)
    out["opp_games_before"] = n
    return out


def team_state_latest(tg: pd.DataFrame, season: str) -> pd.DataFrame:
    """State of every team after all its games in `season`, i.e. the state before its NEXT game.
    Computed with team_state() on a sentinel row, so the definition is identical to training."""
    df = tg[tg["season"] == season]
    last = df.groupby("team_id")["date"].max()
    sentinel = pd.DataFrame({
        "game_id": [f"NEXT-{t}" for t in last.index], "season": season,
        "date": [(pd.Timestamp(d) + pd.Timedelta(days=1)).strftime("%Y-%m-%d") for d in last.values],
        "team_id": last.index, **{c: np.nan for c in df.columns if c.startswith(("own_", "opp_")) and c != "opp_team_id"},
    })
    st = team_state(pd.concat([df, sentinel], ignore_index=True))
    return st[st["game_id"].str.startswith("NEXT-")].drop(columns=["game_id"]).set_index("team_id")


def _prev_season_frame(player_seasons: pd.DataFrame) -> pd.DataFrame:
    ps = player_seasons[["player_id", "season", *PREV_SEASON_STATS]].copy()
    ps = ps.rename(columns={s: f"prev_{s}" for s in PREV_SEASON_STATS}).rename(columns={"season": "prev_season"})
    return ps


def build_feature_table(player_games: pd.DataFrame, team_games: pd.DataFrame, player_seasons: pd.DataFrame) -> pd.DataFrame:
    """Full modelling table: keys, features, targets and an `eligible` flag (>= MIN_PRIOR_GAMES earlier games)."""
    pg = player_games.reset_index(drop=True)
    feats = player_features(pg)
    keys = pg[["player_id", "player_name", "season", "game_id", "date", "team_id", "opp", *TARGETS]]
    table = pd.concat([keys, pg["home"].rename("home_raw"), feats], axis=1)

    opp_map = team_games[["game_id", "team_id", "opp_team_id"]]
    table = table.merge(opp_map, on=["game_id", "team_id"], how="left", validate="many_to_one")
    state = team_state(team_games).rename(columns={"team_id": "opp_team_id"})
    table = table.merge(state, on=["opp_team_id", "season", "game_id"], how="left", validate="many_to_one")

    table["prev_season"] = table["season"].map(previous_season)
    table = table.merge(_prev_season_frame(player_seasons), on=["player_id", "prev_season"], how="left", validate="many_to_one")
    table["eligible"] = table["games_before"] >= MIN_PRIOR_GAMES
    table = table.rename(columns={t: f"y_{t}" for t in TARGETS})
    return table.sort_values(["date", "game_id", "player_id"]).reset_index(drop=True)


def next_game_features(player_log: pd.DataFrame, season: str, opp_team_id: int, home: bool | None, rest_days: int,
                       opp_state: dict, prev_season_row: dict | None) -> pd.DataFrame:
    """One feature row for the player's next (unplayed) game after the last game in `player_log`
    (that player's games in `season`). Uses the same functions as training."""
    log = player_log.copy()
    last_date = pd.to_datetime(log["date"]).max()
    nxt = {c: np.nan for c in log.columns}
    nxt.update({"player_id": log["player_id"].iloc[0], "season": season, "game_id": "NEXT",
                "date": (last_date + pd.Timedelta(days=int(rest_days))).strftime("%Y-%m-%d"), "home": home})
    full = pd.concat([log, pd.DataFrame([nxt])], ignore_index=True)
    row = player_features(full).iloc[[-1]].reset_index(drop=True)
    for c in OPP_STATE:
        row[c] = opp_state.get(c, np.nan)
    for s in PREV_SEASON_STATS:
        row[f"prev_{s}"] = (prev_season_row or {}).get(s, np.nan)
    row["opp_team_id"] = opp_team_id
    return row
