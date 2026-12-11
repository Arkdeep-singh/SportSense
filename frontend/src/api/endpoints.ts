import type {
  CompareResponse, DashboardSummary, DatasetMeta, DistanceResponse, GameDetail, GameListItem, InsightsResponse,
  LeaderBoard, MLStatus, PublicOverview, NextGamePrediction, Page, PredictionHistory, PlayerAdvancedResponse, PlayerGameLog, PlayerListItem, PlayerProfile,
  PlayerSearchResult, PlayerSeason, PlayerTrend, SeasonsResponse, ShotProfile, Standings, Team,
  TeamGame, TeamProfile, TeamSplitStats, ZonesResponse,
} from '../types/api'
import { apiGet } from './client'

export type ShotEntity = 'players' | 'teams' | 'league'

export interface PlayerListParams {
  season: string; team?: string; position?: string; q?: string; min_gp?: number
  sort?: string; order?: 'asc' | 'desc'; page?: number; page_size?: number
}

export const api = {
  seasons: () => apiGet<SeasonsResponse>('/seasons'),
  /** Public landing-page summary; every other analytics endpoint requires sign-in. */
  publicOverview: () => apiGet<PublicOverview>('/public/overview'),
  dataset: () => apiGet<DatasetMeta>('/meta/dataset'),

  dashboard: (season: string, limit = 10) => apiGet<DashboardSummary>('/dashboard/summary', { season, limit }),
  leaders: (season: string, stat: string, limit = 10) => apiGet<LeaderBoard>('/dashboard/leaders', { season, stat, limit }),

  players: (p: PlayerListParams) => apiGet<Page<PlayerListItem>>('/players', { ...p }),
  searchPlayers: (q: string, limit = 8) => apiGet<PlayerSearchResult[]>('/players/search', { q, limit }),
  player: (id: number) => apiGet<PlayerProfile>(`/players/${id}`),
  playerSeason: (id: number, season: string) => apiGet<PlayerSeason>(`/players/${id}/season`, { season }),
  playerGamelog: (id: number, season: string) => apiGet<PlayerGameLog>(`/players/${id}/gamelog`, { season }),
  playerTrend: (id: number, season: string, stat: string, window: number) =>
    apiGet<PlayerTrend>(`/players/${id}/trends`, { season, stat, window }),
  playerAdvanced: (id: number, season: string) => apiGet<PlayerAdvancedResponse>(`/players/${id}/advanced`, { season }),

  teams: () => apiGet<Team[]>('/teams'),
  standings: (season: string) => apiGet<Standings>('/teams/standings', { season }),
  team: (id: number, season: string) => apiGet<TeamProfile>(`/teams/${id}`, { season }),
  teamSplit: (id: number, season: string, side: 'offense' | 'defense') =>
    apiGet<TeamSplitStats>(`/teams/${id}/${side}`, { season }),
  teamGames: (id: number, season: string, p: { page?: number; page_size?: number; result?: string; venue?: string; order?: string } = {}) =>
    apiGet<Page<TeamGame>>(`/teams/${id}/games`, { season, ...p }),

  games: (season: string, p: { team?: string; date_from?: string; date_to?: string; page?: number; page_size?: number; order?: string } = {}) =>
    apiGet<Page<GameListItem>>('/games', { season, ...p }),
  game: (id: string) => apiGet<GameDetail>(`/games/${id}`),

  compare: (season: string, ids: number[]) => apiGet<CompareResponse>('/compare/players', { season, ids: ids.join(',') }),

  shots: (entity: ShotEntity, id: number | null, season: string) =>
    apiGet<ShotProfile>(entity === 'league' ? '/shots/league' : `/shots/${entity}/${id}`, { season }),
  shotZones: (entity: ShotEntity, id: number | null, season: string) =>
    apiGet<ZonesResponse>(entity === 'league' ? '/shots/league/zones' : `/shots/${entity}/${id}/zones`, { season }),
  shotDistance: (entity: ShotEntity, id: number | null, season: string) =>
    apiGet<DistanceResponse>(entity === 'league' ? '/shots/league/distance' : `/shots/${entity}/${id}/distance`, { season }),

  playerInsights: (id: number, season: string) => apiGet<InsightsResponse>(`/insights/players/${id}`, { season }),
  teamInsights: (id: number, season: string) => apiGet<InsightsResponse>(`/insights/teams/${id}`, { season }),
  leagueInsights: (season: string) => apiGet<InsightsResponse>('/insights/league', { season }),

  mlModels: () => apiGet<MLStatus>('/ml/models'),
  predictionHistory: (playerId: number, season: string) =>
    apiGet<PredictionHistory>(`/ml/predictions/${playerId}`, { season }),
  nextGame: (playerId: number, opponent: string, venue: string, restDays: number) =>
    apiGet<NextGamePrediction>(`/ml/predictions/${playerId}/next`, { opponent, venue, rest_days: restDays }),
}
