"""Step 1: download raw NBA Stats data to data/raw/ as Parquet snapshots.

Every request is logged (endpoint, parameters, UTC timestamp, row count) to data/raw/pull_log.json,
which feeds the provenance written to Firestore meta/dataset.
Existing snapshots are reused unless refresh=True, so re-runs make no network calls.
"""

import json
import logging
from datetime import UTC, datetime
from pathlib import Path

import pandas as pd
from nba_api.stats.endpoints import (
    leaguedashplayerstats,
    leaguedashteamstats,
    leaguegamelog,
    leaguestandingsv3,
    playerindex,
    shotchartdetail,
)
from nba_api.stats.static import teams as static_teams

from ..config import PROFILE_SEASON, PULL_LOG, RAW_DIR, SEASON_TYPE
from ..nba_client import fetch_frames

log = logging.getLogger(__name__)


def _to_parquet(df: pd.DataFrame, path: Path) -> None:
    """Write raw frames losslessly. Mixed-type object columns (e.g. 'Undrafted' next to years)
    are stored as strings so pyarrow accepts them; nulls stay null."""
    df = df.copy()
    for col in df.columns:
        if df[col].dtype == object:
            types = {type(v) for v in df[col].dropna()}
            if len(types) > 1:
                df[col] = df[col].map(lambda v: None if pd.isna(v) else str(v))
    path.parent.mkdir(parents=True, exist_ok=True)
    df.to_parquet(path, index=False)


def _load_log() -> list[dict]:
    return json.loads(PULL_LOG.read_text()) if PULL_LOG.exists() else []


def _save_log(entries: list[dict]) -> None:
    PULL_LOG.parent.mkdir(parents=True, exist_ok=True)
    PULL_LOG.write_text(json.dumps(entries, indent=2))


def _record(entries: list[dict], dataset: str, endpoint: str, params: dict, rows: int, path: Path) -> None:
    entries[:] = [e for e in entries if e["file"] != str(path.relative_to(RAW_DIR))]
    entries.append({
        "dataset": dataset,
        "endpoint": endpoint,
        "params": params,
        "rows": rows,
        "pulled_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "file": str(path.relative_to(RAW_DIR)).replace("\\", "/"),
    })


def _season_jobs(season: str) -> list[tuple[str, str, object, dict]]:
    """(dataset name, endpoint name, endpoint class, params) for one season."""
    st = {"season_type_all_star": SEASON_TYPE}
    return [
        ("player_gamelog", "LeagueGameLog", leaguegamelog.LeagueGameLog,
         {"season": season, "player_or_team_abbreviation": "P", **st}),
        ("team_gamelog", "LeagueGameLog", leaguegamelog.LeagueGameLog,
         {"season": season, "player_or_team_abbreviation": "T", **st}),
        ("player_base_totals", "LeagueDashPlayerStats", leaguedashplayerstats.LeagueDashPlayerStats,
         {"season": season, "per_mode_detailed": "Totals", "measure_type_detailed_defense": "Base", **st}),
        ("player_base_pergame", "LeagueDashPlayerStats", leaguedashplayerstats.LeagueDashPlayerStats,
         {"season": season, "per_mode_detailed": "PerGame", "measure_type_detailed_defense": "Base", **st}),
        ("player_advanced", "LeagueDashPlayerStats", leaguedashplayerstats.LeagueDashPlayerStats,
         {"season": season, "per_mode_detailed": "PerGame", "measure_type_detailed_defense": "Advanced", **st}),
        ("team_base_pergame", "LeagueDashTeamStats", leaguedashteamstats.LeagueDashTeamStats,
         {"season": season, "per_mode_detailed": "PerGame", "measure_type_detailed_defense": "Base", **st}),
        ("team_advanced", "LeagueDashTeamStats", leaguedashteamstats.LeagueDashTeamStats,
         {"season": season, "per_mode_detailed": "PerGame", "measure_type_detailed_defense": "Advanced", **st}),
        ("team_four_factors", "LeagueDashTeamStats", leaguedashteamstats.LeagueDashTeamStats,
         {"season": season, "per_mode_detailed": "PerGame", "measure_type_detailed_defense": "Four Factors", **st}),
        ("standings", "LeagueStandingsV3", leaguestandingsv3.LeagueStandingsV3,
         {"season": season, "season_type": SEASON_TYPE}),
    ]


def run_ingest(seasons: list[str], refresh: bool = False) -> None:
    entries = _load_log()

    def save_frame(dataset: str, endpoint: str, params: dict, df: pd.DataFrame, path: Path) -> None:
        if df.empty:
            raise RuntimeError(f"{dataset} {params} returned 0 rows; refusing to save an empty snapshot")
        _to_parquet(df, path)
        _record(entries, dataset, endpoint, params, len(df), path)
        _save_log(entries)
        log.info("saved %-22s %-8s %6d rows", dataset, params.get("season", params.get("season_nullable", "")), len(df))

    # Player biographical index (all players incl. historical; filtered to our seasons in transform).
    path = RAW_DIR / "player_index.parquet"
    if refresh or not path.exists():
        params = {"season": PROFILE_SEASON, "historical_nullable": "1"}
        df = fetch_frames("PlayerIndex", playerindex.PlayerIndex, **params)[0]
        save_frame("player_index", "PlayerIndex", params, df, path)

    for season in seasons:
        for dataset, endpoint, cls, params in _season_jobs(season):
            path = RAW_DIR / season / f"{dataset}.parquet"
            if path.exists() and not refresh:
                continue
            df = fetch_frames(f"{dataset} {season}", cls, **params)[0]
            save_frame(dataset, endpoint, params, df, path)

        # Shot charts: league-wide requests return empty bodies, so pull per team (30 calls/season).
        league_avg_path = RAW_DIR / season / "shots_league_averages.parquet"
        for team in sorted(static_teams.get_teams(), key=lambda t: t["id"]):
            path = RAW_DIR / season / "shots" / f"{team['id']}.parquet"
            if path.exists() and not refresh and league_avg_path.exists():
                continue
            params = {"team_id": team["id"], "player_id": 0, "season_nullable": season,
                      "season_type_all_star": SEASON_TYPE, "context_measure_simple": "FGA"}
            frames = fetch_frames(f"shots {team['abbreviation']} {season}",
                                  shotchartdetail.ShotChartDetail, **params)
            save_frame("shots", "ShotChartDetail", params, frames[0], path)
            if refresh or not league_avg_path.exists():
                save_frame("shots_league_averages", "ShotChartDetail", params, frames[1], league_avg_path)
