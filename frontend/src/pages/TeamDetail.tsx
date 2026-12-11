import { ArrowLeft, Target } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../api/endpoints'
import { Fact } from '../components/basketball'
import { FavoriteButton } from '../components/FavoriteButton'
import { InsightList } from '../components/InsightList'
import { DataTable, type Column } from '../components/ui/DataTable'
import {
  Async, Badge, Card, cx, EmptyState, ErrorState, HeroCard, Pagination, Segmented, Skeleton, StatTile, TeamChip,
} from '../components/ui/primitives'
import { useSeason } from '../context/SeasonContext'
import { useApi } from '../hooks/useApi'
import { AXIS, axisProps, DIVERGING, gridProps, tooltipProps } from '../lib/chartTheme'
import { date, metricValue, num, pct, shortDate, signed } from '../lib/format'
import type { PlayerListItem, TeamGame, TeamSplitStats } from '../types/api'

const METRIC_LABEL: Record<string, string> = {
  pts: 'Points per game', off_rating: 'Offensive rating', efg_pct: 'Effective FG%', ts_pct: 'True shooting %',
  fg_pct: 'FG%', fg3_pct: '3P%', ft_pct: 'FT%', fg3a: '3PA per game', ast: 'Assists per game', tov_pct: 'Turnover %',
  oreb_pct: 'Offensive rebound %', fta_rate: 'Free-throw rate', pace: 'Pace',
  opp_pts: 'Opponent points', def_rating: 'Defensive rating', opp_efg_pct: 'Opponent eFG%', opp_tov_pct: 'Forced turnover %',
  opp_oreb_pct: 'Opponent OREB%', opp_fta_rate: 'Opponent FT rate', dreb: 'Defensive rebounds', stl: 'Steals', blk: 'Blocks',
}
const RATIO_KEYS = new Set(['tov_pct']) // four-factors tov_pct is 0-1 in this endpoint

