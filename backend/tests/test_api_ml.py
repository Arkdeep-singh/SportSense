"""ML API integration tests (live Firestore metadata + committed model artifacts)."""

import hashlib
import json

import pytest

from app import ml_runtime
from app.core.errors import DataUnavailableError
from tests.conftest import requires_firestore

pytestmark = requires_firestore
JOKIC, DEN = 203999, 1610612743
REPORTS = ml_runtime.REPO_ROOT / "ml" / "artifacts" / "reports"


@pytest.fixture(scope="module")
def report():
    latest = json.loads((REPORTS / "latest.json").read_text())
    return json.loads((REPORTS / latest["report"]).read_text())


def test_models_endpoint_reports_real_metrics(get, report):
    s, b = get("/ml/models")
    assert s == 200 and b["status"] == "ready" and [m["target"] for m in b["models"]] == ["pts", "reb", "ast"]
    for m in b["models"]:
        info = report["targets"][m["target"]]
        assert m["model_id"] == info["model_id"] and m["active"] is True
        assert m["metrics"] == info["test_metrics"]
        assert set(m["baseline_metrics"]) == {"season_average_baseline", "last10_average_baseline"}
        assert m["test_season"] == "2024-25" and m["train_seasons"] == ["2022-23", "2023-24"]
        data = (ml_runtime.ARTIFACTS_DIR / m["artifact"]["file"]).read_bytes()
        assert hashlib.sha256(data).hexdigest() == m["artifact"]["sha256"]


def test_prediction_history_is_out_of_sample_and_consistent(get):
    s, h = get(f"/ml/predictions/{JOKIC}", season="2024-25")
    _, log = get(f"/players/{JOKIC}/gamelog", season="2024-25")
    assert s == 200 and h["kind"] == "out_of_sample_backtest" and h["season"] == "2024-25"
    assert h["n_games"] == len(h["games"]) == log["gp"] - 5       # first 5 games have no model row
    assert [g["game_id"] for g in h["games"]] == [g["game_id"] for g in log["games"][5:]]
    actual = {g["game_id"]: g for g in log["games"]}
    for g in h["games"]:
        assert g["actual"]["pts"] == actual[g["game_id"]]["pts"]
    mae = sum(abs(g["predicted"]["pts"] - g["actual"]["pts"]) for g in h["games"]) / len(h["games"])
    assert h["summary"]["pts"]["mae"] == pytest.approx(mae, abs=1e-3)


def test_prediction_history_errors(get):
    s, b = get(f"/ml/predictions/{JOKIC}", season="2023-24")
    assert s == 404 and b["error"]["code"] == "no_out_of_sample_predictions"
    assert get("/ml/predictions/1")[1]["error"]["code"] == "player_not_found"


def test_next_game_projection(get):
    s, p = get(f"/ml/predictions/{JOKIC}/next", opponent="BOS", venue="home", rest_days=2)
    _, log = get(f"/players/{JOKIC}/gamelog", season="2024-25")
    assert s == 200 and set(p["predictions"]) == {"pts", "reb", "ast"}
    assert p["based_on_games_through"] == log["games"][-1]["date"] and p["scenario"]["opponent"] == "BOS"
    for t, pred in p["predictions"].items():
        assert pred["low"] <= pred["value"] <= pred["high"]
        season_avg = sum(g[t] for g in log["games"]) / len(log["games"])   # independent recomputation
        assert pred["baselines"]["season_average"] == pytest.approx(season_avg, abs=0.01)
        assert pred["model_id"].startswith(f"{t}-")
    assert len(p["recent_games"]) == 10 and p["explanations"]["pts"]["top_contributions"]


def test_single_target_routes(get):
    for path, t in (("points", "pts"), ("rebounds", "reb"), ("assists", "ast")):
        s, p = get(f"/ml/predictions/{JOKIC}/next/{path}", opponent="LAL")
        assert s == 200 and list(p["predictions"]) == [t]


def test_scenario_changes_projection_deterministically(get):
    a = get(f"/ml/predictions/{JOKIC}/next", opponent="OKC", venue="away", rest_days=1)[1]["predictions"]["pts"]["value"]
    b = get(f"/ml/predictions/{JOKIC}/next", opponent="OKC", venue="away", rest_days=1)[1]["predictions"]["pts"]["value"]
    c = get(f"/ml/predictions/{JOKIC}/next", opponent="WAS", venue="home", rest_days=3)[1]["predictions"]["pts"]["value"]
    assert a == b and a != c


def test_next_game_validation(get):
    assert get(f"/ml/predictions/{JOKIC}/next", opponent="DEN")[1]["error"]["code"] == "invalid_opponent"
    assert get(f"/ml/predictions/{JOKIC}/next", opponent="XYZ")[1]["error"]["code"] == "team_not_found"
    assert get(f"/ml/predictions/{JOKIC}/next", opponent="BOS", rest_days=0)[0] == 422
    assert get(f"/ml/predictions/{JOKIC}/next", opponent="BOS", venue="moon")[0] == 422
    assert get(f"/ml/predictions/{JOKIC}/next/steals", opponent="BOS")[0] == 422
    assert get("/ml/predictions/1/next", opponent="BOS")[1]["error"]["code"] == "player_not_found"


def test_linear_explanation_adds_up_to_prediction(get, repo):
    """intercept + sum(all contributions) must equal the model output exactly."""
    from app.services import ml as svc
    meta, bundle = svc._bundles(repo, ["pts"])["pts"]
    log_doc = repo.get("player_gamelogs", f"{JOKIC}_2024-25")
    import pandas as pd
    log = pd.DataFrame([{**{c: g.get(c) for c in svc.GAME_COLS}, "player_id": JOKIC, "season": "2024-25"} for g in log_doc["games"]])
    state = {r["team_id"]: r for r in bundle["context"]["team_state"]}[1610612738]
    row = ml_runtime.ml_features.next_game_features(log, "2024-25", 1610612738, True, 2, state, svc._prev_season_row(repo, JOKIC, "2024-25"))
    contrib = ml_runtime.linear_contributions(bundle["model"], row, bundle["feature_columns"])
    total = bundle["model"].named_steps["model"].intercept_ + sum(c["contribution"] for c in contrib)
    assert total == pytest.approx(bundle["model"].predict(row[bundle["feature_columns"]])[0], abs=1e-3)


def test_tampered_or_mismatched_artifacts_are_refused(repo, monkeypatch):
    from app.services import ml as svc
    meta = dict(svc._active_models(repo)[0])
    monkeypatch.setattr(ml_runtime, "_bundles", {})
    bad = {**meta, "artifact": {**meta["artifact"], "sha256": "0" * 64}}
    with pytest.raises(DataUnavailableError) as e:
        ml_runtime.load_bundle(bad)
    assert e.value.code == "model_integrity_error"
    old = {**meta, "artifact": {**meta["artifact"], "sklearn_version": "0.0.1"}}
    with pytest.raises(DataUnavailableError) as e:
        ml_runtime.load_bundle(old)
    assert e.value.code == "model_version_mismatch"
    missing = {**meta, "artifact": {**meta["artifact"], "file": "nope.joblib"}}
    with pytest.raises(DataUnavailableError) as e:
        ml_runtime.load_bundle(missing)
    assert e.value.code == "model_unavailable"
