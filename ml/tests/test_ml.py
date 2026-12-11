"""ML pipeline tests: feature correctness, leakage prevention, temporal split, metrics, training and
persistence. Uses the local Firestore snapshot (ml/data) where real data is needed."""

import hashlib
import json

import joblib
import numpy as np
import pandas as pd
import pytest

from ml.config import MIN_PRIOR_GAMES, MODELS_DIR, REPORTS_DIR, TEST_SEASON, TRAIN_SEASONS, VALIDATION_SEASON
from ml.data import load_dataset
from ml.features import (
    OPP_STATE, PREV_SEASON_STATS, build_feature_table, feature_columns, next_game_features, player_features,
    previous_season, team_state, team_state_latest,
)
from ml.models import BaselinePredictor, candidates, metrics
from ml.train import temporal_split

PLAYER_COLS = [c for c in feature_columns() if c not in OPP_STATE and not c.startswith("prev_")]


def toy_log(pts, dates=None, home=None):
    n = len(pts)
    dates = dates or [f"2024-11-{d:02d}" for d in range(1, n + 1)]
    base = {s: [1.0] * n for s in ("reb", "ast", "min", "fga", "fg3a", "fta", "tov", "oreb", "dreb", "stl", "blk",
                                    "fgm", "fg3m", "ftm")}
    return pd.DataFrame({"player_id": 1, "season": "2024-25", "game_id": [f"g{i}" for i in range(n)],
                         "date": dates, "home": home or [True] * n, "pts": [float(p) for p in pts], **base})


@pytest.fixture(scope="module")
def ds():
    return load_dataset()


@pytest.fixture(scope="module")
def table(ds):
    return build_feature_table(ds.player_games, ds.team_games, ds.player_seasons)


# ---------------------------------------------------------------- feature correctness
def test_rolling_and_season_means_are_exact():
    f = player_features(toy_log([10, 20, 30, 40, 50, 60]))
    assert np.isnan(f.loc[0, "pts_l3"]) and f.loc[0, "games_before"] == 0
    assert f.loc[5, "pts_l3"] == pytest.approx(40.0)          # 30, 40, 50
    assert f.loc[5, "pts_l5"] == pytest.approx(30.0)          # 10..50
    assert f.loc[5, "pts_l10"] == pytest.approx(30.0)         # only 5 earlier games exist
    assert f.loc[5, "pts_season"] == pytest.approx(30.0)
    assert f.loc[5, "pts_last"] == 50.0
    assert f.loc[5, "pts_std_l10"] == pytest.approx(np.std([10, 20, 30, 40, 50], ddof=1))


def test_rest_days_back_to_back_and_home_encoding():
    log = toy_log([1, 2, 3, 4], dates=["2024-11-01", "2024-11-02", "2024-11-05", "2024-11-30"], home=[True, False, None, True])
    f = player_features(log)
    assert np.isnan(f.loc[0, "rest_days"])
    assert f.loc[1, "rest_days"] == 1 and f.loc[1, "back_to_back"] == 1
    assert f.loc[2, "rest_days"] == 3 and f.loc[2, "back_to_back"] == 0
    assert f.loc[3, "rest_days"] == 10                          # capped
    assert list(f["home"]) == [1.0, 0.0, 0.5, 1.0]              # neutral site -> 0.5


def test_features_are_order_independent():
    log = toy_log([10, 20, 30, 40, 50, 60])
    shuffled = log.sample(frac=1, random_state=1)
    pd.testing.assert_frame_equal(player_features(log).sort_index(), player_features(shuffled).sort_index())


