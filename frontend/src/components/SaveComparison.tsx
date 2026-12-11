import { Bookmark, Check } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { account } from '../api/account'
import { useAuth } from '../auth/AuthContext'
import { authMessage } from '../auth/errors'
import { cx } from './ui/primitives'

/** Saves the current comparison to users/{uid}/saved_comparisons via the API. */
export function SaveComparison({ season, playerIds, defaultName }: { season: string; playerIds: number[]; defaultName: string }) {
  const { status, user } = useAuth()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(defaultName)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (status === 'disabled') return null
  const next = encodeURIComponent(location.pathname + location.search)
  const base = 'inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium'

  if (status !== 'signedIn' || !user) {
    return <Link to={`/login?next=${next}`} className={cx(base, 'border border-ink-700 text-ink-200 hover:border-ball-500 hover:text-ball-300')}><Bookmark size={14} /> Sign in to save</Link>
  }
  if (!user.emailVerified) {
    return <Link to={`/verify-email?next=${next}`} className={cx(base, 'border border-ink-700 text-ink-200 hover:border-ball-500')}><Bookmark size={14} /> Verify email to save</Link>
  }
  if (saved) {
    return <Link to="/account/comparisons" className={cx(base, 'border border-good/40 text-good')}><Check size={14} /> Saved as “{saved}”</Link>
  }
  if (!open) {
    return <button onClick={() => { setName(defaultName); setOpen(true) }} className={cx(base, 'bg-cta font-semibold text-white hover:bg-cta-hover')}><Bookmark size={14} /> Save comparison</button>
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const c = await account.saveComparison(name.trim(), season, playerIds)
      setSaved(c.name)
      setOpen(false)
    } catch (err) {
      setError(authMessage(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} aria-label="Comparison name"
        className="h-9 w-56 rounded-lg border border-ink-700 bg-ink-800 px-2.5 text-sm text-ink-50 outline-none focus:border-ball-500" />
      <button type="submit" disabled={busy || !name.trim()} className={cx(base, 'bg-cta font-semibold text-white hover:bg-cta-hover disabled:opacity-60')}>{busy ? 'Saving…' : 'Save'}</button>
      <button type="button" onClick={() => setOpen(false)} className={cx(base, 'border border-ink-700 text-ink-200')}>Cancel</button>
      {error && <span role="alert" className="w-full text-xs text-bad">{error}</span>}
    </form>
  )
}
