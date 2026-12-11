from pydantic import BaseModel, Field

from .common import ShootingStats
from .players import PlayerListItem


class Team(BaseModel):
    team_id: int
    abbreviation: str
    name: str
    nickname: str
    city: str
    state: str | None = None
    year_founded: int | None = None
    conference: str | None = None
    division: str | None = None


class TeamRecord(BaseModel):
    wins: int
    losses: int
    win_pct: float
    home: str | None = None
    road: str | None = None
    last10: str | None = None
    streak: str | None = None
    conference_rank: int | None = None
    division_rank: int | None = None
    league_rank: int | None = None
    conference_games_back: float | None = None


class TeamAdvanced(BaseModel):
    off_rating: float | None = None
    def_rating: float | None = None
    net_rating: float | None = None
    ast_pct: float | None = None
    ast_to: float | None = None
    ast_ratio: float | None = None
    oreb_pct: float | None = None
    dreb_pct: float | None = None
    reb_pct: float | None = None
    tov_pct: float | None = Field(None, description="0-100 scale, as published by NBA Stats")
    efg_pct: float | None = None
    ts_pct: float | None = None
    pace: float | None = None
    pie: float | None = None
    poss: float | None = None


class FourFactors(BaseModel):
    efg_pct: float | None = None
    fta_rate: float | None = None
    tov_pct: float | None = Field(None, description="0-1 scale")
    oreb_pct: float | None = None
    opp_efg_pct: float | None = None
    opp_fta_rate: float | None = None
    opp_tov_pct: float | None = None
    opp_oreb_pct: float | None = None


class TeamSeason(BaseModel):
    team_id: int
    season: str
    abbreviation: str | None
    name: str
    conference: str | None
    division: str | None
    record: TeamRecord
    per_game: ShootingStats | None
    opp_pts_per_game: float | None
    advanced: TeamAdvanced | None
    four_factors: FourFactors | None


class TeamProfile(BaseModel):
    team: Team
    season: TeamSeason
    roster: list[PlayerListItem] = Field(description="Players whose last team this season was this team")


class StandingRow(BaseModel):
    conference_rank: int | None
    team_id: int
    abbreviation: str | None
    name: str
    wins: int
    losses: int
    win_pct: float
    games_back: float | None
    home: str | None
    road: str | None
    last10: str | None
    streak: str | None
    pts: float | None
    opp_pts: float | None
    net_rating: float | None


class Standings(BaseModel):
    season: str
    east: list[StandingRow]
    west: list[StandingRow]


class RankedMetric(BaseModel):
    value: float | None
    rank: int | None = Field(description="1 = best in the league for this metric")
    league_avg: float | None
    higher_is_better: bool


class TeamSplitStats(BaseModel):
    team_id: int
    season: str
    side: str = Field(description="offense or defense")
    metrics: dict[str, RankedMetric]


class TeamGame(BaseModel):
    game_id: str
    date: str
    opponent_id: int
    opponent: str
    home: bool | None = Field(description="null for neutral-site games")
    neutral_site: bool
    wl: str
    pts: int
    opp_pts: int
    margin: int
