import { BadgeCheck, LogOut, MailWarning, ShieldAlert, Star, Trash2, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { account } from '../../api/account'
import { api } from '../../api/endpoints'
import { useAuth } from '../../auth/AuthContext'
import { authMessage } from '../../auth/errors'
import { PlayerSearch } from '../../components/PlayerSearch'
import { Async, Badge, Card, cx, EmptyState, PageHeader, Select, Spinner, TeamChip } from '../../components/ui/primitives'
import { useSeason } from '../../context/SeasonContext'
import { useApi } from '../../hooks/useApi'
import { date } from '../../lib/format'
import { Alert, Field } from '../auth/AuthLayout'

const btn = 'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3.5 text-sm font-medium disabled:opacity-60'

function ProfileCard() {
  const { profile, user, updateAccount, profileError } = useAuth()
  const { seasons } = useSeason()
  const [name, setName] = useState(profile?.display_name ?? '')
  const [season, setSeason] = useState(profile?.default_season ?? '')
  const [msg, setMsg] = useState<{ tone: 'error' | 'success'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  if (!profile) return <Card title="Profile">{profileError ? <Alert tone="error">{profileError}</Alert> : <Spinner label="Loading profile" />}</Card>
  const dirty = name.trim() !== (profile.display_name ?? '') || season !== (profile.default_season ?? '')

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    try {
      await updateAccount({
        ...(name.trim() !== profile.display_name ? { display_name: name.trim() } : {}),
        ...(season && season !== profile.default_season ? { default_season: season } : {}),
      })
      setMsg({ tone: 'success', text: 'Profile saved.' })
    } catch (err) {
      setMsg({ tone: 'error', text: authMessage(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Profile" subtitle="Stored in your SportSense account and available on any device">
      <form onSubmit={save} className="space-y-4">
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Display name" name="display_name" maxLength={50} value={name} onChange={(e) => setName(e.target.value)} />
          <div>
            <p className="mb-1.5 text-xs font-medium text-ink-200">Email</p>
            <div className="flex h-11 items-center justify-between gap-2 rounded-xl border border-ink-800 bg-ink-900 px-3.5 text-sm text-ink-200">
              <span className="truncate">{profile.email}</span>
              {user?.emailVerified ? <Badge tone="good"><BadgeCheck size={12} /> Verified</Badge> : <Badge tone="brand"><MailWarning size={12} /> Unverified</Badge>}
            </div>
          </div>
          <Select label="Default season" value={season} onChange={setSeason}
            options={[...seasons].reverse().map((s) => ({ value: s, label: s }))} />
          <div className="text-xs text-ink-400 sm:pt-6">
            <p>Member since {profile.created_at ? date(profile.created_at) : '—'}</p>
            <p>Last sign-in {profile.last_login_at ? date(profile.last_login_at) : '—'}</p>
          </div>
        </div>
        {!user?.emailVerified && <Alert tone="info">Verify your email to unlock favourites and saved comparisons. <Link to="/verify-email" className="text-ball-300 underline">Verify now</Link></Alert>}
        <button type="submit" disabled={!dirty || busy || !name.trim()} className={cx(btn, 'bg-cta text-white hover:bg-cta-hover')}>{busy ? 'Saving…' : 'Save changes'}</button>
      </form>
    </Card>
  )
}

function FavoritesCard() {
  const { user, profile, setFavoriteIds } = useAuth()
  const verified = Boolean(user?.emailVerified)
  const key = verified ? `fav:${user!.uid}:${profile?.favorite_team_ids.join(',')}:${profile?.favorite_player_ids.join(',')}` : null
  const fav = useApi(key, account.favorites)
  const teams = useApi('teams', api.teams)
  const [error, setError] = useState<string | null>(null)

  const toggle = async (kind: 'teams' | 'players', id: number, on: boolean) => {
    setError(null)
    try {
      const f = await account.setFavorite(kind, id, on)
      setFavoriteIds(f.team_ids, f.player_ids)
    } catch (e) {
      setError(authMessage(e))
    }
  }

  if (!verified) return <Card title="Favourites"><EmptyState icon={<Star size={18} />} title="Verify your email to follow teams and players" hint={<Link to="/verify-email" className="text-ball-300">Verify email</Link>} /></Card>
  return (
    <Card title="Favourites" subtitle="Followed teams and players power your personalised feed">
      {error && <div className="mb-3"><Alert tone="error">{error}</Alert></div>}
      <Async state={fav} compact>
        {(f) => (
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-400">Teams ({f.teams.length}/{f.limits.teams})</p>
              <Select label="Add team" value="" onChange={(v) => v && void toggle('teams', Number(v), true)}
                options={[{ value: '', label: 'Choose a team…' }, ...(teams.data ?? []).filter((t) => !f.team_ids.includes(t.team_id)).map((t) => ({ value: String(t.team_id), label: t.name }))]} />
              <ul className="mt-3 space-y-1.5">
                {f.teams.map((t) => (
                  <li key={t.team_id} className="flex items-center gap-2.5 rounded-lg bg-ink-900/60 px-2.5 py-1.5">
                    <TeamChip abbr={t.abbreviation} />
                    <Link to={`/teams/${t.team_id}`} className="flex-1 truncate text-sm text-ink-50 hover:text-ball-300">{t.name}</Link>
                    <button aria-label={`Unfollow ${t.name}`} onClick={() => void toggle('teams', t.team_id, false)} className="text-ink-400 hover:text-bad"><X size={15} /></button>
                  </li>
                ))}
                {f.teams.length === 0 && <li className="text-xs text-ink-400">No teams followed yet.</li>}
              </ul>
            </div>
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-400">Players ({f.players.length}/{f.limits.players})</p>
              <PlayerSearch placeholder="Add a player…" exclude={f.player_ids} onSelect={(p) => void toggle('players', p.player_id, true)} />
              <ul className="mt-3 space-y-1.5">
                {f.players.map((p) => (
                  <li key={p.player_id} className="flex items-center gap-2.5 rounded-lg bg-ink-900/60 px-2.5 py-1.5">
                    <TeamChip abbr={p.last_team} />
                    <Link to={`/players/${p.player_id}`} className="flex-1 truncate text-sm text-ink-50 hover:text-ball-300">{p.name}</Link>
                    <button aria-label={`Unfollow ${p.name}`} onClick={() => void toggle('players', p.player_id, false)} className="text-ink-400 hover:text-bad"><X size={15} /></button>
                  </li>
                ))}
                {f.players.length === 0 && <li className="text-xs text-ink-400">No players followed yet.</li>}
              </ul>
            </div>
          </div>
        )}
      </Async>
    </Card>
  )
}

function SecurityCard() {
  const { user, signOutEverywhere, deleteAccount, resetPassword } = useAuth()
  const navigate = useNavigate()
  const [confirmRevoke, setConfirmRevoke] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [password, setPassword] = useState('')
  const [phrase, setPhrase] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'error' | 'success' | 'info'; text: string } | null>(null)

  const run = async (k: string, fn: () => Promise<void>) => {
    setBusy(k)
    setMsg(null)
    try { await fn() } catch (e) { setMsg({ tone: 'error', text: authMessage(e) }) } finally { setBusy(null) }
  }

  return (
    <Card title="Security" subtitle="Password, sessions and account deletion">
      <div className="space-y-5">
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-800 pb-5">
          <div><p className="text-sm font-medium text-ink-50">Change password</p><p className="text-xs text-ink-400">We'll email a secure reset link to {user?.email}.</p></div>
          <button disabled={busy !== null} className={cx(btn, 'border border-ink-700 text-ink-200 hover:border-ball-500')}
            onClick={() => void run('reset', async () => { await resetPassword(user!.email!); setMsg({ tone: 'success', text: `Password reset email sent to ${user!.email}.` }) })}>
            {busy === 'reset' ? 'Sending…' : 'Send reset email'}
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-800 pb-5">
          <div><p className="text-sm font-medium text-ink-50">Sign out of all devices</p><p className="text-xs text-ink-400">Revokes every active session, including this one.</p></div>
          {confirmRevoke ? (
            <div className="flex gap-2">
              <button className={cx(btn, 'border border-ink-700 text-ink-200')} onClick={() => setConfirmRevoke(false)}>Cancel</button>
              <button disabled={busy !== null} className={cx(btn, 'bg-cta text-white hover:bg-cta-hover')}
                onClick={() => void run('revoke', async () => { await signOutEverywhere(); navigate('/login', { replace: true }) })}>
                <LogOut size={14} /> {busy === 'revoke' ? 'Signing out…' : 'Confirm sign out everywhere'}
              </button>
            </div>
          ) : <button className={cx(btn, 'border border-ink-700 text-ink-200 hover:border-ball-500')} onClick={() => setConfirmRevoke(true)}><LogOut size={14} /> Sign out everywhere</button>}
        </div>
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><p className="flex items-center gap-1.5 text-sm font-medium text-bad"><ShieldAlert size={15} /> Delete account</p><p className="text-xs text-ink-400">Permanently deletes your sign-in, profile, favourites and saved comparisons.</p></div>
            {!deleting && <button className={cx(btn, 'border border-bad/50 text-bad hover:bg-bad/10')} onClick={() => setDeleting(true)}><Trash2 size={14} /> Delete account</button>}
          </div>
          {deleting && (
            <form className="mt-4 space-y-3 rounded-xl border border-bad/40 bg-bad/5 p-4" onSubmit={(e) => {
              e.preventDefault()
              void run('delete', async () => { await deleteAccount(password); navigate('/login', { replace: true }) })
            }}>
              <Field label="Confirm your password" name="confirm-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <Field label='Type "DELETE" to confirm' name="confirm-phrase" value={phrase} onChange={(e) => setPhrase(e.target.value)} />
              <div className="flex gap-2">
                <button type="button" className={cx(btn, 'border border-ink-700 text-ink-200')} onClick={() => { setDeleting(false); setPassword(''); setPhrase('') }}>Cancel</button>
                <button type="submit" disabled={!password || phrase !== 'DELETE' || busy !== null} className={cx(btn, 'bg-bad text-white hover:bg-bad/90')}>
                  {busy === 'delete' ? 'Deleting…' : 'Permanently delete'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </Card>
  )
}

export default function Account() {
  const { profile, user } = useAuth()
  return (
    <>
      <PageHeader eyebrow="Your account" title={profile?.display_name ?? user?.email ?? 'Account'}
        description="Manage your profile, followed teams and players, and account security."
        actions={<Link to="/account/comparisons" className="inline-flex items-center gap-1.5 rounded-lg border border-ink-700 px-3 py-1.5 text-xs font-medium text-ink-200 hover:border-ball-500 hover:text-ball-300">Saved comparisons</Link>} />
      <div className="space-y-6">
        <ProfileCard key={profile?.uid ?? 'p'} />
        <FavoritesCard />
        <SecurityCard />
      </div>
    </>
  )
}
