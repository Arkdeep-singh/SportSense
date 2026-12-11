"""Thin, retrying wrapper around nba_api endpoints, with polite pacing."""

import logging
import time
from collections.abc import Callable
from typing import Any

import pandas as pd

from .config import MAX_RETRIES, REQUEST_DELAY_S, REQUEST_TIMEOUT_S

log = logging.getLogger(__name__)


class FetchError(RuntimeError):
    pass


def fetch_frames(label: str, factory: Callable[..., Any], **params: Any) -> list[pd.DataFrame]:
    """Call an nba_api endpoint class and return its result frames.

    Retries on network errors and on empty/non-JSON bodies (how stats.nba.com signals throttling).
    """
    last_exc: Exception | None = None
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            endpoint = factory(**params, timeout=REQUEST_TIMEOUT_S)
            frames = endpoint.get_data_frames()
            time.sleep(REQUEST_DELAY_S)
            return frames
        except Exception as exc:  # noqa: BLE001: nba_api raises many transport/JSON error types
            last_exc = exc
            wait = REQUEST_DELAY_S * (3 ** attempt)
            log.warning("%s failed (attempt %d/%d): %s; retrying in %.0fs",
                        label, attempt, MAX_RETRIES, type(exc).__name__, wait)
            time.sleep(wait)
    raise FetchError(f"{label}: giving up after {MAX_RETRIES} attempts") from last_exc