# ---------------------------------------------------------------- leakage prevention
def test_future_and_current_games_do_not_change_past_features(ds):
    pg = ds.player_games
    pid = pg[(pg.season == TEST_SEASON)].groupby("player_id").size().idxmax()
    log = pg[(pg.player_id == pid) & (pg.season == TEST_SEASON)].sort_values("date").reset_index(drop=True)
    k = 30
    base = player_features(log)
    tampered = log.copy()
    stat_cols = ["pts", "reb", "ast", "min", "fga", "fgm", "fg3a", "fg3m", "fta", "ftm", "tov", "oreb", "dreb", "stl", "blk"]
    tampered.loc[k:, stat_cols] = tampered.loc[k:, stat_cols] * 7 + 13   # change game k (current) and all later games
    after = player_features(tampered)
    # rows 0..k only use games before them, so they must be identical
    pd.testing.assert_frame_equal(base.loc[:k, PLAYER_COLS], after.loc[:k, PLAYER_COLS])
    assert not base.loc[k + 1, PLAYER_COLS].equals(after.loc[k + 1, PLAYER_COLS])  # sanity: later rows do change


def test_opponent_state_uses_only_earlier_games(ds):
    tg = ds.team_games[ds.team_games.season == TEST_SEASON]
    team = tg.team_id.iloc[0]
    games = tg[tg.team_id == team].sort_values("date").reset_index(drop=True)
    st = team_state(tg).set_index(["team_id", "game_id"])
    k = 20
    expected = games.loc[: k - 1, "opp_pts"].mean()
    assert st.loc[(team, games.game_id[k]), "opp_pts_allowed"] == pytest.approx(expected)
    assert np.isnan(st.loc[(team, games.game_id[0]), "opp_pts_allowed"])
    tampered = tg.copy()
    later = tampered.team_id.eq(team) & (tampered.date >= games.date[k])
    tampered.loc[later, ["opp_pts", "opp_reb", "opp_ast", "opp_fga"]] += 50
    st2 = team_state(tampered).set_index(["team_id", "game_id"])
    for i in range(k + 1):
        a, b = st.loc[(team, games.game_id[i]), OPP_STATE], st2.loc[(team, games.game_id[i]), OPP_STATE]
        pd.testing.assert_series_equal(a, b)


def test_previous_season_features_come_only_from_previous_season(table, ds):
    assert previous_season("2024-25") == "2023-24" and previous_season("2023-24") == "2022-23"
    first = table[table.season == "2022-23"]
    assert first[[f"prev_{s}" for s in PREV_SEASON_STATS]].isna().all().all()   # no 2021-22 data -> missing, not invented
    row = table[(table.season == "2024-25") & (table.player_id == 201939)].iloc[0]
    ps = ds.player_seasons.set_index(["player_id", "season"]).loc[(201939, "2023-24")]
    assert row["prev_pts"] == ps["pts"] and row["prev_usg_pct"] == ps["usg_pct"]


def test_no_target_or_same_game_columns_in_features():
    cols = feature_columns()
    assert not any(c in cols for c in ("pts", "reb", "ast", "y_pts", "y_reb", "y_ast", "plus_minus", "wl"))
    assert all(("_" in c) or c in ("home",) for c in cols)


def test_next_game_features_equal_training_features(ds, table):
    """Serving path == training path: features for game k computed as an 'upcoming' game from games
    0..k-1 must equal the training row for game k."""
    pg = ds.player_games
    pid = 203999
    log = pg[(pg.player_id == pid) & (pg.season == TEST_SEASON)].sort_values("date").reset_index(drop=True)
    k = 40
    train_row = table[(table.player_id == pid) & (table.game_id == log.game_id[k])].iloc[0]
    rest = (pd.Timestamp(log.date[k]) - pd.Timestamp(log.date[k - 1])).days
    opp_state = {c: train_row[c] for c in OPP_STATE}
    prev = {s: train_row[f"prev_{s}"] for s in PREV_SEASON_STATS}
    nxt = next_game_features(log.loc[: k - 1], TEST_SEASON, int(train_row.opp_team_id), log.home[k], rest, opp_state, prev)
    for c in feature_columns():
        a, b = nxt.loc[0, c], train_row[c]
        assert (pd.isna(a) and pd.isna(b)) or a == pytest.approx(b), c


