from typing import Annotated, Any, Literal

from fastapi import APIRouter, Path, Query

from ..schemas.analytics import MLStatus, NextGameResponse
from ..schemas.common import ERROR_RESPONSES
from ..services import ml as svc
from .deps import Repo

router = APIRouter(prefix="/ml", tags=["machine learning"], responses=ERROR_RESPONSES)

Opponent = Annotated[str, Query(min_length=2, max_length=20, description="Opponent abbreviation (e.g. BOS) or team id")]
Venue = Annotated[Literal["home", "away", "neutral"], Query(description="Venue of the projected game")]
Rest = Annotated[int, Query(ge=1, le=10, description="Days since the player's last game")]


@router.get("/models", response_model=MLStatus, summary="Active models with held-out metrics and baselines")
def models(repo: Repo) -> dict:
    return svc.status(repo)


@router.get("/models/{model_id}", summary="One model's metadata, features, comparison and evaluation")
def model(repo: Repo, model_id: Annotated[str, Path(pattern=r"^[A-Za-z0-9_.-]{1,100}$")]) -> dict[str, Any]:
    return svc.model(repo, model_id)


@router.get("/predictions/{player_id}", summary="Out-of-sample prediction history (test season backtest)")
def prediction(player_id: int, repo: Repo,
               season: Annotated[str | None, Query(pattern=r"^\d{4}-\d{2}$")] = None) -> dict[str, Any]:
    return svc.prediction(repo, player_id, season)


@router.get("/predictions/{player_id}/next", response_model=NextGameResponse,
            summary="Projected points, rebounds and assists for the player's next game")
def next_game(player_id: int, repo: Repo, opponent: Opponent, venue: Venue = "home", rest_days: Rest = 2) -> dict:
    return svc.next_game(repo, player_id, opponent, venue, rest_days, ["pts", "reb", "ast"])


@router.get("/predictions/{player_id}/next/{target}", response_model=NextGameResponse,
            summary="Projection for one stat: points, rebounds or assists")
def next_game_target(player_id: int, target: Literal["points", "rebounds", "assists"], repo: Repo,
                     opponent: Opponent, venue: Venue = "home", rest_days: Rest = 2) -> dict:
    return svc.next_game(repo, player_id, opponent, venue, rest_days, [svc.TARGET_PATHS[target]])
