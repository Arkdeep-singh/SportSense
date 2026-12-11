import { Bookmark, ExternalLink, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { account, type SavedComparison } from '../../api/account'
import { useAuth } from '../../auth/AuthContext'
import { authMessage } from '../../auth/errors'
import { Async, Badge, Card, EmptyState, PageHeader, Skeleton } from '../../components/ui/primitives'
import { useSeason } from '../../context/SeasonContext'
import { useApi } from '../../hooks/useApi'
import { date } from '../../lib/format'
import { Alert } from '../auth/AuthLayout'

export default function SavedComparisons() {
  const { user } = useAuth()
  const { setSeason } = useSeason()
  const navigate = useNavigate()
  const [nonce, setNonce] = useState(0)
  const state = useApi(`saved:${user!.uid}:${nonce}`, account.comparisons)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const open = (c: SavedComparison) => {
    setSeason(c.season)
    navigate(`/compare?ids=${c.player_ids.join(',')}`)
  }
  const remove = async (id: string) => {
    setError(null)
    try {
      await account.deleteComparison(id)
      setConfirm(null)
      setNonce((n) => n + 1)
    } catch (e) {
      setError(authMessage(e))
    }
  }

  return (
    <>
      <PageHeader eyebrow="Your account" title="Saved comparisons" description="Comparisons you saved from the Compare page. Opening one restores its players and season." />
      {error && <div className="mb-4"><Alert tone="error">{error}</Alert></div>}
      <Async state={state} loading={<div className="space-y-3">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-20" />)}</div>}>
        {(d) => d.items.length === 0 ? (
          <Card><EmptyState icon={<Bookmark size={18} />} title="No saved comparisons yet"
            hint={<>Pick 2–5 players on the <Link to="/compare" className="text-ball-300">Compare</Link> page and press “Save comparison”.</>} /></Card>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-ink-400">{d.total} of {d.limit} saved</p>
            {d.items.map((c) => (
              <Card key={c.id} bodyClass="py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-display text-base font-semibold text-ink-50">{c.name}</p>
                      <Badge>{c.season}</Badge>
                    </div>
                    <p className="mt-1 text-sm text-ink-200">{c.players.map((p) => p.name).join(' · ')}</p>
                    <p className="mt-0.5 text-[11px] text-ink-400">Saved {c.created_at ? date(c.created_at) : '—'}</p>
                  </div>
                  <div className="flex gap-2">
                    {confirm === c.id ? (
                      <>
                        <button onClick={() => setConfirm(null)} className="rounded-lg border border-ink-700 px-3 py-1.5 text-xs text-ink-200">Cancel</button>
                        <button onClick={() => void remove(c.id)} className="rounded-lg bg-bad px-3 py-1.5 text-xs font-semibold text-white">Delete</button>
                      </>
                    ) : (
                      <>
                        <button onClick={() => open(c)} className="inline-flex items-center gap-1.5 rounded-lg bg-cta px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-cta-hover"><ExternalLink size={13} /> Open</button>
                        <button onClick={() => setConfirm(c.id)} aria-label={`Delete ${c.name}`} className="inline-flex items-center gap-1.5 rounded-lg border border-ink-700 px-3 py-1.5 text-xs text-ink-200 hover:border-bad hover:text-bad"><Trash2 size={13} /></button>
                      </>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </Async>
    </>
  )
}
