import { CalendarX, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api/endpoints'
import { Async, Badge, Card, cx, EmptyState, PageHeader, Pagination, Select, Skeleton, TeamChip } from '../components/ui/primitives'
import { useSeason } from '../context/SeasonContext'
import { useApi } from '../hooks/useApi'
import { date } from '../lib/format'
import type { GameListItem, GameTeamScore } from '../types/api'

const PAGE_SIZE = 20

function Side({ t, winner }: { t: GameTeamScore; winner: boolean }) {
  return (
    <span className={cx('flex items-center gap-2.5', !winner && 'opacity-60')}>
      <TeamChip abbr={t.abbreviation} size="md" />
      <span className={cx('font-display text-xl font-semibold tabular-nums', winner ? 'text-ink-50' : 'text-ink-200')}>{t.pts}</span>
    </span>
  )
}

function GameRow({ g }: { g: GameListItem }) {
  return (
    <li>
      <Link to={`/matches/${g.game_id}`} className="grid grid-cols-[1fr_auto] items-center gap-3 rounded-xl border border-ink-800 bg-ink-900/40 px-4 py-3 transition-colors hover:border-ball-500/50 hover:bg-ink-800/60 sm:grid-cols-[7rem_1fr_auto]">
        <span className="hidden text-xs text-ink-400 sm:block">{date(g.date)}</span>
        <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Side t={g.away} winner={g.winner_team_id === g.away.team_id} />
          <span className="text-xs text-ink-400">{g.neutral_site ? 'vs' : '@'}</span>
          <Side t={g.home} winner={g.winner_team_id === g.home.team_id} />
          <span className="text-xs text-ink-400 sm:hidden">{date(g.date)}</span>
        </span>
        <span className="flex items-center gap-2 text-xs text-ink-400">
          {g.neutral_site && <Badge>Neutral site</Badge>}
          <span className="tabular-nums">by {g.margin}</span>
        </span>
      </Link>
    </li>
  )
}

export default function Matches() {
  const { season } = useSeason()
  const s = season!
  const [params, setParams] = useSearchParams()
  const team = params.get('team') ?? ''
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  const order = params.get('order') === 'asc' ? 'asc' : 'desc'
  const page = Math.max(1, Number(params.get('page') ?? 1) || 1)
  const set = (patch: Record<string, string>, keepPage = false) => {
    const n = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v) n.set(k, v)
      else n.delete(k)
    }
    if (!keepPage) n.delete('page')
    setParams(n, { replace: true })
  }
  const badRange = Boolean(from && to && from > to)
  const teams = useApi('teams', api.teams)
  const state = useApi(badRange ? null : `games:${s}:${team}:${from}:${to}:${order}:${page}`, () =>
    api.games(s, { team: team || undefined, date_from: from || undefined, date_to: to || undefined, order, page, page_size: PAGE_SIZE }))
  const [y1, y2] = s.split('-')
  const minDate = `${y1}-10-01`
  const maxDate = `20${y2}-04-30`

  return (
    <>
      <PageHeader eyebrow={s} title="Matches" description="Every regular-season game with final scores. Open a match for box scores, four factors and quarter-by-quarter shooting." />
      <Card>
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto] lg:items-end">
          <Select label="Team" value={team} onChange={(v) => set({ team: v })}
            options={[{ value: '', label: 'All teams' }, ...(teams.data ?? []).map((t) => ({ value: t.abbreviation, label: t.name }))]} />
          {([['from', 'From', from], ['to', 'To', to]] as const).map(([k, label, v]) => (
            <label key={k} className="flex flex-col gap-1 text-[11px] font-medium uppercase tracking-wider text-ink-400">
              {label}
              <input type="date" value={v} min={minDate} max={maxDate} onChange={(e) => set({ [k]: e.target.value })}
                className="h-9 rounded-lg border border-ink-700 bg-ink-800 px-2.5 text-sm font-normal text-ink-50 outline-none [color-scheme:dark] focus:border-ball-500" />
            </label>
          ))}
          <Select label="Order" value={order} onChange={(v) => set({ order: v })}
            options={[{ value: 'desc', label: 'Newest first' }, { value: 'asc', label: 'Oldest first' }]} />
          {(team || from || to) && (
            <button onClick={() => setParams(new URLSearchParams(), { replace: true })}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-ink-700 px-3 text-xs font-medium text-ink-200 hover:border-ball-500 hover:text-ball-300">
              <X size={14} /> Clear
            </button>
          )}
        </div>
        {badRange ? <EmptyState title="Start date is after end date" hint="Adjust the date range." /> : (
          <Async state={state} loading={<div className="space-y-2">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-16" />)}</div>}>
            {(p) => p.items.length === 0 ? <EmptyState icon={<CalendarX size={18} />} title="No games in this range" hint={`The ${s} regular season ran from October to April.`} /> : (
              <>
                <ul className="space-y-2">{p.items.map((g) => <GameRow key={g.game_id} g={g} />)}</ul>
                <Pagination page={p.page} totalPages={p.total_pages} total={p.total} pageSize={p.page_size} onPage={(n) => set({ page: String(n) }, true)} />
              </>
            )}
          </Async>
        )}
      </Card>
    </>
  )
}
