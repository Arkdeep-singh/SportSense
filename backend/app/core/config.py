"""Application settings, loaded from environment variables / backend/.env (never hardcoded)."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"), env_file_encoding="utf-8", extra="ignore"
    )

    app_name: str = "SportSense CAP API"
    app_version: str = "0.2.0"
    environment: Literal["development", "production", "test"] = "development"

    # Firebase Admin SDK. The credentials path points to a service-account JSON kept outside git.
    firebase_project_id: str = ""
    google_application_credentials: str = Field(default="", alias="GOOGLE_APPLICATION_CREDENTIALS")

    # Season served when a request does not specify one (must exist in meta/dataset).
    default_season: str = "2024-25"

    # Comma-separated list of allowed browser origins.
    cors_origins: str = "http://localhost:5173"

    # In-memory TTL cache for Firestore reads. Dataset documents only change when the pipeline runs,
    # so a long TTL is safe and keeps the API far inside the free-tier read quota.
    cache_ttl_seconds: int = 21600
    cache_max_items: int = 4000

    # Browser/CDN cache lifetime for public GET responses.
    http_cache_max_age: int = 300

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def credentials_path(self) -> Path | None:
        if not self.google_application_credentials:
            return None
        p = Path(self.google_application_credentials)
        return p if p.is_absolute() else (BACKEND_DIR / p).resolve()


@lru_cache
def get_settings() -> Settings:
    return Settings()
