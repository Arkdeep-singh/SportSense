from fastapi import APIRouter

from ..schemas.analytics import InsightsResponse
from ..schemas.common import ERROR_RESPONSES
from ..services import insights as svc
from .deps import Repo, Season

router = APIRouter(prefix="/insights", tags=["insights"], responses=ERROR_RESPONSES)


@router.get("/players/{player_id}", response_model=InsightsResponse, summary="Evidence-backed player insights")
def player(player_id: int, repo: Repo, season: Season) -> dict:
    return svc.player_insights(repo, player_id, season)


@router.get("/teams/{team_id}", response_model=InsightsResponse, summary="Evidence-backed team insights")
def team(team_id: int, repo: Repo, season: Season) -> dict:
    return svc.team_insights(repo, team_id, season)


@router.get("/league", response_model=InsightsResponse, summary="League-wide trends and shot-value insights")
def league(repo: Repo, season: Season) -> dict:
    return svc.league_insights(repo, season)
