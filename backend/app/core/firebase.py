"""Lazy, single initialisation of the Firebase Admin SDK.

Credentials come from GOOGLE_APPLICATION_CREDENTIALS (a path, never the key contents).
"""

import logging
from functools import lru_cache

import firebase_admin
from firebase_admin import credentials, firestore

from .config import get_settings

log = logging.getLogger(__name__)


class FirebaseNotConfigured(RuntimeError):
    pass


@lru_cache
def get_app() -> firebase_admin.App:
    settings = get_settings()
    cred_path = settings.credentials_path
    if cred_path is None or not cred_path.is_file():
        raise FirebaseNotConfigured(
            "GOOGLE_APPLICATION_CREDENTIALS is not set or the file does not exist. See backend/.env.example."
        )
    options = {"projectId": settings.firebase_project_id} if settings.firebase_project_id else None
    app = firebase_admin.initialize_app(credentials.Certificate(str(cred_path)), options)
    log.info("Firebase Admin initialised for project %s", app.project_id)
    return app


def get_db():
    """Firestore client (google.cloud.firestore.Client)."""
    return firestore.client(get_app())


def check_firestore() -> str:
    """Cheap connectivity probe used by /health. Returns 'ok' or a short error label."""
    try:
        get_db().collection("meta").document("dataset").get(timeout=5)
        return "ok"
    except Exception as exc:  # noqa: BLE001: health check must never raise
        log.warning("Firestore health check failed: %s", exc)
        return f"error: {type(exc).__name__}"
