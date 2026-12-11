"""Schemas for authenticated user endpoints. Request bodies forbid unknown fields, so a client can
never smuggle in a uid, email or verification flag."""

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from .analytics import Insight

DisplayName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50, pattern=r"^[^\x00-\x1f\x7f<>]+$")]
SeasonStr = Annotated[str, StringConstraints(pattern=r"^\d{4}-\d{2}$")]


class StrictBody(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SessionRequest(StrictBody):
    display_name: DisplayName | None = Field(None, description="Used only when the profile is first created")


class ProfileUpdate(StrictBody):
    display_name: DisplayName | None = None
    default_season: SeasonStr | None = None


class UserProfile(BaseModel):
    uid: str
    email: str | None
    display_name: str | None
    email_verified: bool
    favorite_team_ids: list[int]
    favorite_player_ids: list[int]
    default_season: str | None
    created_at: datetime | None = None
    updated_at: datetime | None = None
    last_login_at: datetime | None = None


class FavoriteTeam(BaseModel):
    team_id: int
    abbreviation: str
    name: str


class FavoritePlayer(BaseModel):
    player_id: int
    name: str
    position: str | None
    last_team: str | None


class FavoritesResponse(BaseModel):
    team_ids: list[int]
    player_ids: list[int]
    teams: list[FavoriteTeam]
    players: list[FavoritePlayer]
    limits: dict[str, int]


class ComparisonCreate(StrictBody):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80, pattern=r"^[^\x00-\x1f\x7f<>]+$")]
    season: SeasonStr
    player_ids: Annotated[list[int], Field(min_length=2, max_length=5)]


class ComparisonPlayer(BaseModel):
    player_id: int
    name: str


class SavedComparison(BaseModel):
    id: str
    name: str
    season: str
    player_ids: list[int]
    players: list[ComparisonPlayer]
    created_at: datetime | None = None


class SavedComparisonList(BaseModel):
    items: list[SavedComparison]
    total: int
    limit: int


class RevokeResponse(BaseModel):
    revoked: bool
    message: str


class DeleteResponse(BaseModel):
    deleted: bool
    documents_deleted: int


class InsightGroup(BaseModel):
    entity_type: str
    entity_id: int
    name: str
    insights: list[Insight]
    unavailable_reason: str | None = None


class PersonalInsights(BaseModel):
    season: str
    groups: list[InsightGroup]
    method: str
