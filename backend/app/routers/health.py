from fastapi import APIRouter
from pydantic import BaseModel

from ..core.config import get_settings
from ..core.firebase import check_firestore

router = APIRouter(tags=["system"])


class HealthResponse(BaseModel):
    status: str
    version: str
    firestore: str


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    settings = get_settings()
    return HealthResponse(status="ok", version=settings.app_version, firestore=check_firestore())
