from pydantic import BaseModel, Field

from .common import BoxStats, PercentileValue, PoolInfo, ShootingStats, Totals


class PlayerAdvanced(BaseModel):
    """NBA Stats published advanced metrics. tov_pct is on a 0-100 scale (as published)."""
    off_rating: float | None = None
    def_rating: float | None = None
    net_rating: float | None = None
    ast_pct: float | None = None
    ast_to: float | None = None
    ast_ratio: float | None = None
    oreb_pct: float | None = None
    dreb_pct: float | None = None
    reb_pct: float | None = None
    tov_pct: float | None = None
    efg_pct: float | None = None
    ts_pct: float | None = None
    usg_pct: float | None = None
    pace: float | None = None
    pie: float | None = None
    poss: float | None = None


class PlayerProfile(BaseModel):
    player_id: int
    name: str
    first_name: str | None = None
    last_name: str | None = None
    slug: str | None = None
    position: str | None = None
    height: str | None = None
    height_in: int | None = None
    weight_lb: int | None = None
    jersey: str | None = None
    college: str | None = None
    country: str | None = None
    draft_year: int | None = None
    draft_round: int | None = None
    draft_number: int | None = None
    from_year: int | None = None
    to_year: int | None = None
    last_team_id: int | None = None
    last_team: str | None = None
    seasons: list[str]
    profile_complete: bool


class PlayerListItem(BaseModel):
    player_id: int
    name: str
    team_id: int
    team: str
    teams: list[str]
    position: str | None
    age: float | None
    gp: int
    min: float | None
    pts: float | None
    reb: float | None
    ast: float | None
    stl: float | None
    blk: float | None
    tov: float | None
    fg_pct: float | None
    fg3_pct: float | None
    ft_pct: float | None
    ts_pct: float | None
    usg_pct: float | None


class PlayerSearchResult(BaseModel):
    player_id: int
    name: str
    position: str | None
    last_team_id: int | None
    last_team: str | None
    seasons: list[str]


class PlayerSeason(BaseModel):
    player_id: int
    season: str
    player_name: str
    team_id: int
    team_abbreviation: str
    teams: list[str]
    age: float | None = None
    gp: int
    w: int
    l: int
    totals: Totals
    per_game: ShootingStats | None
    advanced: PlayerAdvanced | None
    totals_fg_pct: float | None = None
    totals_fg3_pct: float | None = None
    totals_ft_pct: float | None = None


class GameLogEntry(BoxStats):
    game_id: str
    date: str
    team_id: int
    team: str
    opp: str
    home: bool | None = Field(description="null for neutral-site games")
    wl: str


class PlayerGameLog(BaseModel):
    player_id: int
    season: str
    player_name: str
    gp: int
    games: list[GameLogEntry]


class TrendPoint(BaseModel):
    game_number: int
    game_id: str
    date: str
    opp: str
    value: float | None
    rolling_avg: float | None


class PlayerTrend(BaseModel):
    player_id: int
    season: str
    stat: str
    window: int
    method: str
    season_avg: float | None
    last_window_avg: float | None
    points: list[TrendPoint]


class PlayerAdvancedResponse(BaseModel):
    player_id: int
    season: str
    player_name: str
    qualified: bool = Field(description="Whether the player is inside the percentile pool")
    pool: PoolInfo
    advanced: PlayerAdvanced | None
    percentiles: dict[str, PercentileValue]
