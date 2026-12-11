"""Publish a training run to Firestore (new collections only; source data is untouched).

  ml_models/{model_id}     metadata, features, metrics, baselines, comparison, interval, artifact hash
  predictions/{player_id}  out-of-sample predictions for every test-season game (prediction history)

Idempotent: deterministic ids + a local content-hash manifest skip unchanged documents. Older models
for the same target are marked active=false (kept for history, never deleted).

Run from the repo root:  python -m ml.publish [--dry-run]
"""

import argparse
import hashlib
import json
import logging

import pandas as pd
from google.cloud.firestore_v1.base_query import FieldFilter

from .config import MODELS_DIR, PUBLISH_MANIFEST, REPORTS_DIR, TARGETS
from .data import _db

log = logging.getLogger(__name__)


def _hash(d: dict) -> str:
    return hashlib.sha256(json.dumps(d, sort_keys=True, default=str).encode()).hexdigest()


def _clean(v):
    """JSON round-trip: numpy/pandas types -> plain Python, NaN -> None."""
    return json.loads(json.dumps(v, default=lambda o: None if pd.isna(o) else (o.item() if hasattr(o, "item") else str(o))))


def build_documents(report: dict) -> list[tuple[str, str, dict]]:
    docs: list[tuple[str, str, dict]] = []
    model_ids = {t: report["targets"][t]["model_id"] for t in TARGETS}
    for t, info in report["targets"].items():
        docs.append(("ml_models", info["model_id"], _clean({
            "model_id": info["model_id"], "target": t, "target_label": TARGETS[t], "active": True,
            "algorithm": info["selected_algorithm"], "kind": info["selected_kind"], "params": info["params"],
            "selection_rule": info["selection_rule"], "trained_at": report["trained_at"], "run_id": report["run_id"],
            "feature_version": report["feature_version"], "features": report["features"],
            "train_seasons": report["train_seasons"], "test_season": report["test_season"],
            "validation": report["validation"], "counts": report["counts"], "min_prior_games": report["min_prior_games"],
            "metrics": info["test_metrics"], "baseline_metrics": info["baseline_test_metrics"],
            "best_baseline": info["best_baseline"], "mae_improvement_vs_best_baseline_pct": info["mae_improvement_vs_best_baseline_pct"],
            "comparison": info["comparison"], "interval": info["interval"], "feature_importance": info["feature_importance"],
            "artifact": {**info["artifact"], "sklearn_version": report["sklearn_version"], "dir": "ml/artifacts/models"},
            "data_snapshot": report["data_snapshot"],
        })))

    bt = pd.read_parquet(MODELS_DIR / report["backtest_file"]).sort_values(["player_id", "date", "game_id"])
    for pid, g in bt.groupby("player_id"):
        games = [{
            "game_id": r.game_id, "date": r.date, "opp": r.opp,
            "home": None if r.home_raw is None or pd.isna(r.home_raw) else bool(r.home_raw),
            "actual": {t: int(getattr(r, f"y_{t}")) for t in TARGETS},
            "predicted": {t: float(getattr(r, f"pred_{t}")) for t in TARGETS},
        } for r in g.itertuples(index=False)]
        summary = {t: {"mae": round(float((g[f"pred_{t}"] - g[f"y_{t}"]).abs().mean()), 3),
                       "mean_actual": round(float(g[f"y_{t}"].mean()), 2),
                       "mean_predicted": round(float(g[f"pred_{t}"].mean()), 2)} for t in TARGETS}
        docs.append(("predictions", str(int(pid)), _clean({
            "player_id": int(pid), "player_name": g["player_name"].iloc[-1], "season": report["test_season"],
            "kind": "out_of_sample_backtest", "run_id": report["run_id"], "model_ids": model_ids,
            "note": "Each prediction used only information available before that game; models were trained on "
                    f"{', '.join(report['train_seasons'])} and never saw {report['test_season']}.",
            "n_games": len(games), "summary": summary, "games": games,
        })))
    return docs


def run(dry_run: bool = False) -> None:
    latest = json.loads((REPORTS_DIR / "latest.json").read_text())
    report = json.loads((REPORTS_DIR / latest["report"]).read_text())
    docs = build_documents(report)
    manifest = json.loads(PUBLISH_MANIFEST.read_text()) if PUBLISH_MANIFEST.exists() else {}
    pending = [(c, i, d) for c, i, d in docs if manifest.get(f"{c}/{i}") != _hash(d)]
    log.info("documents: %d total, %d to write (%d ml_models, %d predictions)", len(docs), len(pending),
             sum(c == "ml_models" for c, _, _ in pending), sum(c == "predictions" for c, _, _ in pending))
    if dry_run:
        return
    db = _db()
    batch, n = db.batch(), 0
    for c, i, d in pending:
        batch.set(db.collection(c).document(i), d)
        n += 1
        if n % 300 == 0:
            batch.commit()
            batch = db.batch()
    batch.commit()
    for c, i, d in pending:
        manifest[f"{c}/{i}"] = _hash(d)
    PUBLISH_MANIFEST.write_text(json.dumps(manifest))

    new_ids = {report["targets"][t]["model_id"] for t in TARGETS}
    for snap in db.collection("ml_models").where(filter=FieldFilter("active", "==", True)).stream():
        if snap.id not in new_ids:
            snap.reference.update({"active": False})
            log.info("deactivated older model %s", snap.id)
    log.info("published %d documents", len(pending))


def main() -> None:
    ap = argparse.ArgumentParser(prog="ml.publish")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", datefmt="%H:%M:%S")
    run(dry_run=args.dry_run)


if __name__ == "__main__":
    main()
