/**
 * Response types mirroring the FastAPI Pydantic schemas (backend/app/schemas/*).
 * Percentages are 0-1 unless noted; null means "not available" (e.g. zero attempts).
 */

export type Num = number | null

export interface Page<T> {
  items: T[]
  page: number
  page_size: number
  total: number
  total_pages: number
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown }
}

// ---------------------------------------------------------------- common stat blocks
export interface BoxStats {
  min: Num; pts: Num; reb: Num; oreb: Num; dreb: Num; ast: Num; stl: Num; blk: Num; tov: Num; pf: Num
  fgm: Num; fga: Num; fg3m: Num; fg3a: Num; ftm: Num; fta: Num; plus_minus: Num
}
export interface ShootingStats extends BoxStats { fg_pct: Num; fg3_pct: Num; ft_pct: Num }
export interface Totals extends BoxStats { dd2: number | null; td3: number | null }

export interface PercentileValue {
  value: Num
  percentile: Num
  league_avg: Num
  higher_is_better: boolean
}
export interface PoolInfo { definition: string; size: number }

// ---------------------------------------------------------------- meta
export interface SeasonsResponse { seasons: string[]; default_season: string; season_type: string }

export interface DatasetMeta {
  name: string
  pipeline_version: string
  generated_at: string
  seasons: string[]
  season_type: string
  league: string
  sources: {
    name: string; url: string; owner: string; terms: string
    endpoints: { endpoint: string; requests: number; rows: number; first_pulled_at: string; last_pulled_at: string }[]
  }[]
  collection_counts: Record<string, number>
  validation: { ok: boolean; errors: number; warnings: string[] }
  limitations: string[]
}

// ---------------------------------------------------------------- players
export interface PlayerAdvanced {
  off_rating: Num; def_rating: Num; net_rating: Num; ast_pct: Num; ast_to: Num; ast_ratio: Num
  oreb_pct: Num; dreb_pct: Num; reb_pct: Num; tov_pct: Num; efg_pct: Num; ts_pct: Num; usg_pct: Num
  pace: Num; pie: Num; poss: Num
}

export interface PlayerProfile {
  player_id: number; name: string; first_name: string | null; last_name: string | null; slug: string | null
  position: string | null; height: string | null; height_in: number | null; weight_lb: number | null
  jersey: string | null; college: string | null; country: string | null
  draft_year: number | null; draft_round: number | null; draft_number: number | null
  from_year: number | null; to_year: number | null; last_team_id: number | null; last_team: string | null
  seasons: string[]; profile_complete: boolean
}

export interface PlayerListItem {
  player_id: number; name: string; team_id: number; team: string; teams: string[]; position: string | null
  age: Num; gp: number; min: Num; pts: Num; reb: Num; ast: Num; stl: Num; blk: Num; tov: Num
  fg_pct: Num; fg3_pct: Num; ft_pct: Num; ts_pct: Num; usg_pct: Num
}

export interface PlayerSearchResult {
  player_id: number; name: string; position: string | null; last_team_id: number | null
  last_team: string | null; seasons: string[]
}

export interface PlayerSeason {
  player_id: number; season: string; player_name: string; team_id: number; team_abbreviation: string
  teams: string[]; age: Num; gp: number; w: number; l: number
  totals: Totals; per_game: ShootingStats | null; advanced: PlayerAdvanced | null
  totals_fg_pct: Num; totals_fg3_pct: Num; totals_ft_pct: Num
}

export interface GameLogEntry extends BoxStats {
  game_id: string; date: string; team_id: number; team: string; opp: string; home: boolean | null; wl: string
}
export interface PlayerGameLog { player_id: number; season: string; player_name: string; gp: number; games: GameLogEntry[] }

export interface TrendPoint { game_number: number; game_id: string; date: string; opp: string; value: Num; rolling_avg: Num }
export interface PlayerTrend {
  player_id: number; season: string; stat: string; window: number; method: string
  season_avg: Num; last_window_avg: Num; points: TrendPoint[]
}

export interface PlayerAdvancedResponse {
  player_id: number; season: string; player_name: string; qualified: boolean; pool: PoolInfo
  advanced: PlayerAdvanced | null; percentiles: Record<string, PercentileValue>
}

