import { AlertTriangle, ArrowLeft, Info } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/endpoints'
import { PeriodChart } from '../components/charts/Charts'
import { DataTable, type Column } from '../components/ui/DataTable'
import { Async, Badge, Card, cx, ErrorState, Skeleton, TeamChip } from '../components/ui/primitives'
import { useApi } from '../hooks/useApi'
import { SERIES } from '../lib/chartTheme'
import { date, num, pct, signed } from '../lib/format'
import type { GameDetail, GamePlayerLine, PeriodShooting } from '../types/api'

const PCT_STATS = new Set(['fg_pct', 'fg3_pct', 'ft_pct'])
const STAT_LABEL: Record<string, string> = {
  pts: 'Points', fgm: 'FG made', fga: 'FG attempted', fg_pct: 'FG%', fg3m: '3P made', fg3a: '3P attempted', fg3_pct: '3P%',
  ftm: 'FT made', fta: 'FT attempted', ft_pct: 'FT%', reb: 'Rebounds', oreb: 'Off. rebounds', dreb: 'Def. rebounds',
  ast: 'Assists', stl: 'Steals', blk: 'Blocks', tov: 'Turnovers', pf: 'Fouls',
}
const LOWER_BETTER = new Set(['tov', 'pf'])

function Comparison({ g }: { g: GameDetail }) {
  const rows = g.comparison.filter((c) => !['fgm', 'fg3m', 'ftm'].includes(c.stat))
  return (
    <ul className="space-y-2.5">
      {rows.map((c) => {
        const a = c.away ?? 0
        const h = c.home ?? 0
        const total = a + h || 1
        const fmt = (v: number | null) => (PCT_STATS.has(c.stat) ? pct(v) : num(v, 0))
        const better = LOWER_BETTER.has(c.stat) ? (a < h ? 'away' : h < a ? 'home' : null) : a > h ? 'away' : h > a ? 'home' : null
        return (
          <li key={c.stat} className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center gap-3 text-sm">
            <span className={cx('tabular-nums', better === 'away' ? 'font-semibold text-ink-50' : 'text-ink-400')}>{fmt(c.away)}</span>
            <span>
              <span className="mb-1 block text-center text-[11px] text-ink-400">{STAT_LABEL[c.stat] ?? c.stat}</span>
              <span className="flex h-1.5 gap-0.5 overflow-hidden rounded-full">
                <span className="rounded-l-full" style={{ width: `${(a / total) * 100}%`, background: SERIES[1] }} />
                <span className="rounded-r-full" style={{ width: `${(h / total) * 100}%`, background: SERIES[0] }} />
              </span>
            </span>
            <span className={cx('text-right tabular-nums', better === 'home' ? 'font-semibold text-ink-50' : 'text-ink-400')}>{fmt(c.home)}</span>
          </li>
        )
      })}
    </ul>
  )
}

const boxCols: Column<GamePlayerLine>[] = [
  { key: 'name', header: 'Player', cell: (p) => <Link to={`/players/${p.player_id}`} className="font-medium text-ink-50 hover:text-ball-300">{p.name}</Link> },
  { key: 'min', header: 'MIN', align: 'right', cell: (p) => num(p.min, 0) },
  { key: 'pts', header: 'PTS', align: 'right', cell: (p) => <b className="text-ink-50">{p.pts}</b> },
  { key: 'reb', header: 'REB', align: 'right', cell: (p) => p.reb },
  { key: 'ast', header: 'AST', align: 'right', cell: (p) => p.ast },
  { key: 'fg', header: 'FG', align: 'right', cell: (p) => `${p.fgm}-${p.fga}` },
  { key: '3p', header: '3P', align: 'right', cell: (p) => `${p.fg3m}-${p.fg3a}`, hideBelow: 'sm' },
  { key: 'ft', header: 'FT', align: 'right', cell: (p) => `${p.ftm}-${p.fta}`, hideBelow: 'sm' },
  { key: 'stl', header: 'STL', align: 'right', cell: (p) => p.stl, hideBelow: 'md' },
  { key: 'blk', header: 'BLK', align: 'right', cell: (p) => p.blk, hideBelow: 'md' },
  { key: 'tov', header: 'TOV', align: 'right', cell: (p) => p.tov, hideBelow: 'md' },
  { key: 'pm', header: '+/-', align: 'right', cell: (p) => signed(p.plus_minus, 0), hideBelow: 'sm' },
]

