import { Star } from 'lucide-react'
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { account } from '../api/account'
import { useAuth } from '../auth/AuthContext'
import { authMessage } from '../auth/errors'
import { cx } from './ui/primitives'

/** Follow/unfollow a team or player. Signed-out users are sent to sign in; unverified users to verify. */
export function FavoriteButton({ kind, id, name }: { kind: 'team' | 'player'; id: number; name: string }) {
  const { status, user, profile, setFavoriteIds } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (status === 'disabled') return null

  const ids = kind === 'team' ? profile?.favorite_team_ids : profile?.favorite_player_ids
  const on = Boolean(ids?.includes(id))
  const next = encodeURIComponent(location.pathname + location.search)

  const click = async () => {
    if (status !== 'signedIn' || !user) return navigate(`/login?next=${next}`)
    if (!user.emailVerified) return navigate(`/verify-email?next=${next}`)
    setBusy(true)
    setError(null)
    try {
      const fav = await account.setFavorite(kind === 'team' ? 'teams' : 'players', id, !on)
      setFavoriteIds(fav.team_ids, fav.player_ids)
    } catch (e) {
      setError(authMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <span className="inline-flex flex-col items-end">
      <button onClick={click} disabled={busy || status === 'loading'} aria-pressed={on}
        aria-label={on ? `Unfollow ${name}` : `Follow ${name}`}
        className={cx('inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-60',
          on ? 'border-ball-500/60 bg-ball-500/15 text-ball-300 hover:bg-ball-500/25' : 'border-ink-700 text-ink-200 hover:border-ball-500 hover:text-ball-300')}>
        <Star size={14} className={on ? 'fill-ball-400 text-ball-400' : ''} />
        {on ? 'Following' : 'Follow'}
      </button>
      {error && <span role="alert" className="mt-1 text-[11px] text-bad">{error}</span>}
    </span>
  )
}
