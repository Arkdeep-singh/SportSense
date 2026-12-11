import { Sparkles, Star } from 'lucide-react'
import { Link } from 'react-router-dom'
import { account } from '../api/account'
import { useAuth } from '../auth/AuthContext'
import { useApi } from '../hooks/useApi'
import { TeamChip } from './ui/primitives'

/** Dashboard strip: the signed-in user's followed teams/players (from the API), or a sign-in prompt. */
export function YourFavorites() {
  const { status, user, profile } = useAuth()
  const verified = status === 'signedIn' && Boolean(user?.emailVerified)
  const key = verified && profile ? `dashfav:${user!.uid}:${profile.favorite_team_ids.join(',')}:${profile.favorite_player_ids.join(',')}` : null
  const fav = useApi(key, account.favorites)
  if (status === 'disabled' || status === 'loading') return null

  if (status === 'signedOut') {
    return (
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink-700/70 bg-ink-850 px-5 py-3 text-sm">
        <span className="flex items-center gap-2 text-ink-200"><Star size={16} className="text-ball-400" /> Follow teams and players to get a personalised insights feed.</span>
        <span className="flex gap-2">
          <Link to="/register" className="rounded-lg bg-cta px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-cta-hover">Create account</Link>
          <Link to="/login" className="rounded-lg border border-ink-700 px-3 py-1.5 text-xs font-medium text-ink-200 hover:border-ball-500">Sign in</Link>
        </span>
      </div>
    )
  }
  if (!verified) {
    return (
      <div className="mb-6 rounded-2xl border border-ball-500/30 bg-ball-500/[0.07] px-5 py-3 text-sm text-ink-200">
        Verify your email to start following teams and players. <Link to="/verify-email" className="font-medium text-ball-300 hover:underline">Verify now</Link>
      </div>
    )
  }
  const f = fav.data
  if (!f || (f.teams.length === 0 && f.players.length === 0)) {
    return (
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink-700/70 bg-ink-850 px-5 py-3 text-sm text-ink-200">
        <span className="flex items-center gap-2"><Star size={16} className="text-ball-400" /> You're not following anyone yet. Use “Follow” on any player or team page.</span>
      </div>
    )
  }
  return (
    <div className="mb-6 rounded-2xl border border-ink-700/70 bg-ink-850 px-5 py-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink-50"><Star size={15} className="fill-ball-400 text-ball-400" /> Following</p>
        <Link to="/for-you" className="inline-flex items-center gap-1.5 text-xs font-medium text-ball-300 hover:underline"><Sparkles size={13} /> Your insights feed</Link>
      </div>
      <div className="flex flex-wrap gap-2">
        {f.teams.map((t) => (
          <Link key={`t${t.team_id}`} to={`/teams/${t.team_id}`} className="inline-flex items-center gap-2 rounded-full border border-ink-700 bg-ink-800 py-1 pl-1 pr-3 text-xs text-ink-50 hover:border-ball-500">
            <TeamChip abbr={t.abbreviation} /> {t.name}
          </Link>
        ))}
        {f.players.map((p) => (
          <Link key={`p${p.player_id}`} to={`/players/${p.player_id}`} className="inline-flex items-center gap-2 rounded-full border border-ink-700 bg-ink-800 py-1 pl-1 pr-3 text-xs text-ink-50 hover:border-ball-500">
            <TeamChip abbr={p.last_team} /> {p.name}
          </Link>
        ))}
      </div>
    </div>
  )
}