// ---------------------------------------------------------------- teams
export interface Team {
  team_id: number; abbreviation: string; name: string; nickname: string; city: string
  state: string | null; year_founded: number | null; conference: string | null; division: string | null
}
export interface TeamRecord {
  wins: number; losses: number; win_pct: number; home: string | null; road: string | null
  last10: string | null; streak: string | null; conference_rank: number | null; division_rank: number | null
  league_rank: number | null; conference_games_back: Num
}
export interface TeamAdvanced {
  off_rating: Num; def_rating: Num; net_rating: Num; ast_pct: Num; ast_to: Num; ast_ratio: Num
  oreb_pct: Num; dreb_pct: Num; reb_pct: Num; tov_pct: Num; efg_pct: Num; ts_pct: Num; pace: Num; pie: Num; poss: Num
}
export interface FourFactors {
  efg_pct: Num; fta_rate: Num; tov_pct: Num; oreb_pct: Num
  opp_efg_pct: Num; opp_fta_rate: Num; opp_tov_pct: Num; opp_oreb_pct: Num
}
export interface TeamSeason {
  team_id: number; season: string; abbreviation: string | null; name: string; conference: string | null
  division: string | null; record: TeamRecord; per_game: ShootingStats | null; opp_pts_per_game: Num
  advanced: TeamAdvanced | null; four_factors: FourFactors | null
}
export interface TeamProfile { team: Team; season: TeamSeason; roster: PlayerListItem[] }

export interface StandingRow {
  conference_rank: number | null; team_id: number; abbreviation: string | null; name: string
  wins: number; losses: number; win_pct: number; games_back: Num; home: string | null; road: string | null
  last10: string | null; streak: string | null; pts: Num; opp_pts: Num; net_rating: Num
}
export interface Standings { season: string; east: StandingRow[]; west: StandingRow[] }

export interface RankedMetric { value: Num; rank: number | null; league_avg: Num; higher_is_better: boolean }
export interface TeamSplitStats { team_id: number; season: string; side: 'offense' | 'defense'; metrics: Record<string, RankedMetric> }

export interface TeamGame {
  game_id: string; date: string; opponent_id: number; opponent: string; home: boolean | null
  neutral_site: boolean; wl: string; pts: number; opp_pts: number; margin: number
}

// ---------------------------------------------------------------- games
export interface GameTeamScore { team_id: number; abbreviation: string; pts: number; wl: string }
export interface GameListItem {
  game_id: string; date: string; neutral_site: boolean; home: GameTeamScore; away: GameTeamScore
  winner_team_id: number; margin: number
}
export interface GameTeam extends GameTeamScore { box: ShootingStats }
export interface GamePlayerLine extends BoxStats { player_id: number; name: string; team_id: number }
export interface StatComparison { stat: string; home: Num; away: Num; diff: Num }
export interface GameFourFactors { efg_pct: Num; tov_pct: Num; oreb_pct: Num; ft_rate: Num }
export interface TopPerformer { player_id: number; name: string; team_id: number; game_score: number; pts: Num; reb: Num; ast: Num }
export interface PeriodShooting { period: number; fga: number; fgm: number; fg3a: number; fg3m: number; fg_pct: Num; fg_points: number }
export interface GamePeriods {
  available: boolean; matches_box_score: boolean | null; note: string; home: PeriodShooting[]; away: PeriodShooting[]
}
export interface GameDetail {
  game_id: string; season: string; date: string; neutral_site: boolean; home: GameTeam; away: GameTeam
  winner_team_id: number; margin: number; players: GamePlayerLine[]; comparison: StatComparison[]
  four_factors: Record<'home' | 'away', GameFourFactors>; top_performers: TopPerformer[]
  periods: GamePeriods; formulas: Record<string, string>
}

// ---------------------------------------------------------------- shots
export interface ShotTotals {
  fga: number; fgm: number; fg_pct: Num; fg2a: number; fg2m: number; fg2_pct: Num
  fg3a: number; fg3m: number; fg3_pct: Num; efg_pct: Num; avg_distance_ft: Num; grid_excluded_fga: number
}
export interface ZoneBasic { zone: string; fga: number; fgm: number; fg_pct: Num; freq: number; league_fg_pct: Num; league_freq: Num }
export interface GridCell { x: number; y: number; a: number; m: number }
export interface ShotProfile {
  entity_type: 'player' | 'team' | 'league'; entity_id: number | null; name: string; season: string
  teams: string[] | null; totals: ShotTotals; zones_basic: ZoneBasic[]
  zones: { basic: string; area: string; range: string; fga: number; fgm: number; fg_pct: Num; freq: number; league_fg_pct: Num }[]
  distance: { ft: number; fga: number; fgm: number }[]
  grid: GridCell[]; grid_cell_ft: number
  action_types: { action: string; fga: number; fgm: number; fg_pct: Num }[]
}
export interface ZoneComparison extends ZoneBasic {
  fg_pct_diff: Num; freq_diff: Num; points_per_shot: Num; league_points_per_shot: Num
}
export interface ZonesResponse {
  entity_type: string; entity_id: number | null; name: string; season: string; total_fga: number; zones: ZoneComparison[]
}
export interface DistanceComparison {
  ft: number; label: string; fga: number; fgm: number; fg_pct: Num; freq: number; league_fg_pct: Num; league_freq: Num
}
export interface DistanceResponse {
  entity_type: string; entity_id: number | null; name: string; season: string; avg_distance_ft: Num; bins: DistanceComparison[]
}

