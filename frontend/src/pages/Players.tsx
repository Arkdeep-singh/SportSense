import { Search, UserSearch, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api/endpoints'
import { DataTable, type Column } from '../components/ui/DataTable'
import { Async, Card, EmptyState, PageHeader, Pagination, Select, Skeleton, TeamChip } from '../components/ui/primitives'
import { useSeason } from '../context/SeasonContext'
import { useApi, useDebounced } from '../hooks/useApi'
import { num, pct } from '../lib/format'
import type { PlayerListItem } from '../types/api'

const PAGE_SIZE = 25
const SORTABLE = new Set(['name', 'gp', 'min', 'pts', 'reb', 'ast', 'stl', 'blk', 'tov', 'fg_pct', 'fg3_pct', 'ft_pct', 'ts_pct', 'usg_pct', 'age'])

const columns: Column<PlayerListItem>[] = [
  {
    key: 'name', header: 'Player', sortable: true, cell: (p) => (
      <span className="flex min-w-40 items-center gap-2.5">
        <TeamChip abbr={p.team} />
        <span className="min-w-0">
          <span className="block truncate font-medium text-ink-50">{p.name}</span>
          <span className="block text-[11px] text-ink-400">{p.position ?? '—'}{p.teams.length > 1 ? ` · ${p.teams.join(' → ')}` : ''}</span>
        </span>
      </span>
    ),
  },
  { key: 'gp', header: 'GP', align: 'right', sortable: true, cell: (p) => p.gp },
  { key: 'min', header: 'MIN', align: 'right', sortable: true, cell: (p) => num(p.min), hideBelow: 'sm' },
  { key: 'pts', header: 'PTS', align: 'right', sortable: true, cell: (p) => <span className="font-semibold text-ink-50">{num(p.pts)}</span> },
  { key: 'reb', header: 'REB', align: 'right', sortable: true, cell: (p) => num(p.reb) },
  { key: 'ast', header: 'AST', align: 'right', sortable: true, cell: (p) => num(p.ast) },
  { key: 'stl', header: 'STL', align: 'right', sortable: true, cell: (p) => num(p.stl), hideBelow: 'lg' },
  { key: 'blk', header: 'BLK', align: 'right', sortable: true, cell: (p) => num(p.blk), hideBelow: 'lg' },
  { key: 'fg_pct', header: 'FG%', align: 'right', sortable: true, cell: (p) => pct(p.fg_pct), hideBelow: 'md' },
  { key: 'fg3_pct', header: '3P%', align: 'right', sortable: true, cell: (p) => pct(p.fg3_pct), hideBelow: 'md' },
  { key: 'ft_pct', header: 'FT%', align: 'right', sortable: true, cell: (p) => pct(p.ft_pct), hideBelow: 'lg' },
  { key: 'ts_pct', header: 'TS%', align: 'right', sortable: true, cell: (p) => pct(p.ts_pct), hideBelow: 'md', title: 'True shooting %' },
  { key: 'usg_pct', header: 'USG%', align: 'right', sortable: true, cell: (p) => pct(p.usg_pct), hideBelow: 'lg', title: 'Usage %' },
]

export default function Players() {
  const { season } = useSeason()
  const s = season!
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const team = params.get('team') ?? ''
  const position = params.get('position') ?? ''
  const minGp = params.get('min_gp') ?? '0'
  const sortParam = params.get('sort') ?? 'pts'
  const sort = SORTABLE.has(sortParam) ? sortParam : 'pts'
  const order = params.get('order') === 'asc' ? 'asc' : 'desc'
  const page = Math.max(1, Number(params.get('page') ?? 1) || 1)
  const [text, setText] = useState(params.get('q') ?? '')
  const q = useDebounced(text.trim(), 300)

  const update = (patch: Record<string, string | null>, resetPage = true) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '' || (k === 'min_gp' && v === '0')) next.delete(k)
      else next.set(k, v)
    }
    if (resetPage) next.delete('page')
    setParams(next, { replace: true })
  }

  useEffect(() => {
    if ((params.get('q') ?? '') !== q) update({ q: q || null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  const teams = useApi('teams', api.teams)
  const key = `players:${s}:${team}:${position}:${q}:${minGp}:${sort}:${order}:${page}`
  const state = useApi(key, () => api.players({
    season: s, team: team || undefined, position: position || undefined, q: q.length ? q : undefined,
    min_gp: Number(minGp), sort, order, page, page_size: PAGE_SIZE,
  }))

  const onSort = (k: string) => {
    if (k === sort) update({ order: order === 'desc' ? 'asc' : 'desc' })
    else update({ sort: k, order: k === 'name' ? 'asc' : 'desc' })
  }
  const filtered = Boolean(team || position || q || minGp !== '0')

  return (
    <>
      <PageHeader eyebrow={s} title="Players" description="Every player who appeared in a regular-season game. Per-game averages; sort by any column." />
      <Card>
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto] lg:items-end">
          <label className="flex flex-col gap-1 text-[11px] font-medium uppercase tracking-wider text-ink-400">
            Name
            <span className="flex h-9 items-center gap-2 rounded-lg border border-ink-700 bg-ink-800 px-2.5 focus-within:border-ball-500">
              <Search size={15} className="text-ink-400" />
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Filter by name…" aria-label="Filter players by name"
                className="min-w-0 flex-1 bg-transparent text-sm font-normal normal-case tracking-normal text-ink-50 outline-none placeholder:text-ink-400" />
            </span>
          </label>
          <Select label="Team" value={team} onChange={(v) => update({ team: v })}
            options={[{ value: '', label: 'All teams' }, ...(teams.data ?? []).map((t) => ({ value: t.abbreviation, label: t.name }))]} />
          <Select label="Position" value={position} onChange={(v) => update({ position: v })}
            options={[{ value: '', label: 'All positions' }, { value: 'G', label: 'Guards' }, { value: 'F', label: 'Forwards' }, { value: 'C', label: 'Centers' }]} />
          <Select label="Min. games" value={minGp} onChange={(v) => update({ min_gp: v })}
            options={['0', '10', '20', '41', '58'].map((v) => ({ value: v, label: v === '0' ? 'Any' : `${v}+ games` }))} />
          {filtered && (
            <button onClick={() => { setText(''); setParams(new URLSearchParams(), { replace: true }) }}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-ink-700 px-3 text-xs font-medium text-ink-200 hover:border-ball-500 hover:text-ball-300">
              <X size={14} /> Clear
            </button>
          )}
        </div>
        <Async state={state} loading={<div className="space-y-2">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>}>
          {(data) => data.items.length === 0 ? (
            <EmptyState icon={<UserSearch size={18} />} title="No players match these filters" hint="Try a different name, team or position, or lower the games-played minimum." />
          ) : (
            <>
              <DataTable columns={columns} rows={data.items} rowKey={(p) => p.player_id} sort={sort} order={order} onSort={onSort}
                onRowClick={(p) => navigate(`/players/${p.player_id}`)} />
              <Pagination page={data.page} totalPages={data.total_pages} total={data.total} pageSize={data.page_size}
                onPage={(p) => update({ page: String(p) }, false)} />
            </>
          )}
        </Async>
      </Card>
    </>
  )
}
