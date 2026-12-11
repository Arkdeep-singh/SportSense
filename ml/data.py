"""Load the basketball dataset from Firestore (read-only) into tidy DataFrames.

The first run reads Firestore (player_gamelogs, games, indexes/players_*) and writes a local Parquet
snapshot plus a manifest (counts, fetch time). Later runs reuse the snapshot unless refresh=True, so
training is reproducible and does not spend Firestore read quota. Source data is never modified.
"""

import json
import logging
from dataclasses import dataclass
from datetime import UTC, datetime
from functools import lru_cache
from pathlib import Path

import firebase_admin
import pandas as pd
from firebase_admin import credentials, firestore

from .config import DATA_DIR, ML_DIR, SEASONS, MLSettings

log = logging.getLogger(__name__)

BOX = ["min", "pts", "reb", "oreb", "dreb", "ast", "stl", "blk", "tov", "pf", "fgm", "fga", "fg3m", "fg3a",
       "ftm", "fta", "plus_minus"]


@dataclass
class Dataset:
    player_games: pd.DataFrame   # one row per player per game played
    team_games: pd.DataFrame     # one row per team per game, with the opponent's box
    player_seasons: pd.DataFrame  # season aggregates (used only for the PREVIOUS season)
    manifest: dict


@lru_cache
def _db():
    s = MLSettings()
    path = Path(s.google_application_credentials)
    if not path.is_absolute():
        path = (ML_DIR / path).resolve()
    if not path.is_file():
        raise RuntimeError("GOOGLE_APPLICATION_CREDENTIALS missing; see ml/.env.example")
    app = firebase_admin.initialize_app(credentials.Certificate(str(path)),
                                        {"projectId": s.firebase_project_id} if s.firebase_project_id else None,
                                        name="ml")
    return firestore.client(app)


def _fetch() -> Dataset:
    db = _db()
    reads = 0
    pg_rows = []
    for d in db.collection("player_gamelogs").stream():
        reads += 1
        doc = d.to_dict()
        for g in doc["games"]:
            pg_rows.append({"player_id": doc["player_id"], "player_name": doc["player_name"], "season": doc["season"],
                            "game_id": g["game_id"], "date": g["date"], "team_id": g["team_id"], "team": g["team"],
                            "opp": g["opp"], "home": g["home"], "wl": g["wl"], **{k: g.get(k) for k in BOX}})

    tg_rows = []
    for d in db.collection("games").stream():
        reads += 1
        g = d.to_dict()
        for side, other in (("home", "away"), ("away", "home")):
            me, opp = g[side], g[other]
            tg_rows.append({
                "game_id": g["game_id"], "season": g["season"], "date": g["date"], "neutral_site": g["neutral_site"],
                "team_id": me["team_id"], "team": me["abbreviation"], "opp_team_id": opp["team_id"],
                **{f"own_{k}": me["box"].get(k) for k in ("pts", "reb", "oreb", "dreb", "ast", "fga", "fta", "tov", "fg3a")},
                **{f"opp_{k}": opp["box"].get(k) for k in ("pts", "reb", "oreb", "dreb", "ast", "fga", "fta", "tov", "fg3a")},
            })

    ps_rows = []
    for season in SEASONS:
        doc = db.collection("indexes").document(f"players_{season}").get()
        reads += 1
        for r in json.loads(doc.to_dict()["rows_json"]):
            pg, adv = r.get("per_game") or {}, r.get("advanced") or {}
            ps_rows.append({"player_id": r["player_id"], "season": season, "gp": r["gp"],
                            "pts": pg.get("pts"), "reb": pg.get("reb"), "ast": pg.get("ast"), "min": pg.get("min"),
                            "usg_pct": adv.get("usg_pct"), "ts_pct": adv.get("ts_pct"),
                            "ast_pct": adv.get("ast_pct"), "reb_pct": adv.get("reb_pct")})

    manifest = {
        "source": "Firestore (player_gamelogs, games, indexes/players_*)",
        "fetched_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "firestore_reads": reads,
        "rows": {"player_games": len(pg_rows), "team_games": len(tg_rows), "player_seasons": len(ps_rows)},
    }
    return Dataset(pd.DataFrame(pg_rows), pd.DataFrame(tg_rows), pd.DataFrame(ps_rows), manifest)


def load_dataset(refresh: bool = False) -> Dataset:
    paths = {k: DATA_DIR / f"{k}.parquet" for k in ("player_games", "team_games", "player_seasons")}
    manifest_path = DATA_DIR / "manifest.json"
    if refresh or not all(p.exists() for p in paths.values()) or not manifest_path.exists():
        log.info("reading dataset from Firestore ...")
        ds = _fetch()
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        ds.player_games.to_parquet(paths["player_games"], index=False)
        ds.team_games.to_parquet(paths["team_games"], index=False)
        ds.player_seasons.to_parquet(paths["player_seasons"], index=False)
        manifest_path.write_text(json.dumps(ds.manifest, indent=2))
        log.info("snapshot saved: %s", ds.manifest)
        return ds
    manifest = json.loads(manifest_path.read_text())
    return Dataset(*(pd.read_parquet(p) for p in paths.values()), manifest)
