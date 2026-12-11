"""Tiny thread-safe TTL cache so repeated API calls don't consume Firestore reads."""

import threading
import time
from collections.abc import Callable
from typing import Any

MISSING = object()


class TTLCache:
    def __init__(self, ttl_seconds: int, max_items: int = 4000) -> None:
        self.ttl = ttl_seconds
        self.max_items = max_items
        self._data: dict[str, tuple[float, Any]] = {}
        self._lock = threading.Lock()
        self.hits = 0
        self.misses = 0

    def get(self, key: str) -> Any:
        with self._lock:
            item = self._data.get(key)
            if item is None or item[0] < time.monotonic():
                self._data.pop(key, None)
                self.misses += 1
                return MISSING
            self.hits += 1
            return item[1]

    def set(self, key: str, value: Any) -> None:
        with self._lock:
            if key not in self._data and len(self._data) >= self.max_items:
                self._data.pop(next(iter(self._data)))  # evict oldest insertion
            self._data[key] = (time.monotonic() + self.ttl, value)

    def get_or_compute(self, key: str, compute: Callable[[], Any]) -> Any:
        hit = self.get(key)
        if hit is not MISSING:
            return hit
        value = compute()
        self.set(key, value)
        return value

    def clear(self) -> None:
        with self._lock:
            self._data.clear()

    def stats(self) -> dict:
        with self._lock:
            return {"items": len(self._data), "hits": self.hits, "misses": self.misses,
                    "ttl_seconds": self.ttl, "max_items": self.max_items}