function SplitCard({ split, title }: { split: TeamSplitStats; title: string }) {
  return (
    <Card title={title} subtitle="League rank among 30 teams (1 = best) and league average">
      <ul className="space-y-2">
        {Object.entries(split.metrics).map(([k, m]) => {
          const fmt = (v: number | null) => (RATIO_KEYS.has(k) ? pct(v) : metricValue(k, v))
          const r = m.rank ?? 15
          return (
            <li key={k} className="grid grid-cols-[minmax(0,1fr)_4.5rem_5rem] items-center gap-3 text-sm sm:grid-cols-[minmax(0,1fr)_6rem_4.5rem_5rem]">
              <span className="truncate text-ink-200">{METRIC_LABEL[k] ?? k}</span>
              <span className="hidden h-1.5 overflow-hidden rounded-full bg-ink-800 sm:block" aria-hidden>
                <span className={cx('block h-full rounded-full', r <= 10 ? 'bg-ball-500' : r <= 20 ? 'bg-ink-600' : 'bg-info/70')} style={{ width: `${((31 - r) / 30) * 100}%` }} />
              </span>
              <span className="text-right">
                <span className="font-semibold tabular-nums text-ink-50">{fmt(m.value)}</span>
                <span className="block text-[10px] text-ink-400">avg {fmt(m.league_avg)}</span>
              </span>
              <span className="text-right"><Badge tone={r <= 5 ? 'brand' : r >= 26 ? 'info' : 'neutral'}>#{m.rank ?? '—'}</Badge></span>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

function MarginChart({ games }: { games: TeamGame[] }) {
  const data = games.map((g, i) => ({ ...g, n: i + 1 }))
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }} barCategoryGap={1}>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="n" {...axisProps} tickFormatter={(v) => `G${v}`} minTickGap={28} />
        <YAxis {...axisProps} width={40} />
        <ReferenceLine y={0} stroke={AXIS} />
        <Tooltip {...tooltipProps} labelFormatter={(_, p) => {
          const g = p?.[0]?.payload as TeamGame | undefined
          return g ? `${shortDate(g.date)} ${g.home === null ? 'vs' : g.home ? 'vs' : '@'} ${g.opponent} · ${g.pts}-${g.opp_pts}` : ''
        }} formatter={(v) => [signed(Number(v), 0), 'Margin']} />
        <Bar dataKey="margin" radius={2} isAnimationActive={false}>
          {data.map((g) => <Cell key={g.game_id} fill={g.margin > 0 ? DIVERGING.hot : DIVERGING.cold} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

const rosterCols: Column<PlayerListItem>[] = [
  { key: 'name', header: 'Player', cell: (p) => <span className="font-medium text-ink-50">{p.name}</span> },
  { key: 'pos', header: 'Pos', cell: (p) => p.position ?? '—' },
  { key: 'gp', header: 'GP', align: 'right', cell: (p) => p.gp },
  { key: 'min', header: 'MIN', align: 'right', cell: (p) => num(p.min) },
  { key: 'pts', header: 'PTS', align: 'right', cell: (p) => <b className="text-ink-50">{num(p.pts)}</b> },
  { key: 'reb', header: 'REB', align: 'right', cell: (p) => num(p.reb) },
  { key: 'ast', header: 'AST', align: 'right', cell: (p) => num(p.ast) },
  { key: 'fg', header: 'FG%', align: 'right', cell: (p) => pct(p.fg_pct), hideBelow: 'sm' },
  { key: '3p', header: '3P%', align: 'right', cell: (p) => pct(p.fg3_pct), hideBelow: 'sm' },
  { key: 'ts', header: 'TS%', align: 'right', cell: (p) => pct(p.ts_pct), hideBelow: 'md' },
]

const historyCols: Column<TeamGame>[] = [
  { key: 'date', header: 'Date', cell: (g) => date(g.date, { month: 'short', day: 'numeric' }) },
  { key: 'opp', header: 'Opponent', cell: (g) => <span className="flex items-center gap-2">{g.home === null ? <Badge>Neutral</Badge> : <span className="w-5 text-ink-400">{g.home ? 'vs' : '@'}</span>}<TeamChip abbr={g.opponent} /></span> },
  { key: 'res', header: 'Result', cell: (g) => <span className={g.wl === 'W' ? 'font-semibold text-good' : 'font-semibold text-bad'}>{g.wl}</span> },
  { key: 'score', header: 'Score', align: 'right', cell: (g) => `${g.pts}–${g.opp_pts}` },
  { key: 'margin', header: 'Margin', align: 'right', cell: (g) => signed(g.margin, 0) },
]

function History({ id, season }: { id: number; season: string }) {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [result, setResult] = useState<'' | 'W' | 'L'>('')
  const [venue, setVenue] = useState<'' | 'home' | 'away' | 'neutral'>('')
  const state = useApi(`tgames:${id}:${season}:${page}:${result}:${venue}`, () =>
    api.teamGames(id, season, { page, page_size: 10, result: result || undefined, venue: venue || undefined }))
  return (
    <Card title="Match history" subtitle="Most recent first"
      actions={<>
        <Segmented ariaLabel="Result" value={result} onChange={(v) => { setResult(v); setPage(1) }}
          options={[{ value: '', label: 'All' }, { value: 'W', label: 'W' }, { value: 'L', label: 'L' }]} />
        <Segmented ariaLabel="Venue" value={venue} onChange={(v) => { setVenue(v); setPage(1) }}
          options={[{ value: '', label: 'Any' }, { value: 'home', label: 'Home' }, { value: 'away', label: 'Away' }, { value: 'neutral', label: 'Neutral' }]} />
      </>}>
      <Async state={state} compact>
        {(p) => p.items.length === 0 ? <EmptyState title="No games match these filters" /> : (
          <>
            <DataTable columns={historyCols} rows={p.items} rowKey={(g) => g.game_id} onRowClick={(g) => navigate(`/matches/${g.game_id}`)} dense />
            <Pagination page={p.page} totalPages={p.total_pages} total={p.total} pageSize={p.page_size} onPage={setPage} />
          </>
        )}
      </Async>
    </Card>
  )
}

export default function TeamDetail() {
  const { teamId } = useParams()
  const id = Number(teamId)
  const valid = Number.isInteger(id) && id > 0
  const { season } = useSeason()
  const s = season!
  const navigate = useNavigate()
  const profile = useApi(valid ? `team:${id}:${s}` : null, () => api.team(id, s))
  const off = useApi(valid ? `toff:${id}:${s}` : null, () => api.teamSplit(id, s, 'offense'))
  const def = useApi(valid ? `tdef:${id}:${s}` : null, () => api.teamSplit(id, s, 'defense'))
  const allGames = useApi(valid ? `tgall:${id}:${s}` : null, () => api.teamGames(id, s, { page_size: 100, order: 'asc' }))
  const insights = useApi(valid ? `tins:${id}:${s}` : null, () => api.teamInsights(id, s))
  if (!valid) return <ErrorState error="Invalid team id" />

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <button onClick={() => navigate(-1)} className="inline-flex items-center gap-1.5 text-xs text-ink-400 hover:text-ink-50"><ArrowLeft size={14} /> Back</button>
        <Link to={`/shots?type=team&id=${id}`} className="inline-flex items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-850 px-3 py-1.5 text-xs font-medium text-ink-200 transition-colors hover:border-ball-500 hover:text-ball-300"><Target size={14} /> Team shot chart</Link>
      </div>
      <Async state={profile} loading={<Skeleton className="h-40" />}>
        {({ team, season: ts, roster }) => {
          const r = ts.record
          return (
            <div className="space-y-6">
              <HeroCard>
                <div className="flex flex-col gap-6 p-5 sm:p-7 md:pr-[30%] xl:flex-row xl:items-center">
                  <div className="flex items-center gap-4">
                    <TeamChip abbr={team.abbreviation} size="lg" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ball-400">{team.conference}ern Conference · {team.division}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-3">
                        <h1 className="font-display text-3xl font-bold uppercase leading-none tracking-tight text-ink-50 sm:text-5xl">{team.name}</h1>
                        <FavoriteButton kind="team" id={team.team_id} name={team.name} />
                      </div>
                      <p className="mt-1.5 text-sm text-ink-400">{s} regular season</p>
                    </div>
                  </div>
                  <div className="grid flex-1 grid-cols-3 gap-4 sm:grid-cols-6 xl:border-l xl:border-ink-700 xl:pl-6">
                    <Fact label="Record" value={`${r.wins}-${r.losses}`} />
                    <Fact label="Conf. seed" value={r.conference_rank ? `#${r.conference_rank}` : '—'} />
                    <Fact label="Home" value={r.home ?? '—'} />
                    <Fact label="Road" value={r.road ?? '—'} />
                    <Fact label="Last 10" value={r.last10 ?? '—'} />
                    <Fact label="Final streak" value={r.streak ?? '—'} />
                  </div>
                </div>
              </HeroCard>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
                <StatTile accent label="Points" value={num(ts.per_game?.pts)} sub="per game" />
                <StatTile label="Opp. points" value={num(ts.opp_pts_per_game)} sub="per game" />
                <StatTile label="Off. rating" value={num(ts.advanced?.off_rating)} sub="pts / 100 poss." />
                <StatTile label="Def. rating" value={num(ts.advanced?.def_rating)} sub="opp pts / 100 poss." />
                <StatTile label="Net rating" value={signed(ts.advanced?.net_rating)} />
                <StatTile label="Pace" value={num(ts.advanced?.pace)} sub="possessions / 48" />
              </div>
              <Card title="Game-by-game margin" subtitle="Each bar is one game in date order; orange = win, blue = loss">
                <Async state={allGames} loading={<Skeleton className="h-[220px]" />} compact>{(g) => <MarginChart games={g.items} />}</Async>
              </Card>
              <div className="grid gap-6 lg:grid-cols-2">
                <Async state={off} compact>{(sp) => <SplitCard split={sp} title="Offense" />}</Async>
                <Async state={def} compact>{(sp) => <SplitCard split={sp} title="Defense" />}</Async>
              </div>
              <Card title="Statistical insights" subtitle="Backend-generated; expand for evidence">
                <Async state={insights} compact>{(i) => <InsightList insights={i.insights} method={i.method} />}</Async>
              </Card>
              <div className="grid gap-6 xl:grid-cols-2">
                <Card title="Roster" subtitle="Players whose last team this season was this team, by minutes played">
                  {roster.length === 0 ? <EmptyState title="No roster data" /> :
                    <DataTable columns={rosterCols} rows={roster} rowKey={(p) => p.player_id} onRowClick={(p) => navigate(`/players/${p.player_id}`)} dense />}
                </Card>
                <History id={id} season={s} />
              </div>
            </div>
          )
        }}
      </Async>
    </>
  )
}
