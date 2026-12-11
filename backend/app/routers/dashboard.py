from typing import Annotated

from fastapi import APIRouter, Query

from ..schemas.analytics import DashboardSummary, LeaderBoard, LeagueAverages
from ..schemas.common import ERROR_RESPONSES
from ..services import dashboard as svc
from .deps import Repo, Season

router = APIRouter(prefix="/dashboard", tags=["dashboard"], responses=ERROR_RESPONSES)


@router.get("/summary", response_model=DashboardSummary,
            summary="League summary, averages, top scorers/rebounders/assists and standings")
def summary(repo: Repo, season: Season, limit: Annotated[int, Query(ge=1, le=25)] = 10) -> dict:
    return svc.summary(repo, season, limit)


@router.get("/leaders", response_model=LeaderBoard, summary="Per-game statistical leaders (qualified)")
def leaders(repo: Repo, season: Season,
            stat: Annotated[str, Query(pattern="^(" + "|".join(svc.LEADER_STATS) + ")$")] = "pts",
            limit: Annotated[int, Query(ge=1, le=50)] = 10) -> dict:
    return svc.leaders(repo, season, stat, limit)


@router.get("/league-averages", response_model=LeagueAverages, summary="League average team statistics")
def league_averages(repo: Repo, season: Season) -> dict:
    return svc.league_averages(repo, season)
