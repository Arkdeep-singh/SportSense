"""Step 4: verify Firestore against the locally built documents.

Uses aggregation count() queries (cheap) plus full equality checks on sample documents.
"""

import json
import logging

from .config import COLLECTIONS, DOCS_DIR, SEASONS
from .firestore_client import get_db

log = logging.getLogger(__name__)

SAMPLE_PLAYER = 201939   # Stephen Curry
SAMPLE_TEAM = 1610612744  # Golden State Warriors


def run_verify() -> bool:
    db = get_db()
    local = {c: {d["id"]: d["data"] for d in json.loads((DOCS_DIR / f"{c}.json").read_text(encoding="utf-8"))}
             for c in COLLECTIONS}
    ok = True

    log.info("%-16s %8s %8s", "collection", "local", "firestore")
    for coll in COLLECTIONS:
        remote = db.collection(coll).count().get()[0][0].value
        match = remote == len(local[coll])
        ok &= match
        log.info("%-16s %8d %8d %s", coll, len(local[coll]), remote, "OK" if match else "MISMATCH")

    season = SEASONS[-1]
    first_game = sorted(k for k, v in local["games"].items() if v["season"] == season)[0]
    samples = [
        ("teams", str(SAMPLE_TEAM)),
        ("players", str(SAMPLE_PLAYER)),
        ("player_seasons", f"{SAMPLE_PLAYER}_{season}"),
        ("player_gamelogs", f"{SAMPLE_PLAYER}_{season}"),
        ("team_seasons", f"{SAMPLE_TEAM}_{season}"),
        ("games", first_game),
        ("shot_zones", f"player_{SAMPLE_PLAYER}_{season}"),
        ("shot_zones", f"league_{season}"),
        ("indexes", f"players_{season}"),
        ("indexes", f"periods_{season}"),
        ("meta", "dataset"),
    ]
    for coll, doc_id in samples:
        snap = db.collection(coll).document(doc_id).get()
        equal = snap.exists and snap.to_dict() == local[coll].get(doc_id)
        ok &= equal
        log.info("sample %s/%s: %s", coll, doc_id, "identical to local" if equal else "DIFFERS/MISSING")

    log.info("verification %s", "PASSED" if ok else "FAILED")
    return ok
