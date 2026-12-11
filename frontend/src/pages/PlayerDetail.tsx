import { ArrowLeft, GitCompareArrows, Target } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/endpoints'
import { Fact } from '../components/basketball'
import { Jersey } from '../components/brand/Brand'
import { FavoriteButton } from '../components/FavoriteButton'
import { TrendChart } from '../components/charts/Charts'
import { InsightList } from '../components/InsightList'
import { DataTable, type Column } from '../components/ui/DataTable'
import {
  Async, Badge, Card, cx, EmptyState, ErrorState, HeroCard, PageHeader, Pagination, PercentileBar, Segmented, Select, Skeleton,
  Spinner, StatTile,
} from '../components/ui/primitives'
import { useSeason } from '../context/SeasonContext'
import { useApi } from '../hooks/useApi'
import { date, metricValue, num, pct, percentileLabel, signed } from '../lib/format'
import type { GameLogEntry, PlayerAdvancedResponse, PlayerProfile, PlayerSeason } from '../types/api'

const TREND_STATS = [
  { value: 'pts', label: 'Points' }, { value: 'reb', label: 'Rebounds' }, { value: 'ast', label: 'Assists' },
  { value: 'min', label: 'Minutes' }, { value: 'stl', label: 'Steals' }, { value: 'blk', label: 'Blocks' },
  { value: 'plus_minus', label: 'Plus/minus' }, { value: 'fg_pct', label: 'FG%' }, { value: 'fg3_pct', label: '3P%' },
  { value: 'ft_pct', label: 'FT%' },
]
const PCT_STATS = new Set(['fg_pct', 'fg3_pct', 'ft_pct'])

const PERCENTILE_ROWS: { key: string; label: string }[] = [
  { key: 'pts', label: 'Points' }, { key: 'reb', label: 'Rebounds' }, { key: 'ast', label: 'Assists' },
  { key: 'stl', label: 'Steals' }, { key: 'blk', label: 'Blocks' }, { key: 'tov', label: 'Turnovers' },
  { key: 'ts_pct', label: 'True shooting %' }, { key: 'efg_pct', label: 'Effective FG %' }, { key: 'fg3_pct', label: '3P%' },
  { key: 'ft_pct', label: 'FT%' }, { key: 'usg_pct', label: 'Usage %' }, { key: 'ast_pct', label: 'Assist %' },
  { key: 'reb_pct', label: 'Rebound %' }, { key: 'net_rating', label: 'Net rating' }, { key: 'pie', label: 'PIE' },
]

