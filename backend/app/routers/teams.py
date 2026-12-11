from typing import Annotated

from fastapi import APIRouter, Query

from ..schemas.common import ERROR_RESPONSES, Page
from ..schemas.teams import Standings, Team, TeamGame, TeamProfile, TeamSplitStats
from ..services import teams as svc
from .deps import Order, PageNo, PageSize, Repo, Season

router = APIRouter(prefix="/teams", tags=["teams"], responses=ERROR_RESPONSES)


@router.get("", response_model=list[Team], summary="All 30 teams")
def list_teams(repo: Repo) -> list[dict]:
    return svc.list_teams(repo)


@router.get("/standings", response_model=Standings, summary="Conference standings")
def standings(repo: Repo, season: Season) -> dict:
    return svc.standings(repo, season)


@router.get("/{team_id}", response_model=TeamProfile, summary="Team profile, season stats and roster")
def profile(team_id: int, repo: Repo, season: Season) -> dict:
    return svc.profile(repo, team_id, season)


@router.get("/{team_id}/offense", response_model=TeamSplitStats, summary="Offensive statistics with league ranks")
def offense(team_id: int, repo: Repo, season: Season) -> dict:
    return svc.split_stats(repo, team_id, season, "offense")


@router.get("/{team_id}/defense", response_model=TeamSplitStats, summary="Defensive statistics with league ranks")
def defense(team_id: int, repo: Repo, season: Season) -> dict:
    return svc.split_stats(repo, team_id, season, "defense")


@router.get("/{team_id}/games", response_model=Page[TeamGame], summary="Team game history")
def games(team_id: int, repo: Repo, season: Season,
          result: Annotated[str | None, Query(pattern="^[WL]$")] = None,
          venue: Annotated[str | None, Query(pattern="^(home|away|neutral)$")] = None,
          order: Order = "desc", page: PageNo = 1, page_size: PageSize = 25) -> dict:
    return svc.game_history(repo, team_id, season, result=result, venue=venue, page=page,
                            page_size=page_size, order=order)
