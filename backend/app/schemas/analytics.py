"""Schemas for dashboard, comparison, insights, ML and metadata endpoints."""

from typing import Any, Literal

from pydantic import BaseModel, Field

from .common import PercentileValue, PoolInfo, ShootingStats
from .players import PlayerAdvanced
from .teams import Standings


# ---------------------------------------------------------------- dashboard
class Leader(BaseModel):
    rank: int
    player_id: int
    name: str
    team: str
    gp: int
    value: float


class LeaderBoard(BaseModel):
    season: str
    stat: str
    qualification: str
    leaders: list[Leader]


class LeagueAverages(BaseModel):
    season: str
    method: str
    teams: int
    games: int
    per_team_game: dict[str, float | None]
    advanced: dict[str, float | None]
    avg_total_points: float | None
    home_win_pct: float | None = Field(description="Excludes neutral-site games")
    neutral_site_games: int


class LeagueSummary(BaseModel):
    games: int
    teams: int
    players: int
    total_points: int
    best_record: dict[str, Any]
    best_net_rating: dict[str, Any]


class DashboardSummary(BaseModel):
    season: str
    available_seasons: list[str]
    summary: LeagueSummary
    averages: LeagueAverages
    leaders: dict[str, LeaderBoard]
    standings: Standings


# ---------------------------------------------------------------- comparison
class ComparePlayer(BaseModel):
    player_id: int
    name: str
    team: str
    position: str | None
    gp: int
    qualified: bool
    per_game: ShootingStats | None
    advanced: PlayerAdvanced | None
    percentiles: dict[str, PercentileValue]


class CompareResponse(BaseModel):
    season: str
    pool: PoolInfo
    players: list[ComparePlayer]
    leaders: dict[str, list[int]] = Field(description="metric -> player_id(s) with the best value")


# ---------------------------------------------------------------- insights
class Insight(BaseModel):
    id: str
    category: str
    title: str
    statement: str
    direction: Literal["positive", "negative", "neutral"]
    metric: str
    value: float | None
    reference_value: float | None
    reference_label: str
    evidence: dict[str, Any]


class InsightsResponse(BaseModel):
    entity_type: Literal["player", "team", "league"]
    entity_id: int | None
    name: str
    season: str
    method: str
    insights: list[Insight]


# ---------------------------------------------------------------- ML
class ModelInfo(BaseModel):
    model_config = {"extra": "allow", "protected_namespaces": ()}
    model_id: str
    target: str
    algorithm: str
    trained_at: str
    metrics: dict[str, Any]
    baseline_metrics: dict[str, Any]


class MLStatus(BaseModel):
    models_available: int
    status: Literal["not_trained", "ready"]
    message: str
    models: list[ModelInfo]


class Prediction(BaseModel):
    model_config = {"extra": "allow", "protected_namespaces": ()}
    player_id: int
    model_id: str


class TargetPrediction(BaseModel):
    model_config = {"protected_namespaces": ()}
    value: float
    low: float
    high: float
    interval_level: float
    model_id: str
    algorithm: str
    baselines: dict[str, float | None]


class Contribution(BaseModel):
    feature: str
    label: str
    value: float | None
    contribution: float | None


class Explanation(BaseModel):
    method: str
    average_baseline: float | None
    top_contributions: list[Contribution]


class RecentGame(BaseModel):
    game_id: str
    date: str
    opp: str
    home: bool | None
    pts: float
    reb: float
    ast: float
    min: float | None


class NextGameResponse(BaseModel):
    player_id: int
    player_name: str
    season: str
    based_on_games_through: str
    games_in_season: int
    scenario: dict[str, Any]
    predictions: dict[str, TargetPrediction]
    explanations: dict[str, Explanation]
    recent_games: list[RecentGame]
    caveat: str


# ---------------------------------------------------------------- meta
class SeasonsResponse(BaseModel):
    seasons: list[str]
    default_season: str
    season_type: str


class CacheStats(BaseModel):
    firestore_document_reads: int
    cache: dict[str, Any]


class PublicDataset(BaseModel):
    league: str
    season_type: str
    seasons: list[str]
    games: int | None
    players: int | None
    teams: int | None
    shots_charted: int | None


class PublicModel(BaseModel):
    target: str
    target_label: str
    mae: float
    mae_improvement_vs_best_baseline_pct: float


class PublicModels(BaseModel):
    status: str
    message: str
    models: list[PublicModel]
    train_seasons: list[str]
    test_season: str | None


class PublicOverview(BaseModel):
    """Landing-page teaser. Deliberately small: no per-player detail beyond the five scoring leaders."""
    dataset: PublicDataset
    scoring_leaders: LeaderBoard
    models: PublicModels
