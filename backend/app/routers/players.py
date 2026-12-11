from typing import Annotated

from fastapi import APIRouter, Query

from ..schemas.common import ERROR_RESPONSES, Page
from ..schemas.players import (
    PlayerAdvancedResponse, PlayerGameLog, PlayerListItem, PlayerProfile, PlayerSearchResult, PlayerSeason,
    PlayerTrend,
)
from ..services import players as svc
from .deps import Order, PageNo, PageSize, Repo, Season

router = APIRouter(prefix="/players", tags=["players"], responses=ERROR_RESPONSES)


@router.get("", response_model=Page[PlayerListItem], summary="List players for a season (filter, sort, paginate)")
def list_players(
    repo: Repo, season: Season,
    team: Annotated[str | None, Query(max_length=20, description="Team abbreviation (e.g. BOS) or team id")] = None,
    position: Annotated[str | None, Query(pattern="^[GFC]$", description="G, F or C (matches hybrids)")] = None,
    q: Annotated[str | None, Query(min_length=1, max_length=50, description="Name contains (accent-insensitive)")] = None,
    min_gp: Annotated[int, Query(ge=0, le=82)] = 0,
    sort: Annotated[str, Query(pattern="^(" + "|".join(svc.SORT_FIELDS) + ")$")] = "pts",
    order: Order = "desc",
    page: PageNo = 1, page_size: PageSize = 25,
) -> dict:
    return svc.list_players(repo, season, team=team, position=position, q=q, min_gp=min_gp, sort=sort,
                            order=order, page=page, page_size=page_size)


@router.get("/search", response_model=list[PlayerSearchResult], summary="Search all players across seasons")
def search(repo: Repo, q: Annotated[str, Query(min_length=2, max_length=50)],
           limit: Annotated[int, Query(ge=1, le=50)] = 10) -> list[dict]:
    return svc.search_players(repo, q, limit)


@router.get("/{player_id}", response_model=PlayerProfile, summary="Player profile")
def profile(player_id: int, repo: Repo) -> dict:
    return svc.profile(repo, player_id)


@router.get("/{player_id}/season", response_model=PlayerSeason, summary="Season statistics (totals, per game, advanced)")
def season_stats(player_id: int, repo: Repo, season: Season) -> dict:
    return svc.season_stats(repo, player_id, season)


@router.get("/{player_id}/gamelog", response_model=PlayerGameLog, summary="Game-by-game log for a season")
def gamelog(player_id: int, repo: Repo, season: Season) -> dict:
    return svc.gamelog(repo, player_id, season)


@router.get("/{player_id}/trends", response_model=PlayerTrend, summary="Rolling performance trend for one stat")
def trends(player_id: int, repo: Repo, season: Season,
           stat: Annotated[str, Query(pattern="^(" + "|".join(svc.TREND_STATS) + ")$")] = "pts",
           window: Annotated[int, Query(ge=1, le=20)] = 5) -> dict:
    return svc.trend(repo, player_id, season, stat, window)


@router.get("/{player_id}/advanced", response_model=PlayerAdvancedResponse,
            summary="Advanced metrics with league percentiles")
def advanced(player_id: int, repo: Repo, season: Season) -> dict:
    return svc.advanced(repo, player_id, season)
