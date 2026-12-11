"""ML API. Serves only what the training pipeline (ml/) published: active models in ml_models,
out-of-sample prediction history in predictions/{player_id}, and live next-game projections computed
by the stored models. Nothing is fabricated: without a model the API says so."""

import pandas as pd

from ..core.errors import AppError, NotFoundError
from ..repositories.firestore_repo import FirestoreRepo
from .common import players_index, resolve_team_id, team_row
from .players import profile

TARGET_PATHS = {"points": "pts", "rebounds": "reb", "assists": "ast"}
GAME_COLS = ["game_id", "date", "home", "min", "pts", "reb", "oreb", "dreb", "ast", "stl", "blk", "tov",
             "fgm", "fga", "fg3m", "fg3a", "ftm", "fta"]
STAT_NAMES = {"pts": "Points", "reb": "Rebounds", "ast": "Assists", "min": "Minutes", "fga": "Shot attempts",
              "fg3a": "3-point attempts", "fta": "Free-throw attempts", "tov": "Turnovers", "oreb": "Offensive rebounds",
              "dreb": "Defensive rebounds", "stl": "Steals", "blk": "Blocks", "gp": "games", "usg_pct": "usage %",
              "ts_pct": "true shooting %", "ast_pct": "assist %", "reb_pct": "rebound %"}
SPECIAL = {
    "games_before": "Games played so far", "fg_pct_season": "FG%, season", "fg3_pct_season": "3P%, season",
    "ft_pct_season": "FT%, season", "ts_pct_l10": "True shooting, last 10", "usage_per_min_l10": "Usage per minute, last 10",
    "pts_per_min_l10": "Points per minute, last 10", "reb_per_min_l10": "Rebounds per minute, last 10",
    "ast_per_min_l10": "Assists per minute, last 10", "min_trend": "Minutes trend (last 3 vs last 10)",
    "pts_trend": "Scoring trend (last 5 vs season)", "rest_days": "Days of rest", "back_to_back": "Back-to-back",
    "home": "Home game", "opp_pts_allowed": "Opponent points allowed / game", "opp_reb_allowed": "Opponent rebounds allowed / game",
    "opp_ast_allowed": "Opponent assists allowed / game", "opp_fg3a_allowed": "Opponent 3PA allowed / game",
    "opp_pace": "Opponent pace", "opp_pts_allowed_l10": "Opponent points allowed, last 10", "opp_games_before": "Opponent games played",
}


def feature_label(f: str) -> str:
    """Readable label for a model feature name."""
    if f in SPECIAL:
        return SPECIAL[f]
    if f.startswith("prev_"):
        return f"Previous-season {STAT_NAMES.get(f[5:], f[5:]).lower()}"
    for suffix, text in (("_season", "season average"), ("_last", "last game"), ("_std_l10", "variability, last 10")):
        if f.endswith(suffix):
            return f"{STAT_NAMES.get(f[: -len(suffix)], f)}, {text}"
    stat, _, w = f.rpartition("_l")
    if w.isdigit():
        return f"{STAT_NAMES.get(stat, stat)}, last {w} games"
    return f


def _active_models(repo: FirestoreRepo) -> list[dict]:
    return [m for m in repo.list_all("ml_models", limit=100) if m.get("active")]


def status(repo: FirestoreRepo) -> dict:
    models = _active_models(repo)
    if not models:
        return {"models_available": 0, "status": "not_trained",
                "message": "No model has been trained yet. Predictions become available after the ML "
                           "training pipeline publishes a model with held-out evaluation metrics.",
                "models": []}
    order = {"pts": 0, "reb": 1, "ast": 2}
    return {"models_available": len(models), "status": "ready",
            "message": "Metrics are from a held-out season the models never saw, reported next to naive baselines.",
            "models": sorted(models, key=lambda m: order.get(m.get("target"), 9))}


def model(repo: FirestoreRepo, model_id: str) -> dict:
    doc = repo.get("ml_models", model_id)
    if doc is None:
        raise NotFoundError(f"Model '{model_id}' not found", code="model_not_found")
    return doc


def prediction(repo: FirestoreRepo, player_id: int, season: str | None = None) -> dict:
    """Out-of-sample prediction history (backtest) for the test season."""
    profile(repo, player_id)  # 404 for unknown players
    models = _active_models(repo)
    test_season = models[0]["test_season"] if models else None
    if season and test_season and season != test_season:
        raise NotFoundError(
            f"Out-of-sample predictions exist only for {test_season}. Earlier seasons were used to train the "
            "models, so predictions for them would not be a fair test.",
            code="no_out_of_sample_predictions", details={"test_season": test_season})
    doc = repo.get("predictions", str(player_id))
    if doc is None:
        raise NotFoundError(
            "No prediction is available for this player."
            + ("" if models else " No model has been trained yet.")
            + (f" Players need at least {models[0]['min_prior_games']} earlier games in {test_season}." if models else ""),
            code="prediction_not_available", details={"models_available": len(models)})
    return doc


def _bundles(repo: FirestoreRepo, targets: list[str]) -> dict[str, tuple[dict, dict]]:
    from .. import ml_runtime  # lazy: keeps sklearn/pandas import off the public-analytics path
    models = {m["target"]: m for m in _active_models(repo)}
    missing = [t for t in targets if t not in models]
    if missing:
        raise NotFoundError("No trained model is available yet.", code="model_not_available",
                            details={"missing_targets": missing})
    return {t: (models[t], ml_runtime.load_bundle(models[t])) for t in targets}


