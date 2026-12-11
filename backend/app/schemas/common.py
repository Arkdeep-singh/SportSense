from typing import Any, Generic, TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


class ErrorBody(BaseModel):
    code: str = Field(examples=["not_found"])
    message: str
    details: Any | None = None


class ErrorResponse(BaseModel):
    error: ErrorBody


ERROR_RESPONSES: dict[int | str, dict] = {
    404: {"model": ErrorResponse, "description": "Resource or season not found"},
    422: {"model": ErrorResponse, "description": "Invalid parameters"},
    503: {"model": ErrorResponse, "description": "Database unavailable (outage, quota or credentials)"},
}

# Added to every analytics route: the API requires a signed-in account (Firebase ID token).
SIGNED_IN_RESPONSES: dict[int | str, dict] = {
    401: {"model": ErrorResponse, "description": "Not signed in: missing, invalid, expired or revoked ID token"},
}


class Page(BaseModel, Generic[T]):
    items: list[T]
    page: int
    page_size: int
    total: int
    total_pages: int


class BoxStats(BaseModel):
    """Box-score counting stats (per game, totals or a single game depending on context)."""
    min: float | None = None
    pts: float | None = None
    reb: float | None = None
    oreb: float | None = None
    dreb: float | None = None
    ast: float | None = None
    stl: float | None = None
    blk: float | None = None
    tov: float | None = None
    pf: float | None = None
    fgm: float | None = None
    fga: float | None = None
    fg3m: float | None = None
    fg3a: float | None = None
    ftm: float | None = None
    fta: float | None = None
    plus_minus: float | None = None


class ShootingStats(BoxStats):
    """Box stats plus shooting percentages (0-1 scale; null when there were no attempts)."""
    fg_pct: float | None = None
    fg3_pct: float | None = None
    ft_pct: float | None = None


class Totals(BoxStats):
    dd2: int | None = None
    td3: int | None = None


class PercentileValue(BaseModel):
    value: float | None
    percentile: float | None = Field(description="0-100, share of the qualified pool this player is better than")
    league_avg: float | None = Field(description="Mean of the qualified pool")
    higher_is_better: bool


class PoolInfo(BaseModel):
    definition: str
    size: int