def test_latest_team_state_equals_state_before_next_game(ds):
    tg = ds.team_games[ds.team_games.season == TEST_SEASON]
    cutoff = "2025-02-01"
    latest = team_state_latest(tg[tg.date < cutoff], TEST_SEASON)
    prior = team_state(tg).merge(tg[["team_id", "game_id", "date"]], on=["team_id", "game_id"])
    nxt = prior[prior.date >= cutoff].sort_values("date").groupby("team_id").first()
    for team in nxt.index[:10]:
        for c in OPP_STATE:
            assert latest.loc[team, c] == pytest.approx(nxt.loc[team, c]), (team, c)


# ---------------------------------------------------------------- temporal split
def test_temporal_split_is_chronological_and_disjoint(table):
    s = temporal_split(table)
    assert s["fit"]["date"].max() < s["validation"]["date"].min()
    assert s["train"]["date"].max() < s["test"]["date"].min()
    assert set(s["train"].season) == set(TRAIN_SEASONS) and set(s["test"].season) == {TEST_SEASON}
    assert set(s["validation"].season) == {VALIDATION_SEASON}
    assert not set(s["train"].index) & set(s["test"].index)
    assert (s["train"]["games_before"] >= MIN_PRIOR_GAMES).all() and (s["test"]["games_before"] >= MIN_PRIOR_GAMES).all()
    assert len(s["fit"]) + len(s["validation"]) == len(s["train"])


# ---------------------------------------------------------------- metrics, baselines, training
def test_metrics_match_definitions():
    m = metrics([10, 20, 30], [12, 18, 33])
    assert m["mae"] == pytest.approx(7 / 3, abs=1e-4)
    assert m["rmse"] == pytest.approx(np.sqrt((4 + 4 + 9) / 3), abs=1e-4)
    assert m["r2"] == pytest.approx(1 - 17 / 200, abs=1e-4)
    assert m["bias"] == pytest.approx(1.0) and m["n"] == 3


def test_baseline_fallbacks():
    X = pd.DataFrame({"pts_season": [20.0, np.nan, np.nan], "prev_pts": [15.0, 12.0, np.nan]})
    b = BaselinePredictor("pts_season", "prev_pts").fit(X, pd.Series([10.0, 20.0, 30.0]))
    assert list(b.predict(X)) == [20.0, 12.0, 20.0]


def test_every_candidate_trains_and_predicts(table):
    s = temporal_split(table)
    fit = s["fit"].sample(3000, random_state=0)
    val = s["validation"].sample(1000, random_state=0)
    cols = feature_columns()
    for c in candidates("pts"):
        est = c.build().fit(fit[cols], fit["y_pts"])
        p = est.predict(val[cols])
        assert p.shape == (1000,) and np.isfinite(p).all(), c.algorithm


# ---------------------------------------------------------------- persistence & reproducibility
@pytest.fixture(scope="module")
def report():
    latest = json.loads((REPORTS_DIR / "latest.json").read_text())
    return json.loads((REPORTS_DIR / latest["report"]).read_text())


def test_artifacts_match_recorded_hashes(report):
    for t, info in report["targets"].items():
        data = (MODELS_DIR / info["artifact"]["file"]).read_bytes()
        assert hashlib.sha256(data).hexdigest() == info["artifact"]["sha256"], t


def test_saved_models_reproduce_reported_test_metrics(report, table):
    test = temporal_split(table)["test"]
    for t, info in report["targets"].items():
        bundle = joblib.load(MODELS_DIR / info["artifact"]["file"])
        assert bundle["feature_columns"] == feature_columns() and bundle["target"] == t
        pred = bundle["model"].predict(test[bundle["feature_columns"]])
        assert metrics(test[f"y_{t}"], pred) == info["test_metrics"], t


def test_selected_model_choice_used_validation_not_test(report):
    for t, info in report["targets"].items():
        by_val = min(info["comparison"], key=lambda c: c["validation"]["mae"])
        assert by_val["algorithm"] == info["selected_algorithm"], t
