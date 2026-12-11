"""ML configuration: seasons, split, targets, paths. Separate from the backend and data pipeline."""

from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

ML_DIR = Path(__file__).resolve().parent
ROOT = ML_DIR.parent
DATA_DIR = ML_DIR / "data"                 # local Firestore snapshot (gitignored)
ARTIFACTS_DIR = ML_DIR / "artifacts"
MODELS_DIR = ARTIFACTS_DIR / "models"      # selected production models (committed; loaded by the API)
REPORTS_DIR = ARTIFACTS_DIR / "reports"    # evaluation reports (committed)
PUBLISH_MANIFEST = ARTIFACTS_DIR / "publish_manifest.json"  # local idempotency cache (gitignored)

SEASONS = ["2022-23", "2023-24", "2024-25"]
TRAIN_SEASONS = ["2022-23", "2023-24"]
TEST_SEASON = "2024-25"
# Chronological validation inside the training data: the last share of 2023-24 rows (by date).
VALIDATION_SEASON = "2023-24"
VALIDATION_FRACTION = 0.30

TARGETS = {"pts": "points", "reb": "rebounds", "ast": "assists"}

FEATURE_VERSION = "1.0.0"
MIN_PRIOR_GAMES = 5          # a row is modelled only after the player's 5th game of the season
REST_DAYS_CAP = 10
INTERVAL_LEVEL = 0.80        # empirical residual interval reported with every prediction
RANDOM_STATE = 42


class MLSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=str(ML_DIR / ".env"), env_file_encoding="utf-8", extra="ignore")
    firebase_project_id: str = ""
    google_application_credentials: str = Field(default="", alias="GOOGLE_APPLICATION_CREDENTIALS")
