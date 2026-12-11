import type { Insight } from '../types/api'
import { authed } from './authed'

export interface UserProfile {
  uid: string
  email: string | null
  display_name: string | null
  email_verified: boolean
  favorite_team_ids: number[]
  favorite_player_ids: number[]
  default_season: string | null
  created_at: string | null
  updated_at: string | null
  last_login_at: string | null
}

export interface Favorites {
  team_ids: number[]
  player_ids: number[]
  teams: { team_id: number; abbreviation: string; name: string }[]
  players: { player_id: number; name: string; position: string | null; last_team: string | null }[]
  limits: { teams: number; players: number }
}

export interface SavedComparison {
  id: string
  name: string
  season: string
  player_ids: number[]
  players: { player_id: number; name: string }[]
  created_at: string | null
}

export interface PersonalInsights {
  season: string
  method: string
  groups: { entity_type: 'team' | 'player'; entity_id: number; name: string; insights: Insight[]; unavailable_reason: string | null }[]
}

export const account = {
  session: (displayName?: string) => authed<UserProfile>('POST', '/auth/session', displayName ? { display_name: displayName } : {}),
  me: () => authed<UserProfile>('GET', '/me'),
  update: (patch: { display_name?: string; default_season?: string }) => authed<UserProfile>('PATCH', '/me', patch),
  remove: () => authed<{ deleted: boolean; documents_deleted: number }>('DELETE', '/me'),
  revokeSessions: () => authed<{ revoked: boolean; message: string }>('POST', '/me/revoke-sessions'),

  favorites: () => authed<Favorites>('GET', '/me/favorites'),
  setFavorite: (kind: 'teams' | 'players', id: number, on: boolean) =>
    authed<Favorites>(on ? 'PUT' : 'DELETE', `/me/favorites/${kind}/${id}`),

  comparisons: () => authed<{ items: SavedComparison[]; total: number; limit: number }>('GET', '/me/comparisons'),
  saveComparison: (name: string, season: string, playerIds: number[]) =>
    authed<SavedComparison>('POST', '/me/comparisons', { name, season, player_ids: playerIds }),
  deleteComparison: (id: string) => authed<void>('DELETE', `/me/comparisons/${id}`),

  insights: (season: string) => authed<PersonalInsights>('GET', '/me/insights', undefined, { season }),
}
