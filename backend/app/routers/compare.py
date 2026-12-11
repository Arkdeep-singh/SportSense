from typing import Annotated

from fastapi import APIRouter, Query

from ..core.errors import AppError
from ..schemas.analytics import CompareResponse
from ..schemas.common import ERROR_RESPONSES
from ..services import compare as svc
from .deps import Repo, Season

router = APIRouter(prefix="/compare", tags=["comparison"], responses=ERROR_RESPONSES)


@router.get("/players", response_model=CompareResponse, summary="Compare 2-5 players in one season")
def compare_players(repo: Repo, season: Season,
                    ids: Annotated[str, Query(pattern=r"^\d+(,\d+){1,4}$", examples=["201939,203999"],
                                              description="2 to 5 comma-separated player ids")]) -> dict:
    parsed = [int(i) for i in ids.split(",")]
    if len(set(parsed)) != len(parsed):
        raise AppError("Player ids must be unique", code="validation_error", status_code=422)
    return svc.compare_players(repo, season, parsed)
