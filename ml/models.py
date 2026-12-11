"""Candidate estimators, baselines and metrics."""

from dataclasses import dataclass, field

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from .config import RANDOM_STATE


class BaselinePredictor:
    """Predicts a feature column directly (no fitting): season-to-date mean or last-10 mean.
    Missing values (very early season) fall back to the previous-season average, then to the
    training-set mean of the target. Picklable, so a baseline can also be the selected model."""

    def __init__(self, column: str, fallback_column: str | None = None):
        self.column = column
        self.fallback_column = fallback_column
        self.global_mean_: float | None = None

    def fit(self, X: pd.DataFrame, y: pd.Series) -> "BaselinePredictor":
        self.global_mean_ = float(np.mean(y))
        return self

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        pred = X[self.column].astype(float)
        if self.fallback_column:
            pred = pred.fillna(X[self.fallback_column].astype(float))
        return pred.fillna(self.global_mean_).to_numpy()

    def get_params(self, deep: bool = True) -> dict:
        return {"column": self.column, "fallback_column": self.fallback_column}


@dataclass
class Candidate:
    algorithm: str
    params: dict
    kind: str = "model"            # model | baseline
    build: object = field(repr=False, default=None)


def ridge(alpha: float) -> Pipeline:
    return Pipeline([("impute", SimpleImputer(strategy="median", add_indicator=True)),
                     ("scale", StandardScaler()), ("model", Ridge(alpha=alpha))])


def random_forest(max_depth: int | None, min_samples_leaf: int) -> Pipeline:
    return Pipeline([("impute", SimpleImputer(strategy="median", add_indicator=True)),
                     ("model", RandomForestRegressor(n_estimators=200, max_depth=max_depth, min_samples_leaf=min_samples_leaf,
                                                     max_features=0.33, max_samples=0.5, n_jobs=-1,
                                                     random_state=RANDOM_STATE))])


def hist_gradient_boosting(learning_rate: float, max_iter: int, max_leaf_nodes: int, min_samples_leaf: int) -> HistGradientBoostingRegressor:
    # Handles missing values natively (no imputation needed).
    return HistGradientBoostingRegressor(learning_rate=learning_rate, max_iter=max_iter, max_leaf_nodes=max_leaf_nodes,
                                         min_samples_leaf=min_samples_leaf, l2_regularization=1.0,
                                         early_stopping=False, random_state=RANDOM_STATE)


def candidates(target: str) -> list[Candidate]:
    """Small, fixed grids. Selection happens on the chronological validation window only."""
    out = [Candidate("ridge", {"alpha": a}, build=lambda a=a: ridge(a)) for a in (1.0, 10.0, 100.0)]
    out += [Candidate("random_forest", {"max_depth": d, "min_samples_leaf": leaf},
                      build=lambda d=d, leaf=leaf: random_forest(d, leaf)) for d, leaf in ((12, 20), (None, 50))]
    out += [Candidate("hist_gradient_boosting", p, build=lambda p=p: hist_gradient_boosting(**p)) for p in (
        {"learning_rate": 0.05, "max_iter": 400, "max_leaf_nodes": 31, "min_samples_leaf": 50},
        {"learning_rate": 0.03, "max_iter": 700, "max_leaf_nodes": 15, "min_samples_leaf": 100},
    )]
    out += [
        Candidate("season_average_baseline", {"column": f"{target}_season", "fallback_column": f"prev_{target}"},
                  kind="baseline", build=lambda: BaselinePredictor(f"{target}_season", f"prev_{target}")),
        Candidate("last10_average_baseline", {"column": f"{target}_l10", "fallback_column": f"prev_{target}"},
                  kind="baseline", build=lambda: BaselinePredictor(f"{target}_l10", f"prev_{target}")),
    ]
    return out


def metrics(y_true, y_pred) -> dict:
    y_true, y_pred = np.asarray(y_true, float), np.asarray(y_pred, float)
    return {
        "mae": round(float(mean_absolute_error(y_true, y_pred)), 4),
        "rmse": round(float(np.sqrt(mean_squared_error(y_true, y_pred))), 4),
        "r2": round(float(r2_score(y_true, y_pred)), 4),
        "bias": round(float(np.mean(y_pred - y_true)), 4),
        "n": int(len(y_true)),
    }
