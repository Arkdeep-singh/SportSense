"""Shared helpers: type cleaning for Firestore, safe ratios, validation report."""

import math
from dataclasses import dataclass, field
from typing import Any

import numpy as np
import pandas as pd


def clean(v: Any) -> Any:
    """Recursively convert numpy/pandas values to Firestore-safe Python types. NaN/NA -> None."""
    if isinstance(v, dict):
        return {str(k): clean(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [clean(x) for x in v]
    if v is None or v is pd.NA or v is pd.NaT:
        return None
    if isinstance(v, (bool, np.bool_)):
        return bool(v)
    if isinstance(v, np.integer):
        return int(v)
    if isinstance(v, (float, np.floating)):
        f = float(v)
        return None if math.isnan(f) or math.isinf(f) else f
    if isinstance(v, pd.Timestamp):
        return v.isoformat()
    return v


def ratio(made: float, att: float, digits: int = 4) -> float | None:
    """Made/attempted, or None when there were no attempts (never a fabricated 0%)."""
    return round(float(made) / float(att), digits) if att else None


def pick(row: pd.Series, mapping: dict[str, str], missing: set[str]) -> dict:
    """Select row[col] for each output key; record absent source columns in `missing`."""
    out = {}
    for key, col in mapping.items():
        if col in row.index:
            out[key] = row[col]
        else:
            missing.add(col)
            out[key] = None
    return out


@dataclass
class Report:
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    checks: dict[str, Any] = field(default_factory=dict)

    def error(self, msg: str) -> None:
        self.errors.append(msg)

    def warn(self, msg: str) -> None:
        self.warnings.append(msg)

    def check(self, name: str, ok: bool, detail: Any, hard: bool = True) -> None:
        self.checks[name] = {"ok": bool(ok), "detail": clean(detail)}
        if not ok:
            (self.error if hard else self.warn)(f"{name}: {detail}")

    def as_dict(self) -> dict:
        return {"ok": not self.errors, "errors": self.errors, "warnings": self.warnings, "checks": self.checks}
