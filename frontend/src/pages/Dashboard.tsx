import { CalendarDays, Crown, Flame, Shield, TrendingUp, Users } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/endpoints'
import { LeaderList, StandingsTable, statLabel } from '../components/basketball'
import { DivergingBars, TeamScatter } from '../components/charts/Charts'
import { Async, Card, PageHeader, Skeleton, StatTile } from '../components/ui/primitives'
import { YourFavorites } from '../components/YourFavorites'
import { useSeason } from '../context/SeasonContext'
import { useApi } from '../hooks/useApi'
import { int, num, pct, signed } from '../lib/format'
import type { DashboardSummary } from '../types/api'

function Loading() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-24" />)}</div>
      <div className="grid gap-6 lg:grid-cols-3">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-80" />)}</div>
    </div>
  )
}

function AveragesCard({ d }: { d: DashboardSummary }) {
  const a = d.averages
  const items: [string, string][] = [
    ['Points / team game', num(a.per_team_game.pts)],
    ['Combined points / game', num(a.avg_total_points)],
    ['Pace', num(a.advanced.pace)],
    ['Offensive rating', num(a.advanced.off_rating)],
    ['FG%', pct(a.per_team_game.fg_pct)],
    ['3P%', pct(a.per_team_game.fg3_pct)],
    ['FT%', pct(a.per_team_game.ft_pct)],
    ['3PA share of FGA', pct(a.per_team_game.fg3a_rate)],
    ['Assists / team game', num(a.per_team_game.ast)],
    ['Home win %', pct(a.home_win_pct)],
  ]
  return (
    <Card title="League averages" subtitle={`${d.season} · per team game unless noted`}>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
        {items.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-2 border-b border-ink-800 pb-2">
            <dt className="text-xs text-ink-400">{k}</dt>
            <dd className="font-display text-sm font-semibold tabular-nums text-ink-50">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-[11px] leading-relaxed text-ink-400">
        {a.method} Home win % excludes {a.neutral_site_games} neutral-site games.
      </p>
    </Card>
  )
}

export default function Dashboard() {
  const { season } = useSeason()
  const s = season!
  const state = useApi(`dashboard:${s}`, () => api.dashboard(s, 10))
  const navigate = useNavigate()

  return (
    <>
      <PageHeader eyebrow={`NBA regular season ${s}`} title="League overview"
        description="Season totals, statistical leaders and standings computed from NBA Stats data stored in Firestore." />
      <YourFavorites />
      <Async state={state} loading={<Loading />}>
        {(d) => {
          const all = [...d.standings.east, ...d.standings.west]
          const scatter = all.filter((t) => t.pts !== null && t.opp_pts !== null).map((t) => ({
            team_id: t.team_id, abbreviation: t.abbreviation ?? '', x: t.pts!, y: t.opp_pts!, wins: t.wins, losses: t.losses,
          }))
          const avgX = scatter.reduce((a, t) => a + t.x, 0) / scatter.length
          const avgY = scatter.reduce((a, t) => a + t.y, 0) / scatter.length
          const net = all.filter((t) => t.net_rating !== null)
            .map((t) => ({ id: t.team_id, label: t.abbreviation ?? '', value: t.net_rating! }))
            .sort((a, b) => b.value - a.value)
          return (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <StatTile label="Games" value={int(d.summary.games)} icon={<CalendarDays size={16} />} />
                <StatTile label="Teams" value={int(d.summary.teams)} icon={<Shield size={16} />} />
                <StatTile label="Players" value={int(d.summary.players)} sub="appeared in ≥1 game" icon={<Users size={16} />} />
                <StatTile label="Total points" value={int(d.summary.total_points)} icon={<Flame size={16} />} />
                <StatTile accent label="Best record" value={d.summary.best_record.abbreviation}
                  sub={`${d.summary.best_record.wins}-${d.summary.best_record.losses}`} icon={<Crown size={16} />} />
                <StatTile label="Best net rating" value={d.summary.best_net_rating.abbreviation}
                  sub={`${signed(d.summary.best_net_rating.net_rating)} per 100 poss.`} icon={<TrendingUp size={16} />} />
              </div>

              <div className="grid gap-6 lg:grid-cols-3">
                {(['pts', 'reb', 'ast'] as const).map((k) => (
                  <Card key={k} title={`${statLabel(k)} per game`} subtitle={d.leaders[k].qualification}>
                    <LeaderList board={d.leaders[k]} />
                  </Card>
                ))}
              </div>

              <div className="grid gap-6 xl:grid-cols-5">
                <Card className="xl:col-span-3" title="Points scored vs allowed per game"
                  subtitle="Each dot is a team; dashed lines are league averages. Top-right = outscores opponents. Click a team for details.">
                  <TeamScatter teams={scatter} avgX={avgX} avgY={avgY} xLabel="Points scored" yLabel="Points allowed" yReversed
                    onSelect={(id) => navigate(`/teams/${id}`)} />
                </Card>
                <div className="xl:col-span-2"><AveragesCard d={d} /></div>
              </div>

              <Card title="Net rating by team" subtitle="Point differential per 100 possessions (NBA Stats); orange = outscored opponents, blue = outscored by them. Click a bar for team details.">
                <DivergingBars data={net} valueLabel="Net rating" onSelect={(id) => navigate(`/teams/${id}`)} />
              </Card>

              <div className="grid gap-6 lg:grid-cols-2">
                <Card title="Eastern Conference" subtitle="Highlighted: top-6 seeds" bodyClass="pt-2"><StandingsTable rows={d.standings.east} conference="East" compact /></Card>
                <Card title="Western Conference" subtitle="Highlighted: top-6 seeds" bodyClass="pt-2"><StandingsTable rows={d.standings.west} conference="West" compact /></Card>
              </div>
            </div>
          )
        }}
      </Async>
    </>
  )
}
