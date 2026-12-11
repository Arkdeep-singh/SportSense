import type { ReactNode } from "react"
import { Link, useNavigate } from "react-router-dom"
import { num, signed } from '../lib/format'
import type { LeaderBoard, StandingRow } from '../types/api'
import { PlayerAvatar } from './brand/Brand'
import { DataTable, type Column } from './ui/DataTable'
import { cx, TeamChip } from './ui/primitives'

export function StandingsTable({ rows, conference, compact }: { rows: StandingRow[]; conference: string; compact?: boolean }) {
  const navigate = useNavigate()
  const cols: Column<StandingRow>[] = [
    { key: 'rank', header: '#', cell: (r) => <span className="text-ink-400">{r.conference_rank ?? '—'}</span>, className: 'w-8' },
    {
      key: 'team', header: conference, cell: (r) => (
        <span className="flex items-center gap-2.5">
          <TeamChip abbr={r.abbreviation} />
          <span className={cx('truncate font-medium text-ink-50', compact && 'hidden sm:inline')}>{r.name}</span>
        </span>
      ),
    },
    { key: 'w', header: 'W', align: 'right', cell: (r) => r.wins },
    { key: 'l', header: 'L', align: 'right', cell: (r) => r.losses },
    { key: 'pct', header: 'Pct', align: 'right', cell: (r) => r.win_pct.toFixed(3).replace(/^0/, '') },
    { key: 'gb', header: 'GB', align: 'right', cell: (r) => (r.games_back ? num(r.games_back) : '—'), hideBelow: 'sm' },
    { key: 'home', header: 'Home', align: 'right', cell: (r) => r.home ?? '—', hideBelow: 'md' },
    { key: 'road', header: 'Road', align: 'right', cell: (r) => r.road ?? '—', hideBelow: 'md' },
    { key: 'l10', header: 'L10', align: 'right', cell: (r) => r.last10 ?? '—', hideBelow: 'lg' },
    {
      key: 'net', header: 'Net', align: 'right', title: 'Net rating (points per 100 possessions)',
      cell: (r) => <span className={(r.net_rating ?? 0) >= 0 ? 'text-ball-300' : 'text-info'}>{signed(r.net_rating)}</span>,
    },
  ]
  if (compact) cols.splice(5, 4)
  return (
    <DataTable
      columns={cols}
      rows={rows}
      rowKey={(r) => r.team_id}
      onRowClick={(r) => navigate(`/teams/${r.team_id}`)}
      highlight={(r) => (r.conference_rank ?? 99) <= 6}
      dense
    />
  )
}

const STAT_LABEL: Record<string, string> = { pts: 'Points', reb: 'Rebounds', ast: 'Assists', stl: 'Steals', blk: 'Blocks', fg3m: '3PM', min: 'Minutes' }

export function LeaderList({ board }: { board: LeaderBoard }) {
  const top = board.leaders[0]?.value ?? 1
  return (
    <ol className="space-y-1">
      {board.leaders.map((l) => (
        <li key={l.player_id}>
          <Link to={`/players/${l.player_id}`} className="group grid grid-cols-[1.25rem_2.25rem_1fr_auto] items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-ink-800">
            <span className={cx('font-display text-sm tabular-nums', l.rank === 1 ? 'font-bold text-ball-400' : 'font-semibold text-ink-400')}>{l.rank}</span>
            <PlayerAvatar name={l.name} highlight={l.rank === 1} className="size-9 text-sm" />
            <span className="min-w-0">
              <span className="flex items-baseline gap-2">
                <span className="truncate text-sm font-medium text-ink-50 group-hover:text-ball-300">{l.name}</span>
                <span className="shrink-0 text-[11px] text-ink-400">{l.team}</span>
              </span>
              <span className="mt-1 block h-1 overflow-hidden rounded-full bg-ink-800">
                <span className={cx('block h-full rounded-full', l.rank === 1 ? 'bg-ball-500' : 'bg-ball-500/55')} style={{ width: `${(l.value / top) * 100}%` }} />
              </span>
            </span>
            <span className="font-display text-lg font-bold tabular-nums text-ink-50">{l.value.toFixed(1)}</span>
          </Link>
        </li>
      ))}
    </ol>
  )
}

export function statLabel(stat: string): string {
  return STAT_LABEL[stat] ?? stat.toUpperCase()
}

/** Small label/value pair used in profile panels. */
export function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-medium uppercase tracking-wider text-ink-400">{label}</p>
      <p className="mt-0.5 break-words text-sm font-medium text-ink-50">{value}</p>
    </div>
  )
}

