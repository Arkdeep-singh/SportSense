from pydantic import BaseModel, Field


class ShotTotals(BaseModel):
    fga: int
    fgm: int
    fg_pct: float | None
    fg2a: int
    fg2m: int
    fg2_pct: float | None
    fg3a: int
    fg3m: int
    fg3_pct: float | None
    efg_pct: float | None
    avg_distance_ft: float | None
    grid_excluded_fga: int


class ZoneBasic(BaseModel):
    zone: str
    fga: int
    fgm: int
    fg_pct: float | None
    freq: float
    league_fg_pct: float | None
    league_freq: float | None


class ZoneDetail(BaseModel):
    basic: str
    area: str
    range: str
    fga: int
    fgm: int
    fg_pct: float | None
    freq: float
    league_fg_pct: float | None


class DistanceBin(BaseModel):
    ft: int = Field(description="Lower bound of a 2-ft bin; 40 = 40+ ft")
    fga: int
    fgm: int


class GridCell(BaseModel):
    x: int = Field(description="Cell centre, tenths of a foot from the hoop (left/right)")
    y: int = Field(description="Cell centre, tenths of a foot from the hoop (toward half court)")
    a: int = Field(description="attempts")
    m: int = Field(description="makes")


class ActionType(BaseModel):
    action: str
    fga: int
    fgm: int
    fg_pct: float | None


class ShotProfile(BaseModel):
    entity_type: str
    entity_id: int | None
    name: str
    season: str
    teams: list[str] | None = None
    totals: ShotTotals
    zones_basic: list[ZoneBasic]
    zones: list[ZoneDetail]
    distance: list[DistanceBin]
    grid: list[GridCell]
    grid_cell_ft: float
    action_types: list[ActionType]


class ZoneComparison(BaseModel):
    zone: str
    fga: int
    fgm: int
    fg_pct: float | None
    freq: float
    league_fg_pct: float | None
    league_freq: float | None
    fg_pct_diff: float | None = Field(description="fg_pct - league_fg_pct")
    freq_diff: float | None = Field(description="freq - league_freq")
    points_per_shot: float | None
    league_points_per_shot: float | None


class ZonesResponse(BaseModel):
    entity_type: str
    entity_id: int | None
    name: str
    season: str
    total_fga: int
    zones: list[ZoneComparison]


class DistanceComparison(BaseModel):
    ft: int
    label: str
    fga: int
    fgm: int
    fg_pct: float | None
    freq: float
    league_fg_pct: float | None
    league_freq: float | None


class DistanceResponse(BaseModel):
    entity_type: str
    entity_id: int | None
    name: str
    season: str
    avg_distance_ft: float | None
    bins: list[DistanceComparison]
