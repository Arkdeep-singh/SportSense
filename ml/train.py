"""Train, select and evaluate next-game models for points, rebounds and assists.

Protocol (no information from the future is used for fitting or for choosing a model):
  1. Rows: player-games with >= MIN_PRIOR_GAMES earlier games that season (features in ml/features.py).
  2. Training data = 2022-23 + 2023-24. Inside it, a chronological validation window = the last
     VALIDATION_FRACTION of 2023-24 rows by date; candidates are fitted on everything before it.
  3. For each target, the candidate (including the two baselines) with the lowest validation MAE is
     selected. If no model beats the baselines, a baseline is selected.
  4. The selected configuration (and, for transparency, the best configuration of every algorithm)
     is refitted on all training data and evaluated ONCE on the 2024-25 test season.
  5. An 80% prediction interval comes from validation residuals; its test coverage is reported.

Run from the repo root:  python -m ml.train  [--refresh-data]
"""

import argparse
import hashlib
import json
import logging
import time
from datetime import UTC, datetime

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.inspection import permutation_importance

from .config import (
    FEATURE_VERSION, INTERVAL_LEVEL, MIN_PRIOR_GAMES, MODELS_DIR, RANDOM_STATE, REPORTS_DIR, TARGETS, TEST_SEASON,
    TRAIN_SEASONS, VALIDATION_FRACTION, VALIDATION_SEASON,
)
from .data import load_dataset
from .features import build_feature_table, feature_columns, team_state_latest
from .models import candidates, metrics

log = logging.getLogger(__name__)


def temporal_split(table: pd.DataFrame) -> dict[str, pd.DataFrame]:
    """Chronological split. Returns fit / validation (inside training seasons), train (fit+validation)
    and test. Raises if any ordering guarantee is violated."""
    rows = table[table["eligible"]]
    train = rows[rows["season"].isin(TRAIN_SEASONS)]
    test = rows[rows["season"] == TEST_SEASON]
    val_season = train[train["season"] == VALIDATION_SEASON]
    cutoff = np.sort(val_season["date"].to_numpy())[int(len(val_season) * (1 - VALIDATION_FRACTION))]
    validation = train[(train["season"] == VALIDATION_SEASON) & (train["date"] >= cutoff)]
    fit = train[~train.index.isin(validation.index)]
    assert fit["date"].max() < validation["date"].min(), "fit window must end before validation starts"
    assert train["date"].max() < test["date"].min(), "training must end before the test season starts"
    return {"fit": fit, "validation": validation, "train": train, "test": test, "cutoff": cutoff}


def _data_hash(table: pd.DataFrame, cols: list[str]) -> str:
    h = hashlib.sha256(pd.util.hash_pandas_object(table[["player_id", "game_id", *cols]], index=False).to_numpy().tobytes())
    return h.hexdigest()


