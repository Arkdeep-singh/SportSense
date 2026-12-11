"""Firebase Admin initialisation for the pipeline (separate from the backend app)."""

from functools import lru_cache
from pathlib import Path

import firebase_admin
from firebase_admin import credentials, firestore

from .config import PIPELINE_DIR, PipelineSettings


@lru_cache
def get_db():
    s = PipelineSettings()
    path = Path(s.google_application_credentials)
    if not path.is_absolute():
        path = (PIPELINE_DIR / path).resolve()
    if not path.is_file():
        raise RuntimeError("GOOGLE_APPLICATION_CREDENTIALS missing or not found; see data_pipeline/.env.example")
    options = {"projectId": s.firebase_project_id} if s.firebase_project_id else None
    app = firebase_admin.initialize_app(credentials.Certificate(str(path)), options, name="pipeline")
    return firestore.client(app)