// ---------------------------------------------------------------- dashboard
export interface Leader { rank: number; player_id: number; name: string; team: string; gp: number; value: number }
export interface LeaderBoard { season: string; stat: string; qualification: string; leaders: Leader[] }
export interface LeagueAverages {
  season: string; method: string; teams: number; games: number
  per_team_game: Record<string, Num>; advanced: Record<string, Num>
  avg_total_points: Num; home_win_pct: Num; neutral_site_games: number
}
export interface DashboardSummary {
  season: string; available_seasons: string[]
  summary: {
    games: number; teams: number; players: number; total_points: number
    best_record: { team_id: number; abbreviation: string; wins: number; losses: number }
    best_net_rating: { team_id: number; abbreviation: string; net_rating: number }
  }
  averages: LeagueAverages
  leaders: Record<string, LeaderBoard>
  standings: Standings
}

// ---------------------------------------------------------------- comparison
export interface ComparePlayer {
  player_id: number; name: string; team: string; position: string | null; gp: number; qualified: boolean
  per_game: ShootingStats | null; advanced: PlayerAdvanced | null; percentiles: Record<string, PercentileValue>
}
export interface CompareResponse { season: string; pool: PoolInfo; players: ComparePlayer[]; leaders: Record<string, number[]> }

// ---------------------------------------------------------------- insights
export interface Insight {
  id: string; category: string; title: string; statement: string
  direction: 'positive' | 'negative' | 'neutral'; metric: string; value: Num; reference_value: Num
  reference_label: string; evidence: Record<string, unknown>
}
export interface InsightsResponse {
  entity_type: 'player' | 'team' | 'league'; entity_id: number | null; name: string; season: string
  method: string; insights: Insight[]
}

// ---------------------------------------------------------------- ML
export interface Metrics { mae: number; rmse: number; r2: number; bias: number; n: number }
export interface ModelComparisonRow {
  algorithm: string; kind: 'model' | 'baseline'; params: Record<string, unknown>
  validation: Metrics; test: Metrics; selected: boolean
}
export interface ModelInfo {
  model_id: string; target: 'pts' | 'reb' | 'ast'; target_label: string; active: boolean; algorithm: string
  kind: string; params: Record<string, unknown>; selection_rule: string; trained_at: string; run_id: string
  feature_version: string; features: string[]; train_seasons: string[]; test_season: string
  validation: { season: string; from_date: string; fraction: number }
  counts: { fit: number; validation: number; train: number; test: number; test_players: number; by_season: Record<string, number> }
  min_prior_games: number; metrics: Metrics; baseline_metrics: Record<string, Metrics>
  best_baseline: Metrics & { algorithm: string }; mae_improvement_vs_best_baseline_pct: number
  comparison: ModelComparisonRow[]
  interval: { level: number; residual_low: number; residual_high: number; test_coverage: number }
  feature_importance: { feature: string; mae_increase: number }[]
  artifact: { file: string; sha256: string; bytes: number; sklearn_version: string }
  data_snapshot: { source: string; fetched_at: string; firestore_reads: number }
}
export interface MLStatus { models_available: number; status: 'not_trained' | 'ready'; message: string; models: ModelInfo[] }

type Triple = { pts: number; reb: number; ast: number }
export interface PredictionHistory {
  player_id: number; player_name: string; season: string; kind: string; run_id: string; note: string
  model_ids: Record<string, string>; n_games: number
  summary: Record<'pts' | 'reb' | 'ast', { mae: number; mean_actual: number; mean_predicted: number }>
  games: { game_id: string; date: string; opp: string; home: boolean | null; actual: Triple; predicted: Triple }[]
}
export interface TargetPrediction {
  value: number; low: number; high: number; interval_level: number; model_id: string; algorithm: string
  baselines: { season_average: number | null; last10_average: number | null }
}
export interface NextGamePrediction {
  player_id: number; player_name: string; season: string; based_on_games_through: string; games_in_season: number
  scenario: { opponent_team_id: number; opponent: string; venue: 'home' | 'away' | 'neutral'; rest_days: number }
  predictions: Partial<Record<'pts' | 'reb' | 'ast', TargetPrediction>>
  explanations: Partial<Record<'pts' | 'reb' | 'ast', {
    method: string; average_baseline: number | null
    top_contributions: { feature: string; label: string; value: number | null; contribution: number | null }[]
  }>>
  recent_games: { game_id: string; date: string; opp: string; home: boolean | null; pts: number; reb: number; ast: number; min: number | null }[]
  caveat: string
}

/** GET /public/overview: the only analytics readable without signing in (landing-page teaser). */
export interface PublicOverview {
  dataset: {
    league: string; season_type: string; seasons: string[]
    games: number | null; players: number | null; teams: number | null; shots_charted: number | null
  }
  scoring_leaders: LeaderBoard
  models: {
    status: string; message: string
    models: { target: string; target_label: string; mae: number; mae_improvement_vs_best_baseline_pct: number }[]
    train_seasons: string[]; test_season: string | null
  }
}