def run(refresh_data: bool = False) -> dict:
    t0 = time.time()
    ds = load_dataset(refresh=refresh_data)
    table = build_feature_table(ds.player_games, ds.team_games, ds.player_seasons)
    cols = feature_columns()
    split = temporal_split(table)
    fit, val, train, test = split["fit"], split["validation"], split["train"], split["test"]
    trained_at = datetime.now(UTC)
    run_id = f"{trained_at:%Y%m%d}-{_data_hash(table[table['eligible']], cols)[:8]}"
    log.info("rows: fit=%d validation=%d (from %s) train=%d test=%d", len(fit), len(val), split["cutoff"], len(train), len(test))

    # Opponent state at the end of the test season = the state before each team's next game.
    latest_state = team_state_latest(ds.team_games, TEST_SEASON)

    report = {
        "run_id": run_id, "trained_at": trained_at.isoformat(timespec="seconds"), "feature_version": FEATURE_VERSION,
        "features": cols, "train_seasons": TRAIN_SEASONS, "test_season": TEST_SEASON,
        "validation": {"season": VALIDATION_SEASON, "from_date": str(split["cutoff"]), "fraction": VALIDATION_FRACTION},
        "min_prior_games": MIN_PRIOR_GAMES, "sklearn_version": sklearn.__version__,
        "counts": {"fit": len(fit), "validation": len(val), "train": len(train), "test": len(test),
                   "test_players": int(test["player_id"].nunique()),
                   "by_season": table[table["eligible"]].groupby("season").size().to_dict()},
        "data_snapshot": ds.manifest, "targets": {},
    }

    for target in TARGETS:
        y = f"y_{target}"
        log.info("== %s ==", target)
        results = []
        for cand in candidates(target):
            est = cand.build()
            ts = time.time()
            est.fit(fit[cols], fit[y])
            p = est.predict(val[cols])
            results.append({"algorithm": cand.algorithm, "kind": cand.kind, "params": cand.params,
                            "validation": metrics(val[y], p), "_cand": cand, "_val_pred": p,
                            "fit_seconds": round(time.time() - ts, 1)})
            log.info("  %-26s %-70s val MAE %.3f (%.1fs)", cand.algorithm, json.dumps(cand.params), results[-1]["validation"]["mae"], time.time() - ts)

        best_by_algo = {}
        for r in results:
            a = r["algorithm"]
            if a not in best_by_algo or r["validation"]["mae"] < best_by_algo[a]["validation"]["mae"]:
                best_by_algo[a] = r
        selected = min(best_by_algo.values(), key=lambda r: r["validation"]["mae"])
        resid = val[y].to_numpy() - selected["_val_pred"]
        lo_q, hi_q = (1 - INTERVAL_LEVEL) / 2, 1 - (1 - INTERVAL_LEVEL) / 2
        interval = {"level": INTERVAL_LEVEL, "residual_low": round(float(np.quantile(resid, lo_q)), 3),
                    "residual_high": round(float(np.quantile(resid, hi_q)), 3)}

        comparison, final_models, test_preds = [], {}, {}
        for algo, r in best_by_algo.items():
            est = r["_cand"].build()
            est.fit(train[cols], train[y])           # refit on all training data
            pred = est.predict(test[cols])
            test_preds[algo] = pred
            final_models[algo] = est
            comparison.append({"algorithm": algo, "kind": r["kind"], "params": r["params"],
                               "validation": r["validation"], "test": metrics(test[y], pred),
                               "selected": algo == selected["algorithm"]})
            log.info("  test %-26s MAE %.3f RMSE %.3f R2 %.3f", algo, comparison[-1]["test"]["mae"], comparison[-1]["test"]["rmse"], comparison[-1]["test"]["r2"])

        sel_algo = selected["algorithm"]
        sel_model = final_models[sel_algo]
        sel_pred = test_preds[sel_algo]
        covered = (test[y].to_numpy() >= sel_pred + interval["residual_low"]) & (test[y].to_numpy() <= sel_pred + interval["residual_high"])
        interval["test_coverage"] = round(float(covered.mean()), 4)

        importance = []
        if selected["kind"] == "model":
            sample = test.sample(n=min(4000, len(test)), random_state=RANDOM_STATE)
            pi = permutation_importance(sel_model, sample[cols], sample[y], scoring="neg_mean_absolute_error",
                                        n_repeats=3, random_state=RANDOM_STATE, n_jobs=1)
            order = np.argsort(-pi.importances_mean)[:15]
            importance = [{"feature": cols[i], "mae_increase": round(float(pi.importances_mean[i]), 4)} for i in order]

        baselines = {c["algorithm"]: c["test"] for c in comparison if c["kind"] == "baseline"}
        best_baseline = min(baselines.items(), key=lambda kv: kv[1]["mae"])
        model_id = f"{target}-{sel_algo}-fv{FEATURE_VERSION}-{run_id}"
        bundle = {
            "model_id": model_id, "target": target, "algorithm": sel_algo, "params": selected["params"],
            "model": sel_model, "feature_columns": cols, "feature_version": FEATURE_VERSION,
            "trained_at": report["trained_at"], "train_seasons": TRAIN_SEASONS, "test_season": TEST_SEASON,
            "interval": interval, "sklearn_version": sklearn.__version__, "min_prior_games": MIN_PRIOR_GAMES,
            "context": {"season": TEST_SEASON, "team_state": latest_state.reset_index().to_dict(orient="records")},
        }
        MODELS_DIR.mkdir(parents=True, exist_ok=True)
        path = MODELS_DIR / f"{model_id}.joblib"
        joblib.dump(bundle, path, compress=3)
        sha = hashlib.sha256(path.read_bytes()).hexdigest()

        report["targets"][target] = {
            "model_id": model_id, "selected_algorithm": sel_algo, "selected_kind": selected["kind"],
            "selection_rule": "lowest MAE on the chronological validation window (2023-24, last 30% by date)",
            "params": selected["params"], "test_metrics": metrics(test[y], sel_pred),
            "baseline_test_metrics": baselines, "best_baseline": {"algorithm": best_baseline[0], **best_baseline[1]},
            "mae_improvement_vs_best_baseline_pct": round(100 * (best_baseline[1]["mae"] - metrics(test[y], sel_pred)["mae"]) / best_baseline[1]["mae"], 2),
            "comparison": comparison, "interval": interval, "feature_importance": importance,
            "artifact": {"file": path.name, "sha256": sha, "bytes": path.stat().st_size},
            "all_validation_results": [{k: v for k, v in r.items() if not k.startswith("_")} for r in results],
        }
        report["targets"][target]["_test_pred"] = sel_pred

    # Out-of-sample backtest predictions for the test season (stored as prediction history).
    bt = test[["player_id", "player_name", "game_id", "date", "opp", "home_raw", *[f"y_{t}" for t in TARGETS]]].copy()
    for t in TARGETS:
        bt[f"pred_{t}"] = np.round(report["targets"][t].pop("_test_pred"), 2)
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    bt.to_parquet(MODELS_DIR / f"backtest-{run_id}.parquet", index=False)
    report["backtest_file"] = f"backtest-{run_id}.parquet"
    report["duration_seconds"] = round(time.time() - t0, 1)
    (REPORTS_DIR / f"report-{run_id}.json").write_text(json.dumps(report, indent=2, default=str))
    (REPORTS_DIR / "latest.json").write_text(json.dumps({"run_id": run_id, "report": f"report-{run_id}.json"}, indent=2))
    log.info("done in %.1fs -> %s", report["duration_seconds"], REPORTS_DIR / f"report-{run_id}.json")
    return report


def main() -> None:
    ap = argparse.ArgumentParser(prog="ml.train")
    ap.add_argument("--refresh-data", action="store_true", help="re-read the dataset from Firestore")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", datefmt="%H:%M:%S")
    run(refresh_data=args.refresh_data)


if __name__ == "__main__":
    main()
