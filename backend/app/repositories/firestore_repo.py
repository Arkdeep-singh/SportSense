"""All Firestore access goes through this repository.

- Every read is cached (TTL) and counted, so read efficiency is observable at /api/v1/system/cache.
- Pre-aggregated `indexes/*` documents are parsed once and cached as Python objects.
- Firestore/Google API failures are translated into DataUnavailableError (HTTP 503) with a
  meaningful code instead of leaking stack traces.
"""

import json
import threading
from functools import lru_cache
from typing import Any

from google.api_core import exceptions as gexc

from ..core.cache import MISSING, TTLCache
from ..core.config import get_settings
from ..core.errors import DataUnavailableError
from ..core.firebase import FirebaseNotConfigured, get_db


def _translate(exc: Exception) -> DataUnavailableError:
    if isinstance(exc, FirebaseNotConfigured):
        return DataUnavailableError("The database is not configured on the server.", code="database_not_configured")
    if isinstance(exc, gexc.ResourceExhausted):
        return DataUnavailableError("Database read quota exceeded. Try again later.", code="database_quota_exceeded")
    if isinstance(exc, (gexc.PermissionDenied, gexc.Unauthenticated)):
        return DataUnavailableError("The server's database credentials were rejected.", code="database_auth_error")
    if isinstance(exc, (gexc.DeadlineExceeded, gexc.RetryError)):
        return DataUnavailableError("The database did not respond in time.", code="database_timeout")
    return DataUnavailableError("The database is temporarily unavailable.", code="database_unavailable",
                                details={"reason": type(exc).__name__})


_DB_ERRORS = (gexc.GoogleAPIError, FirebaseNotConfigured)


class FirestoreRepo:
    def __init__(self) -> None:
        s = get_settings()
        self.cache = TTLCache(s.cache_ttl_seconds, s.cache_max_items)
        self.firestore_reads = 0
        self._lock = threading.Lock()

    def _count(self, n: int) -> None:
        with self._lock:
            self.firestore_reads += max(n, 1)  # empty query results are still billed as 1 read

    def get(self, collection: str, doc_id: str) -> dict | None:
        key = f"doc:{collection}/{doc_id}"
        hit = self.cache.get(key)
        if hit is not MISSING:
            return hit
        try:
            snap = get_db().collection(collection).document(doc_id).get(timeout=20)
        except _DB_ERRORS as exc:
            raise _translate(exc) from exc
        self._count(1)
        data = snap.to_dict() if snap.exists else None
        self.cache.set(key, data)
        return data

    def list_all(self, collection: str, limit: int = 500) -> list[dict]:
        """Whole small collection (teams = 30 docs, ml_models). Not for large collections."""
        key = f"all:{collection}:{limit}"
        hit = self.cache.get(key)
        if hit is not MISSING:
            return hit
        try:
            docs = [d.to_dict() for d in get_db().collection(collection).limit(limit).stream(timeout=30)]
        except _DB_ERRORS as exc:
            raise _translate(exc) from exc
        self._count(len(docs))
        self.cache.set(key, docs)
        return docs

    def get_index(self, doc_id: str) -> Any | None:
        """Parsed rows of a pre-aggregated index document (one read per cache lifetime)."""
        key = f"index:{doc_id}"
        hit = self.cache.get(key)
        if hit is not MISSING:
            return hit
        doc = self.get("indexes", doc_id)
        rows = json.loads(doc["rows_json"]) if doc else None
        self.cache.set(key, rows)
        return rows

    def stats(self) -> dict:
        return {"firestore_document_reads": self.firestore_reads, "cache": self.cache.stats()}


@lru_cache
def get_repo() -> FirestoreRepo:
    return FirestoreRepo()
