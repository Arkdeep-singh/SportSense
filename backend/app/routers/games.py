from datetime import date
from typing import Annotated

from fastapi import APIRouter, Path, Query

from ..core.errors import BadRequestError
from ..schemas.common import ERROR_RESPONSES, Page
from ..schemas.games import GameDetail, GameListItem
from ..services import games as svc
from .deps import Order, PageNo, PageSize, Repo, Season

router = APIRouter(prefix="/games", tags=["matches"], responses=ERROR_RESPONSES)


@router.get("", response_model=Page[GameListItem], summary="List matches (filter by team and date range)")
def list_games(repo: Repo, season: Season,
               team: Annotated[str | None, Query(max_length=20, description="Abbreviation or team id")] = None,
               date_from: date | None = None, date_to: date | None = None,
               order: Order = "desc", page: PageNo = 1, page_size: PageSize = 25) -> dict:
    if date_from and date_to and date_from > date_to:
        raise BadRequestError("date_from must be on or before date_to", code="invalid_date_range")
    return svc.list_games(repo, season, team=team, date_from=date_from, date_to=date_to,
                          page=page, page_size=page_size, order=order)


@router.get("/{game_id}", response_model=GameDetail,
            summary="Match detail: box scores, comparison, four factors, top performers, quarter shooting")
def game_detail(repo: Repo, game_id: Annotated[str, Path(pattern=r"^\d{10}$", examples=["0022400001"])]) -> dict:
    return svc.game_detail(repo, game_id)