function PeriodTable({ rows, label }: { rows: PeriodShooting[]; label: string }) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-semibold text-ink-200">{label}</p>
      <table className="w-full text-xs tabular-nums">
        <thead><tr className="text-ink-400"><th className="py-1 text-left font-medium">Per.</th><th className="text-right font-medium">FG</th><th className="text-right font-medium">3P</th><th className="text-right font-medium">FG%</th><th className="text-right font-medium">FG pts</th></tr></thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.period} className="border-t border-ink-800 text-ink-200">
              <td className="py-1">{p.period <= 4 ? `Q${p.period}` : `OT${p.period - 4}`}</td>
              <td className="text-right">{p.fgm}-{p.fga}</td><td className="text-right">{p.fg3m}-{p.fg3a}</td>
              <td className="text-right">{pct(p.fg_pct)}</td><td className="text-right font-semibold text-ink-50">{p.fg_points}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function MatchDetail() {
  const { gameId = '' } = useParams()
  const navigate = useNavigate()
  const valid = /^\d{10}$/.test(gameId)
  const state = useApi(valid ? `game:${gameId}` : null, () => api.game(gameId))
  if (!valid) return <ErrorState error="Invalid game id" />

  return (
    <>
      <button onClick={() => navigate(-1)} className="mb-4 inline-flex items-center gap-1.5 text-xs text-ink-400 hover:text-ink-50"><ArrowLeft size={14} /> Back</button>
      <Async state={state} loading={<Skeleton className="h-48" />}>
        {(g) => {
          const { home, away } = g
          const homeWon = g.winner_team_id === home.team_id
          const ff = [
            ['efg_pct', 'Effective FG%'], ['tov_pct', 'Turnover %'], ['oreb_pct', 'Off. rebound %'], ['ft_rate', 'FT rate'],
          ] as const
          return (
            <div className="space-y-6">
              <Card>
                <div className="flex flex-col items-center gap-4">
                  <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-ink-400">
                    <span>{date(g.date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</span>
                    <span>· {g.season} regular season</span>
                    {g.neutral_site && <Badge>Neutral site</Badge>}
                  </div>
                  <div className="grid w-full max-w-2xl grid-cols-[1fr_auto_1fr] items-center gap-4">
                    {[away, null, home].map((t, i) => t === null ? (
                      <span key={i} className="text-center text-sm text-ink-400">{g.neutral_site ? 'vs' : '@'}</span>
                    ) : (
                      <Link key={t.team_id} to={`/teams/${t.team_id}`} className={cx('flex flex-col items-center gap-2', i === 0 ? '' : '')}>
                        <TeamChip abbr={t.abbreviation} size="lg" />
                        <span className={cx('font-display text-4xl font-bold tabular-nums sm:text-5xl', t.team_id === g.winner_team_id ? 'text-ink-50' : 'text-ink-400')}>{t.pts}</span>
                        <span className="text-[11px] uppercase tracking-wider text-ink-400">{i === 0 ? (g.neutral_site ? 'Team A' : 'Away') : (g.neutral_site ? 'Team B' : 'Home')}{t.team_id === g.winner_team_id ? ' · Won' : ''}</span>
                      </Link>
                    ))}
                  </div>
                  <p className="text-xs text-ink-400">{homeWon ? home.abbreviation : away.abbreviation} won by {g.margin}</p>
                </div>
              </Card>

              <div className="grid gap-6 lg:grid-cols-2">
                <Card title="Team comparison" subtitle={<span className="flex gap-4"><span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full" style={{ background: SERIES[1] }} />{away.abbreviation}</span><span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full" style={{ background: SERIES[0] }} />{home.abbreviation}</span></span>}>
                  <Comparison g={g} />
                </Card>
                <div className="space-y-6">
                  <Card title="Top performers" subtitle="Ranked by Hollinger game score">
                    <ol className="space-y-2">
                      {g.top_performers.map((p, i) => (
                        <li key={p.player_id} className="flex items-center gap-3">
                          <span className="w-4 text-xs text-ink-400">{i + 1}</span>
                          <TeamChip abbr={p.team_id === home.team_id ? home.abbreviation : away.abbreviation} />
                          <Link to={`/players/${p.player_id}`} className="min-w-0 flex-1 truncate text-sm font-medium text-ink-50 hover:text-ball-300">{p.name}</Link>
                          <span className="hidden text-xs tabular-nums text-ink-400 sm:inline">{p.pts} pts · {p.reb} reb · {p.ast} ast</span>
                          <span className="w-10 text-right font-display text-sm font-semibold tabular-nums text-ball-300">{p.game_score.toFixed(1)}</span>
                        </li>
                      ))}
                    </ol>
                  </Card>
                  <Card title="Four factors" subtitle="Dean Oliver's factors computed from this game's box score">
                    <table className="w-full text-sm tabular-nums">
                      <thead><tr className="text-xs text-ink-400"><th className="pb-2 text-left font-medium">Factor</th><th className="pb-2 text-right font-medium">{away.abbreviation}</th><th className="pb-2 text-right font-medium">{home.abbreviation}</th></tr></thead>
                      <tbody>
                        {ff.map(([k, label]) => (
                          <tr key={k} className="border-t border-ink-800">
                            <td className="py-1.5 text-ink-200">{label}</td>
                            <td className="text-right text-ink-50">{pct(g.four_factors.away[k])}</td>
                            <td className="text-right text-ink-50">{pct(g.four_factors.home[k])}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </Card>
                </div>
              </div>

              <Card title="Quarter-by-quarter field-goal scoring" subtitle={g.periods.note}>
                {!g.periods.available ? <p className="flex items-center gap-2 text-sm text-ink-400"><Info size={15} /> {g.periods.note}</p> : (
                  <>
                    {g.periods.matches_box_score === false && (
                      <p className="mb-3 flex items-start gap-2 rounded-lg bg-ball-500/10 px-3 py-2 text-xs text-ball-300">
                        <AlertTriangle size={14} className="mt-0.5 shrink-0" /> NBA's shot-event feed differs from the official box score by one attempt in this game; quarter values are shown as published.
                      </p>
                    )}
                    <div className="grid gap-6 lg:grid-cols-5">
                      <div className="lg:col-span-3"><PeriodChart home={g.periods.home} away={g.periods.away} homeLabel={home.abbreviation} awayLabel={away.abbreviation} /></div>
                      <div className="grid gap-4 sm:grid-cols-2 lg:col-span-2 lg:grid-cols-1">
                        <PeriodTable rows={g.periods.away} label={away.abbreviation} />
                        <PeriodTable rows={g.periods.home} label={home.abbreviation} />
                      </div>
                    </div>
                  </>
                )}
              </Card>

              <div className="grid gap-6 xl:grid-cols-2">
                {[away, home].map((t) => (
                  <Card key={t.team_id} title={`${t.abbreviation} box score`} subtitle={`${t.box.fgm}-${t.box.fga} FG · ${t.box.fg3m}-${t.box.fg3a} 3P · ${t.box.ftm}-${t.box.fta} FT`}>
                    <DataTable columns={boxCols} rows={g.players.filter((p) => p.team_id === t.team_id)} rowKey={(p) => p.player_id} dense />
                  </Card>
                ))}
              </div>
              <details className="rounded-xl border border-ink-800 px-4 py-3 text-xs text-ink-400">
                <summary className="cursor-pointer text-ink-200">Formulas used on this page</summary>
                <dl className="mt-2 space-y-1">{Object.entries(g.formulas).map(([k, v]) => <div key={k}><dt className="inline font-semibold text-ink-200">{k}: </dt><dd className="inline font-mono">{v}</dd></div>)}</dl>
              </details>
            </div>
          )
        }}
      </Async>
    </>
  )
}
