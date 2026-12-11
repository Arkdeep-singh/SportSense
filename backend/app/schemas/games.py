from pydantic import BaseModel, Field

from .common import BoxStats, ShootingStats


class GameTeamScore(BaseModel):
    team_id: int
    abbreviation: str
    pts: int
    wl: str


class GameListItem(BaseModel):
    game_id: str
    date: str
    neutral_site: bool
    home: GameTeamScore
    away: GameTeamScore
    winner_team_id: int
    margin: int


class GameTeam(GameTeamScore):
    box: ShootingStats


class GamePlayerLine(BoxStats):
    player_id: int
    name: str
    team_id: int


class StatComparison(BaseModel):
    stat: str
    home: float | None
    away: float | None
    diff: float | None = Field(description="home - away")


class GameFourFactors(BaseModel):
    efg_pct: float | None
    tov_pct: float | None
    oreb_pct: float | None
    ft_rate: float | None


class TopPerformer(BaseModel):
    player_id: int
    name: str
    team_id: int
    game_score: float
    pts: float | None
    reb: float | None
    ast: float | None


class PeriodShooting(BaseModel):
    period: int = Field(description="1-4 quarters, 5+ overtime periods")
    fga: int
    fgm: int
    fg3a: int
    fg3m: int
    fg_pct: float | None
    fg_points: int = Field(description="Points from field goals only (2*FGM + 3PM)")


class GamePeriods(BaseModel):
    available: bool
    matches_box_score: bool | None
    note: str
    home: list[PeriodShooting]
    away: list[PeriodShooting]


class GameDetail(BaseModel):
    game_id: str
    season: str
    date: str
    neutral_site: bool
    home: GameTeam
    away: GameTeam
    winner_team_id: int
    margin: int
    players: list[GamePlayerLine]
    comparison: list[StatComparison]
    four_factors: dict[str, GameFourFactors]
    top_performers: list[TopPerformer]
    periods: GamePeriods
    formulas: dict[str, str]
