"""Loads the trained models published by the ML pipeline (ml/) and computes next-game features with
the SAME code used for training (ml.features), so serving cannot drift from training.

Artifacts are read from ML_ARTIFACTS_DIR (default <repo>/ml/artifacts/models) and accepted only if
their SHA-256 matches the hash recorded in Firestore ml_models/{model_id} and the scikit-learn
version matches the one used for training.
"""

import hashlib
import logging
import os
import sys
import threading
from pathlib import Path

import joblib
import sklearn

from .core.errors import DataUnavailableError

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:  # make the shared `ml` package importable (also on Render)
    sys.path.insert(0, str(REPO_ROOT))

from ml import features as ml_features  # noqa: E402  (after sys.path setup)

log = logging.getLogger(__name__)
ARTIFACTS_DIR = Path(os.environ.get("ML_ARTIFACTS_DIR", REPO_ROOT / "ml" / "artifacts" / "models"))

_lock = threading.Lock()
_bundles: dict[str, dict] = {}


def load_bundle(meta: dict) -> dict:
    """Load and verify the artifact for one ml_models document (cached per model_id)."""
    model_id = meta["model_id"]
    with _lock:
        if model_id in _bundles:
            return _bundles[model_id]
        art = meta["artifact"]
        path = ARTIFACTS_DIR / art["file"]
        if not path.is_file():
            raise DataUnavailableError(f"Model artifact {art['file']} is not deployed on this server.", code="model_unavailable")
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != art["sha256"]:
            raise DataUnavailableError("Model artifact failed its integrity check.", code="model_integrity_error")
        if art.get("sklearn_version") and art["sklearn_version"] != sklearn.__version__:
            raise DataUnavailableError(
                f"Model was trained with scikit-learn {art['sklearn_version']} but the server runs {sklearn.__version__}.",
                code="model_version_mismatch")
        bundle = joblib.load(path)
        if bundle["model_id"] != model_id or bundle["feature_columns"] != ml_features.feature_columns():
            raise DataUnavailableError("Model artifact does not match the server's feature definitions.",
                                       code="model_feature_mismatch")
        _bundles[model_id] = bundle
        log.info("loaded model %s", model_id)
        return bundle


def linear_contributions(model, row, columns: list[str]) -> list[dict] | None:
    """Exact per-feature contributions for an imputer -> scaler -> Ridge pipeline:
    prediction = intercept + sum(coef_i * standardized_x_i), where 0 is the training-set average.
    Returns None for non-linear models."""
    steps = getattr(model, "named_steps", None)
    if not steps or not {"impute", "scale", "model"} <= set(steps) or not hasattr(steps["model"], "coef_"):
        return None
    imputed = steps["impute"].transform(row[columns])
    names = list(steps["impute"].get_feature_names_out(columns))
    z = steps["scale"].transform(imputed)[0]
    raw = imputed[0]
    contrib = steps["model"].coef_ * z
    return [{"feature": n, "value": round(float(v), 4), "contribution": round(float(c), 4)}
            for n, v, c in zip(names, raw, contrib)]
