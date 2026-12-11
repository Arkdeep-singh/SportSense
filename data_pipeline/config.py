"""Pipeline configuration. Independent of the backend application package."""

from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

PIPELINE_DIR = Path(__file__).resolve().parent
ROOT = PIPELINE_DIR.parent
DATA_DIR = ROOT / "data"
RAW_DIR = DATA_DIR / "raw"            # untouched API responses (temporary snapshots, gitignored)
PROCESSED_DIR = DATA_DIR / "processed"  # Firestore-ready documents (temporary snapshots, gitignored)
DOCS_DIR = PROCESSED_DIR / "firestore"
PULL_LOG = RAW_DIR / "pull_log.json"
VALIDATION_REPORT = PROCESSED_DIR / "validation_report.json"
SEED_MANIFEST = PROCESSED_DIR / "seed_manifest.json"

SEASONS = ["2022-23", "2023-24", "2024-25"]
SEASON_TYPE = "Regular Season"
PROFILE_SEASON = SEASONS[-1]  # PlayerIndex snapshot used for biographical fields

PIPELINE_VERSION = "1.0.0"

# Polite pacing for stats.nba.com (unofficial API, no published rate limit).
REQUEST_DELAY_S = 1.2
REQUEST_TIMEOUT_S = 90
MAX_RETRIES = 4

# Firestore limits: 500 writes per batch, 10 MiB per request, 1 MiB per document.
BATCH_MAX_OPS = 450
BATCH_MAX_BYTES = 2 * 1024 * 1024  # data bytes; index entries also count toward the 10 MiB cap
DOC_MAX_BYTES = 1_000_000

# Shot-chart grid binning. LOC_X/LOC_Y are in tenths of a foot, hoop at (0, 0).
GRID_CELL = 20          # 2 ft x 2 ft cells
GRID_Y_MAX = 420        # cells beyond ~42 ft from the hoop are not gridded (still counted in zones)

COLLECTIONS = [
    "teams",
    "players",
    "player_seasons",
    "player_gamelogs",
    "team_seasons",
    "games",
    "shot_zones",
    "indexes",
    "meta",
]


class PipelineSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(PIPELINE_DIR / ".env"), env_file_encoding="utf-8", extra="ignore"
    )
    firebase_project_id: str = ""
    google_application_credentials: str = Field(default="", alias="GOOGLE_APPLICATION_CREDENTIALS")