function Bio({ p, s }: { p: PlayerProfile; s?: PlayerSeason }) {
  const draft = p.draft_year ? (p.draft_number ? `${p.draft_year} · R${p.draft_round} #${p.draft_number}` : `${p.draft_year} · Undrafted`) : '—'
  const pg = s?.per_game
  const quick: [string, string][] = s ? [['PTS', num(pg?.pts)], ['REB', num(pg?.reb)], ['AST', num(pg?.ast)], ['FG%', pct(s.totals_fg_pct)]] : []
  return (
    <HeroCard>
      <div className="grid items-center md:grid-cols-[auto_minmax(0,1fr)]">
        <Jersey name={p.name} number={p.jersey} className="mx-auto mt-6 h-40 w-auto sm:h-48 md:mb-6 md:ml-7 md:h-52" />
        <div className="min-w-0 px-5 pb-6 pt-3 sm:px-7 md:pr-[30%] md:pt-7">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ball-400">
            {[p.position, s ? s.teams.join(' → ') : p.last_team, p.jersey ? `#${p.jersey}` : null].filter(Boolean).join(' · ') || 'Player profile'}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="font-display text-4xl font-bold uppercase leading-[0.92] tracking-tight text-ink-50 sm:text-6xl">{p.name}</h1>
            <FavoriteButton kind="player" id={p.player_id} name={p.name} />
          </div>
          <p className="mt-2 text-sm text-ink-400">Seasons in dataset: {p.seasons.join(', ')}</p>
          {quick.length > 0 && (
            <dl className="mt-5 grid max-w-md grid-cols-4 gap-2">
              {quick.map(([k, v], i) => (
                <div key={k} className={cx('rounded-lg px-2 py-2.5 text-center', i === 0 ? 'bg-cta text-white' : 'bg-white/[0.06] ring-1 ring-inset ring-white/10')}>
                  <dd className="font-display text-2xl font-bold leading-none tabular-nums sm:text-3xl">{v}</dd>
                  <dt className={cx('mt-1 text-[10px] font-semibold uppercase tracking-[0.14em]', i === 0 ? 'text-white/85' : 'text-ink-400')}>{k}{k === 'FG%' ? '' : ' / G'}</dt>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4 border-t border-ink-700 px-5 py-4 sm:grid-cols-3 sm:px-7 md:pr-[30%] lg:grid-cols-6">
        <Fact label="Height" value={p.height ?? '—'} />
        <Fact label="Weight" value={p.weight_lb ? `${p.weight_lb} lb` : '—'} />
        <Fact label="Age (season)" value={s?.age ?? '—'} />
        <Fact label="Draft" value={draft} />
        <Fact label="Country" value={p.country ?? '—'} />
        <Fact label="College / Club" value={p.college ?? '—'} />
      </div>
      {!p.profile_complete && <p className="px-5 pb-4 text-xs text-ink-400 sm:px-7">Biographical profile not available from the source for this player.</p>}
    </HeroCard>
  )
}

function SeasonBlock({ s }: { s: PlayerSeason }) {
  const pg = s.per_game
  const adv = s.advanced
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <StatTile accent label="Points" value={num(pg?.pts)} sub={`${s.totals.pts?.toLocaleString('en-US') ?? '—'} total`} />
        <StatTile label="Rebounds" value={num(pg?.reb)} sub={`${num(pg?.oreb)} off · ${num(pg?.dreb)} def`} />
        <StatTile label="Assists" value={num(pg?.ast)} sub={`${num(pg?.tov)} turnovers`} />
        <StatTile label="Minutes" value={num(pg?.min)} sub={`${s.gp} games · ${s.w}-${s.l} in them`} />
        <StatTile label="Stocks" value={num((pg?.stl ?? 0) + (pg?.blk ?? 0))} sub={`${num(pg?.stl)} stl · ${num(pg?.blk)} blk`} />
        <StatTile label="Plus / minus" value={signed(pg?.plus_minus)} sub={`Net rating ${signed(adv?.net_rating)}`} />
      </div>
      <Card title="Shooting" subtitle="Per game; percentages from season totals">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
          {[
            ['FG%', pct(s.totals_fg_pct), `${num(pg?.fgm)} / ${num(pg?.fga)}`],
            ['3P%', pct(s.totals_fg3_pct), `${num(pg?.fg3m)} / ${num(pg?.fg3a)}`],
            ['FT%', pct(s.totals_ft_pct), `${num(pg?.ftm)} / ${num(pg?.fta)}`],
            ['eFG%', pct(adv?.efg_pct), 'Adjusts for 3PT value'],
            ['TS%', pct(adv?.ts_pct), 'Includes free throws'],
          ].map(([k, v, sub]) => (
            <div key={k} className="rounded-lg border border-ink-700 bg-ink-900 p-3">
              <p className="text-[11px] font-medium uppercase tracking-wider text-ink-400">{k}</p>
              <p className="mt-1 font-display text-xl font-semibold tabular-nums text-ink-50">{v}</p>
              <p className="text-[11px] text-ink-400">{sub}</p>
            </div>
          ))}
        </div>
      </Card>
    </>
  )
}

function PercentileCard({ a }: { a: PlayerAdvancedResponse }) {
  return (
    <Card title="League percentiles" subtitle={`vs ${a.pool.size} qualified players`}
      actions={a.qualified ? <Badge tone="brand">Qualified</Badge> : <Badge>Below pool threshold</Badge>}>
      <ul className="space-y-2.5">
        {PERCENTILE_ROWS.map(({ key, label }) => {
          const p = a.percentiles[key]
          if (!p) return null
          return (
            <li key={key} className="grid grid-cols-[minmax(0,9rem)_1fr_3rem_3.5rem] items-center gap-3 text-xs">
              <span className="truncate text-ink-400">{label}</span>
              <PercentileBar value={a.qualified ? p.percentile : null} label={`${label} percentile`} />
              <span className="text-right font-semibold tabular-nums text-ink-50">{a.qualified ? percentileLabel(p.percentile) : '—'}</span>
              <span className="text-right tabular-nums text-ink-400">{metricValue(key, p.value)}</span>
            </li>
          )
        })}
      </ul>
      <p className="mt-4 text-[11px] leading-relaxed text-ink-400">{a.pool.definition} Percentile = share of the pool this player is better than (fewer turnovers and lower defensive rating rank higher).</p>
    </Card>
  )
}

function TrendCard({ id, season }: { id: number; season: string }) {
  const [stat, setStat] = useState('pts')
  const [win, setWin] = useState('5')
  const state = useApi(`trend:${id}:${season}:${stat}:${win}`, () => api.playerTrend(id, season, stat, Number(win)))
  const label = TREND_STATS.find((s) => s.value === stat)?.label ?? stat
  return (
    <Card title="Performance trend" subtitle={state.data?.method}
      actions={<>
        <Select label="Stat" value={stat} onChange={setStat} options={TREND_STATS} />
        <Select label="Window" value={win} onChange={setWin} options={['3', '5', '10', '15'].map((v) => ({ value: v, label: `${v} games` }))} />
      </>}>
      <Async state={state} loading={<Skeleton className="h-[280px]" />} compact>
        {(t) => t.points.length === 0 ? <EmptyState title="No games this season" /> : (
          <TrendChart points={t.points} isPct={PCT_STATS.has(stat)} statLabel={label} seasonAvg={t.season_avg} window={t.window} />
        )}
      </Async>
    </Card>
  )
}

const LOG_PAGE = 12
const logColumns: Column<GameLogEntry>[] = [
  { key: 'date', header: 'Date', cell: (g) => <Link className="hover:text-ball-300" to={`/matches/${g.game_id}`}>{date(g.date, { month: 'short', day: 'numeric' })}</Link> },
  { key: 'opp', header: 'Opp', cell: (g) => <span>{g.home === null ? 'vs' : g.home ? 'vs' : '@'} {g.opp}{g.home === null && <span className="ml-1 text-[10px] text-ink-400">(N)</span>}</span> },
  { key: 'wl', header: 'W/L', cell: (g) => <span className={g.wl === 'W' ? 'text-good' : 'text-bad'}>{g.wl}</span> },
  { key: 'min', header: 'MIN', align: 'right', cell: (g) => num(g.min, 0) },
  { key: 'pts', header: 'PTS', align: 'right', cell: (g) => <b className="text-ink-50">{g.pts}</b> },
  { key: 'reb', header: 'REB', align: 'right', cell: (g) => g.reb },
  { key: 'ast', header: 'AST', align: 'right', cell: (g) => g.ast },
  { key: 'fg', header: 'FG', align: 'right', cell: (g) => `${g.fgm}-${g.fga}`, hideBelow: 'sm' },
  { key: '3p', header: '3P', align: 'right', cell: (g) => `${g.fg3m}-${g.fg3a}`, hideBelow: 'sm' },
  { key: 'ft', header: 'FT', align: 'right', cell: (g) => `${g.ftm}-${g.fta}`, hideBelow: 'md' },
  { key: 'stl', header: 'STL', align: 'right', cell: (g) => g.stl, hideBelow: 'lg' },
  { key: 'blk', header: 'BLK', align: 'right', cell: (g) => g.blk, hideBelow: 'lg' },
  { key: 'tov', header: 'TOV', align: 'right', cell: (g) => g.tov, hideBelow: 'lg' },
  { key: 'pm', header: '+/-', align: 'right', cell: (g) => signed(g.plus_minus, 0), hideBelow: 'md' },
]

function GameLogCard({ id, season }: { id: number; season: string }) {
  const state = useApi(`gamelog:${id}:${season}`, () => api.playerGamelog(id, season))
  const [page, setPage] = useState(1)
  const [filter, setFilter] = useState<'all' | 'W' | 'L'>('all')
  return (
    <Card title="Game log" subtitle="Most recent first. Neutral-site games marked (N)."
      actions={<Segmented ariaLabel="Result filter" value={filter} onChange={(v) => { setFilter(v); setPage(1) }}
        options={[{ value: 'all', label: 'All' }, { value: 'W', label: 'Wins' }, { value: 'L', label: 'Losses' }]} />}>
      <Async state={state} compact>
        {(log) => {
          const rows = [...log.games].reverse().filter((g) => filter === 'all' || g.wl === filter)
          const pages = Math.max(1, Math.ceil(rows.length / LOG_PAGE))
          return rows.length === 0 ? <EmptyState title="No games for this filter" /> : (
            <>
              <DataTable columns={logColumns} rows={rows.slice((page - 1) * LOG_PAGE, page * LOG_PAGE)} rowKey={(g) => g.game_id} dense />
              <Pagination page={page} totalPages={pages} total={rows.length} pageSize={LOG_PAGE} onPage={setPage} />
            </>
          )
        }}
      </Async>
    </Card>
  )
}

export default function PlayerDetail() {
  const { playerId } = useParams()
  const id = Number(playerId)
  const { season, setSeason } = useSeason()
  const s = season!
  const navigate = useNavigate()
  const valid = Number.isInteger(id) && id > 0
  const profile = useApi(valid ? `player:${id}` : null, () => api.player(id))
  const seasonState = useApi(valid ? `pseason:${id}:${s}` : null, () => api.playerSeason(id, s))
  const adv = useApi(valid && seasonState.data ? `padv:${id}:${s}` : null, () => api.playerAdvanced(id, s))
  const insights = useApi(valid && seasonState.data ? `pins:${id}:${s}` : null, () => api.playerInsights(id, s))

  if (!valid) return <ErrorState error="Invalid player id" />
  const noSeason = seasonState.error?.code === 'player_season_not_found'

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <button onClick={() => navigate(-1)} className="inline-flex items-center gap-1.5 text-xs text-ink-400 hover:text-ink-50"><ArrowLeft size={14} /> Back</button>
        {seasonState.data && (
          <div className="flex flex-wrap gap-2">
            <Link to={`/shots?type=player&id=${id}`} className="inline-flex items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-850 px-3 py-1.5 text-xs font-medium text-ink-200 transition-colors hover:border-ball-500 hover:text-ball-300"><Target size={14} /> Shot chart</Link>
            <Link to={`/compare?ids=${id}`} className="inline-flex items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-850 px-3 py-1.5 text-xs font-medium text-ink-200 transition-colors hover:border-ball-500 hover:text-ball-300"><GitCompareArrows size={14} /> Compare</Link>
          </div>
        )}
      </div>
      <Async state={profile} loading={<Skeleton className="h-72" />}>
        {(p) => (
          <div className="space-y-6">
            <Bio p={p} s={seasonState.data} />
            {noSeason ? (
              <Card>
                <EmptyState title={`${p.name} did not play in ${s}`} hint={
                  <span className="flex flex-wrap justify-center gap-2 pt-1">
                    {p.seasons.map((ss) => <button key={ss} onClick={() => setSeason(ss)} className="rounded-md border border-ink-700 px-2 py-1 text-xs text-ink-200 hover:border-ball-500">View {ss}</button>)}
                  </span>
                } />
              </Card>
            ) : (
              <Async state={seasonState} loading={<Spinner label="Loading season" />}>
                {(ss) => (
                  <>
                    <PageHeader eyebrow={`${s} regular season`} title="Season statistics" />
                    <SeasonBlock s={ss} />
                    <div className="grid gap-6 xl:grid-cols-5">
                      <div className="xl:col-span-3"><TrendCard id={id} season={s} /></div>
                      <div className="xl:col-span-2"><Async state={adv} compact>{(a) => <PercentileCard a={a} />}</Async></div>
                    </div>
                    <Card title="Statistical insights" subtitle="Generated by the backend from this season's data; expand any insight to see its evidence.">
                      <Async state={insights} compact>{(r) => <InsightList insights={r.insights} method={r.method} />}</Async>
                    </Card>
                    <GameLogCard id={id} season={s} />
                  </>
                )}
              </Async>
            )}
          </div>
        )}
      </Async>
    </>
  )
}
