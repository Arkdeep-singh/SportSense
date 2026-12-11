from fastapi import APIRouter

from ..schemas.common import ERROR_RESPONSES
from ..schemas.shots import DistanceResponse, ShotProfile, ZonesResponse
from ..services import shots as svc
from .deps import Repo, Season

router = APIRouter(prefix="/shots", tags=["shots"], responses=ERROR_RESPONSES)


@router.get("/league", response_model=ShotProfile, summary="League shooting distribution, zones and shot chart grid")
def league(repo: Repo, season: Season) -> dict:
    return svc.profile(repo, "league", None, season)


@router.get("/league/zones", response_model=ZonesResponse, summary="League shooting by zone")
def league_zones(repo: Repo, season: Season) -> dict:
    return svc.zones(repo, "league", None, season)


@router.get("/league/distance", response_model=DistanceResponse, summary="League accuracy by shot distance")
def league_distance(repo: Repo, season: Season) -> dict:
    return svc.distance(repo, "league", None, season)


@router.get("/players/{player_id}", response_model=ShotProfile, summary="Player shot chart and shooting profile")
def player(player_id: int, repo: Repo, season: Season) -> dict:
    return svc.profile(repo, "player", player_id, season)


@router.get("/players/{player_id}/zones", response_model=ZonesResponse, summary="Player zones vs league")
def player_zones(player_id: int, repo: Repo, season: Season) -> dict:
    return svc.zones(repo, "player", player_id, season)


@router.get("/players/{player_id}/distance", response_model=DistanceResponse, summary="Player accuracy by distance vs league")
def player_distance(player_id: int, repo: Repo, season: Season) -> dict:
    return svc.distance(repo, "player", player_id, season)


@router.get("/teams/{team_id}", response_model=ShotProfile, summary="Team shot chart and shooting profile")
def team(team_id: int, repo: Repo, season: Season) -> dict:
    return svc.profile(repo, "team", team_id, season)


@router.get("/teams/{team_id}/zones", response_model=ZonesResponse, summary="Team zones vs league")
def team_zones(team_id: int, repo: Repo, season: Season) -> dict:
    return svc.zones(repo, "team", team_id, season)


@router.get("/teams/{team_id}/distance", response_model=DistanceResponse, summary="Team accuracy by distance vs league")
def team_distance(team_id: int, repo: Repo, season: Season) -> dict:
    return svc.distance(repo, "team", team_id, season)