def _prev_season_row(repo: FirestoreRepo, player_id: int, season: str) -> dict | None:
    from .. import ml_runtime
    prev = ml_runtime.ml_features.previous_season(season)
    try:
        rows = players_index(repo, prev)
    except Exception:  # noqa: BLE001  previous season not in the dataset
        return None
    r = next((x for x in rows if x["player_id"] == player_id), None)
    if r is None:
        return None
    pg, adv = r.get("per_game") or {}, r.get("advanced") or {}
    return {"pts": pg.get("pts"), "reb": pg.get("reb"), "ast": pg.get("ast"), "min": pg.get("min"), "gp": r.get("gp"),
            "usg_pct": adv.get("usg_pct"), "ts_pct": adv.get("ts_pct"), "ast_pct": adv.get("ast_pct"),
            "reb_pct": adv.get("reb_pct")}


def next_game(repo: FirestoreRepo, player_id: int, opponent: str, venue: str, rest_days: int,
              targets: list[str]) -> dict:
    """Projection for the player's next game after the last game in the dataset, for a chosen
    opponent / venue / rest scenario. Computed live by the stored models."""
    from .. import ml_runtime
    bundles = _bundles(repo, targets)
    any_bundle = next(iter(bundles.values()))[1]
    season = any_bundle["context"]["season"]
    min_games = any_bundle["min_prior_games"]

    player = profile(repo, player_id)
    log_doc = repo.get("player_gamelogs", f"{player_id}_{season}")
    if log_doc is None:
        raise NotFoundError(f"{player['name']} has no games in {season}, the latest season in the dataset.",
                            code="player_season_not_found")
    games = log_doc["games"]
    if len(games) < min_games:
        raise AppError(f"At least {min_games} games in {season} are needed for a projection "
                       f"({player['name']} played {len(games)}).", code="insufficient_history", status_code=422)

    opp_id = resolve_team_id(repo, season, opponent)
    last_team = games[-1]["team_id"]
    if opp_id == last_team:
        raise AppError("A player cannot face their own team. Choose a different opponent.", code="invalid_opponent", status_code=422)
    state = {r["team_id"]: r for r in any_bundle["context"]["team_state"]}.get(opp_id)
    if state is None:
        raise NotFoundError("No defensive profile for this opponent in the model context.", code="team_not_found")

    log = pd.DataFrame([{**{c: g.get(c) for c in GAME_COLS}, "player_id": player_id, "season": season} for g in games])
    home = {"home": True, "away": False, "neutral": None}[venue]
    row = ml_runtime.ml_features.next_game_features(log, season, opp_id, home, rest_days, state,
                                                    _prev_season_row(repo, player_id, season))

    out_preds, explanations = {}, {}
    for t, (meta, bundle) in bundles.items():
        X = row[bundle["feature_columns"]]
        value = float(bundle["model"].predict(X)[0])
        iv = bundle["interval"]
        out_preds[t] = {
            "value": round(value, 1), "low": round(max(0.0, value + iv["residual_low"]), 1),
            "high": round(max(0.0, value + iv["residual_high"]), 1), "interval_level": iv["level"],
            "model_id": meta["model_id"], "algorithm": meta["algorithm"],
            "baselines": {"season_average": _r(row.loc[0, f"{t}_season"]), "last10_average": _r(row.loc[0, f"{t}_l10"])},
        }
        contrib = ml_runtime.linear_contributions(bundle["model"], row, bundle["feature_columns"])
        if contrib is not None:
            top = sorted((c for c in contrib if not c["feature"].startswith("missingindicator")),
                         key=lambda c: -abs(c["contribution"]))[:6]
            base = float(bundle["model"].named_steps["model"].intercept_)
            explanations[t] = {
                "method": "Exact linear contributions: prediction = average-player baseline + sum of "
                          "(coefficient × standardized feature value).",
                "average_baseline": round(base, 2),
                "top_contributions": [{**c, "label": feature_label(c["feature"])} for c in top],
            }
        else:
            explanations[t] = {"method": "Global permutation importance (model is non-linear).",
                               "average_baseline": None,
                               "top_contributions": [{"feature": f["feature"], "label": feature_label(f["feature"]),
                                                      "value": _r(row.loc[0, f["feature"]]), "contribution": None}
                                                     for f in meta.get("feature_importance", [])[:6]]}

    recent = [{"game_id": g["game_id"], "date": g["date"], "opp": g["opp"], "home": g.get("home"),
               "pts": g["pts"], "reb": g["reb"], "ast": g["ast"], "min": g.get("min")} for g in games[-10:]]
    return {
        "player_id": player_id, "player_name": player["name"], "season": season,
        "based_on_games_through": games[-1]["date"], "games_in_season": len(games),
        "scenario": {"opponent_team_id": opp_id, "opponent": team_row(repo, season, opp_id)["abbreviation"],
                     "venue": venue, "rest_days": rest_days},
        "predictions": out_preds, "explanations": explanations, "recent_games": recent,
        "caveat": f"Projection for a hypothetical next game after {games[-1]['date']} (the dataset ends with the "
                  f"{season} regular season). Opponent strength uses that team's full {season} profile.",
    }


def _r(v) -> float | None:
    return None if v is None or pd.isna(v) else round(float(v), 2)
