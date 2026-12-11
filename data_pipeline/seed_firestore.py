"""Step 3: idempotent upload of processed documents to Firestore.

- Deterministic document IDs + full `set()` => re-runs never create duplicates.
- A local content-hash manifest skips documents unchanged since the last successful upload,
  keeping re-runs well inside Firestore's daily write quota (use --force to rewrite everything).
- Batches respect Firestore limits (<=450 ops and <=2 MiB of data per commit; 500 ops / 10 MiB incl. index entries are the hard caps).
"""

import hashlib
import json
import logging
import time

from .config import BATCH_MAX_BYTES, BATCH_MAX_OPS, COLLECTIONS, DOCS_DIR, SEED_MANIFEST, VALIDATION_REPORT
from .firestore_client import get_db

log = logging.getLogger(__name__)


def _hash(data: dict) -> str:
    return hashlib.sha256(json.dumps(data, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def _load_docs() -> list[tuple[str, str, dict]]:
    docs = []
    for coll in COLLECTIONS:  # 'meta' is last, so provenance is written only after the data
        path = DOCS_DIR / f"{coll}.json"
        if not path.exists():
            raise RuntimeError(f"{path} missing; run the transform step first")
        docs += [(coll, d["id"], d["data"]) for d in json.loads(path.read_text(encoding="utf-8"))]
    return docs


def _commit(batch, attempt_limit: int = 4) -> None:
    for attempt in range(1, attempt_limit + 1):
        try:
            batch.commit(timeout=120)
            return
        except Exception as exc:  # noqa: BLE001: retry transient gRPC errors
            if attempt == attempt_limit:
                raise
            log.warning("batch commit failed (%s); retry %d", type(exc).__name__, attempt)
            time.sleep(2 ** attempt)


def run_seed(dry_run: bool = False, force: bool = False) -> None:
    report = json.loads(VALIDATION_REPORT.read_text(encoding="utf-8")) if VALIDATION_REPORT.exists() else None
    if not report or not report["ok"]:
        raise RuntimeError("Refusing to seed: validation report missing or failed. Run transform first.")

    manifest: dict[str, str] = json.loads(SEED_MANIFEST.read_text()) if SEED_MANIFEST.exists() else {}
    docs = _load_docs()
    current_keys = {f"{c}/{i}" for c, i, _ in docs}
    pending = [(c, i, d, _hash(d)) for c, i, d in docs if force or manifest.get(f"{c}/{i}") != _hash(d)]
    stale = sorted(set(manifest) - current_keys)

    per_coll: dict[str, int] = {}
    for c, *_ in pending:
        per_coll[c] = per_coll.get(c, 0) + 1
    log.info("documents: %d total, %d to write %s, %d unchanged, %d stale",
             len(docs), len(pending), per_coll, len(docs) - len(pending), len(stale))
    if stale:
        log.warning("stale docs from earlier runs (not deleted automatically): %s", stale[:20])
    if dry_run or not pending:
        return

    db = get_db()
    batch, ops, size, written, keys = db.batch(), 0, 0, 0, []

    def flush() -> None:
        nonlocal batch, ops, size, keys
        _commit(batch)
        for k, h in keys:
            manifest[k] = h
        SEED_MANIFEST.write_text(json.dumps(manifest))
        batch, ops, size, keys = db.batch(), 0, 0, []

    for coll, doc_id, data, h in pending:
        doc_bytes = len(json.dumps(data)) + 200
        if ops and (ops >= BATCH_MAX_OPS or size + doc_bytes > BATCH_MAX_BYTES):
            flush()
            log.info("  committed %d / %d", written, len(pending))
        batch.set(db.collection(coll).document(doc_id), data)
        ops, size = ops + 1, size + doc_bytes
        keys.append((f"{coll}/{doc_id}", h))
        written += 1
    flush()
    log.info("seed complete: %d documents written", written)
