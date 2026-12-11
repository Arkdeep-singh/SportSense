"""Authenticated endpoints. The user is always the verified token holder (no uid in paths or bodies).

Access levels:
  signed in            -> session, profile read/update, sign out everywhere
  signed in + verified -> favourites, saved comparisons, personalised insights
  recent sign-in       -> account deletion (password re-entered within 5 minutes)
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Response

from ..core.security import CurrentUser, RecentUser, VerifiedUser
from ..repositories.users_repo import UsersRepo, get_users_repo
from ..schemas.common import ErrorResponse
from ..schemas.user import (
    ComparisonCreate, DeleteResponse, FavoritesResponse, PersonalInsights, ProfileUpdate, RevokeResponse,
    SavedComparison, SavedComparisonList, SessionRequest, UserProfile,
)
from ..services import users as svc
from .deps import Repo, Season

AUTH_ERRORS: dict[int | str, dict] = {
    401: {"model": ErrorResponse, "description": "Missing, invalid, expired or revoked ID token"},
    403: {"model": ErrorResponse, "description": "Email not verified, recent login required, or account disabled"},
    404: {"model": ErrorResponse, "description": "Resource not found (or not owned by you)"},
    409: {"model": ErrorResponse, "description": "Limit reached"},
    422: {"model": ErrorResponse, "description": "Invalid body or parameters"},
    503: {"model": ErrorResponse, "description": "Database or auth service unavailable"},
}

router = APIRouter(tags=["account"], responses=AUTH_ERRORS)
Users = Annotated[UsersRepo, Depends(get_users_repo)]
ComparisonId = Annotated[str, Path(pattern=r"^[A-Za-z0-9]{1,64}$")]


@router.post("/auth/session", response_model=UserProfile, summary="Create or refresh the signed-in user's profile")
def session(user: CurrentUser, users: Users, data: Repo, body: SessionRequest | None = None) -> dict:
    return svc.start_session(users, data, user, body.display_name if body else None)


@router.get("/me", response_model=UserProfile, summary="Your profile")
def me(user: CurrentUser, users: Users) -> dict:
    return svc.get_profile(users, user)


@router.patch("/me", response_model=UserProfile, summary="Update display name or default season")
def update_me(body: ProfileUpdate, user: CurrentUser, users: Users, data: Repo) -> dict:
    return svc.update_profile(users, data, user, body.display_name, body.default_season)


@router.delete("/me", response_model=DeleteResponse, summary="Delete your account and all your data (recent sign-in required)")
def delete_me(user: RecentUser, users: Users) -> dict:
    return svc.delete_account(users, user)


@router.post("/me/revoke-sessions", response_model=RevokeResponse, summary="Sign out of all devices")
def revoke(user: CurrentUser) -> dict:
    return svc.revoke_sessions(user)


@router.get("/me/favorites", response_model=FavoritesResponse, summary="Your favourite teams and players")
def favorites(user: VerifiedUser, users: Users, data: Repo) -> dict:
    return svc.favorites(users, data, user)


@router.put("/me/favorites/teams/{team_id}", response_model=FavoritesResponse, summary="Add a favourite team")
def add_team(team_id: int, user: VerifiedUser, users: Users, data: Repo) -> dict:
    return svc.set_favorite(users, data, user, "team", team_id, add=True)


@router.delete("/me/favorites/teams/{team_id}", response_model=FavoritesResponse, summary="Remove a favourite team")
def remove_team(team_id: int, user: VerifiedUser, users: Users, data: Repo) -> dict:
    return svc.set_favorite(users, data, user, "team", team_id, add=False)


@router.put("/me/favorites/players/{player_id}", response_model=FavoritesResponse, summary="Add a favourite player")
def add_player(player_id: int, user: VerifiedUser, users: Users, data: Repo) -> dict:
    return svc.set_favorite(users, data, user, "player", player_id, add=True)


@router.delete("/me/favorites/players/{player_id}", response_model=FavoritesResponse, summary="Remove a favourite player")
def remove_player(player_id: int, user: VerifiedUser, users: Users, data: Repo) -> dict:
    return svc.set_favorite(users, data, user, "player", player_id, add=False)


@router.get("/me/comparisons", response_model=SavedComparisonList, summary="Your saved comparisons")
def list_comparisons(user: VerifiedUser, users: Users, data: Repo) -> dict:
    return svc.list_comparisons(users, data, user)


@router.post("/me/comparisons", response_model=SavedComparison, status_code=201, summary="Save a comparison")
def create_comparison(body: ComparisonCreate, user: VerifiedUser, users: Users, data: Repo) -> dict:
    return svc.create_comparison(users, data, user, body.name, body.season, body.player_ids)


@router.get("/me/comparisons/{comparison_id}", response_model=SavedComparison, summary="One saved comparison")
def get_comparison(comparison_id: ComparisonId, user: VerifiedUser, users: Users, data: Repo) -> dict:
    return svc.get_comparison(users, data, user, comparison_id)


@router.delete("/me/comparisons/{comparison_id}", status_code=204, summary="Delete a saved comparison")
def delete_comparison(comparison_id: ComparisonId, user: VerifiedUser, users: Users) -> Response:
    svc.delete_comparison(users, user, comparison_id)
    return Response(status_code=204)


@router.get("/me/insights", response_model=PersonalInsights, summary="Insights for your favourite teams and players")
def my_insights(user: VerifiedUser, users: Users, data: Repo, season: Season) -> dict:
    return svc.personal_insights(users, data, user, season)
