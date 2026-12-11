import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api/endpoints'
import { StandingsTable } from '../components/basketball'
import { TeamScatter } from '../components/charts/Charts'
import { DataTable, type Column } from '../components/ui/DataTable'
import { Async, Card, PageHeader, Segmented, Skeleton, TeamChip } from '../components/ui/primitives'
import { useSeason } from '../context/SeasonContext'
import { useApi } from '../hooks/useApi'
import { num, signed } from '../lib/format'
import type { Standings, StandingRow, Team } from '../types/api'

type Tab = 'standings' | 'rankings' | 'directory'
type RankRow = StandingRow & { conf: string; rPts: number; rOpp: number; rNet: number }

function rankBy(rows: StandingRow[], f: (r: StandingRow) => number | null, higherBetter: boolean) {
  const vals = rows.map(f)
  return (r: StandingRow) => {
    const v = f(r)
    if (v === null) return 0
    return 1 + vals.filter((x) => x !== null && (higherBetter ? x > v : x < v)).length
  }
}

function Rankings({ st }: { st: Standings }) {
  const navigate = useNavigate()
  const [sort, setSort] = useState<'rNet' | 'rPts' | 'rOpp'>('rNet')
  const rows = useMemo<RankRow[]>(() => {
    const all = [...st.east.map((r) => ({ ...r, conf: 'East' })), ...st.west.map((r) => ({ ...r, conf: 'West' }))]
    const pts = rankBy(all, (r) => r.pts, true)
    const opp = rankBy(all, (r) => r.opp_pts, false)
    const net = rankBy(all, (r) => r.net_rating, true)
    return all.map((r) => ({ ...r, rPts: pts(r), rOpp: opp(r), rNet: net(r) }))
  }, [st])
  const sorted = [...rows].sort((a, b) => a[sort] - b[sort])
  const rankCell = (rank: number, value: string) => (
    <span className="inline-flex items-center justify-end gap-2">
      <span className="tabular-nums text-ink-50">{value}</span>
      <span className={rank <= 5 ? 'w-7 rounded bg-ball-500/15 px-1 text-center text-[11px] font-semibold text-ball-300' : rank >= 26 ? 'w-7 rounded bg-info/15 px-1 text-center text-[11px] font-semibold text-info' : 'w-7 text-center text-[11px] text-ink-400'}>{rank}</span>
    </span>
  )
  const cols: Column<RankRow>[] = [
    { key: 'team', header: 'Team', cell: (r) => <span className="flex items-center gap-2.5"><TeamChip abbr={r.abbreviation} /><span className="hidden font-medium text-ink-50 sm:inline">{r.name}</span></span> },
    { key: 'conf', header: 'Conf', cell: (r) => r.conf, hideBelow: 'md' },
    { key: 'rec', header: 'W-L', align: 'right', cell: (r) => `${r.wins}-${r.losses}` },
    { key: 'rPts', header: 'Offense · PTS', align: 'right', sortable: true, cell: (r) => rankCell(r.rPts, num(r.pts)) },
    { key: 'rOpp', header: 'Defense · OPP PTS', align: 'right', sortable: true, cell: (r) => rankCell(r.rOpp, num(r.opp_pts)) },
    { key: 'rNet', header: 'Net rating', align: 'right', sortable: true, cell: (r) => rankCell(r.rNet, signed(r.net_rating)) },
  ]
  const avgX = rows.reduce((a, r) => a + (r.pts ?? 0), 0) / rows.length
  const avgY = rows.reduce((a, r) => a + (r.opp_pts ?? 0), 0) / rows.length
  return (
    <div className="grid gap-6 xl:grid-cols-5">
      <Card className="xl:col-span-3" title="League rankings" subtitle="Rank 1 = best. Click a column to sort; open a team for its full offensive and defensive profile.">
        <DataTable columns={cols} rows={sorted} rowKey={(r) => r.team_id} sort={sort} order="asc"
          onSort={(k) => setSort(k as typeof sort)} onRowClick={(r) => navigate(`/teams/${r.team_id}`)} dense />
      </Card>
      <Card className="xl:col-span-2" title="Offense vs defense" subtitle="Points scored vs allowed per game; dashed lines = league average">
        <TeamScatter teams={rows.filter((r) => r.pts !== null && r.opp_pts !== null).map((r) => ({ team_id: r.team_id, abbreviation: r.abbreviation ?? '', x: r.pts!, y: r.opp_pts!, wins: r.wins, losses: r.losses }))}
          avgX={avgX} avgY={avgY} xLabel="Points scored" yLabel="Points allowed" yReversed onSelect={(id) => navigate(`/teams/${id}`)} />
      </Card>
    </div>
  )
}

function Directory({ teams, st }: { teams: Team[]; st: Standings }) {
  const rec = new Map([...st.east, ...st.west].map((r) => [r.team_id, r]))
  const groups = ['East', 'West'].map((conf) => ({ conf, divisions: [...new Set(teams.filter((t) => t.conference === conf).map((t) => t.division))] }))
  return (
    <div className="space-y-8">
      {groups.map((g) => (
        <section key={g.conf}>
          <h2 className="mb-3 font-display text-lg font-semibold text-ink-50">{g.conf}ern Conference</h2>
          <div className="grid gap-4 md:grid-cols-3">
            {g.divisions.map((d) => (
              <Card key={d} title={`${d} Division`} bodyClass="pt-2">
                <ul className="divide-y divide-ink-800">
                  {teams.filter((t) => t.division === d).sort((a, b) => (rec.get(b.team_id)?.win_pct ?? 0) - (rec.get(a.team_id)?.win_pct ?? 0)).map((t) => {
                    const r = rec.get(t.team_id)
                    return (
                      <li key={t.team_id}>
                        <Link to={`/teams/${t.team_id}`} className="flex items-center gap-3 py-2.5 hover:text-ball-300">
                          <TeamChip abbr={t.abbreviation} size="md" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-ink-50">{t.name}</span>
                            <span className="block text-[11px] text-ink-400">Founded {t.year_founded ?? '—'} · {t.city}</span>
                          </span>
                          {r && <span className="text-right text-xs tabular-nums text-ink-200">{r.wins}-{r.losses}<span className="block text-[10px] text-ink-400">#{r.conference_rank} {g.conf}</span></span>}
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </Card>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

export default function Teams() {
  const { season } = useSeason()
  const s = season!
  const [params, setParams] = useSearchParams()
  const tab = (['standings', 'rankings', 'directory'].includes(params.get('tab') ?? '') ? params.get('tab') : 'standings') as Tab
  const standings = useApi(`standings:${s}`, () => api.standings(s))
  const teams = useApi('teams', api.teams)

  return (
    <>
      <PageHeader eyebrow={s} title="Teams" description="Standings, league rankings and the full team directory."
        actions={<Segmented ariaLabel="Teams view" value={tab} onChange={(v) => setParams({ tab: v }, { replace: true })}
          options={[{ value: 'standings', label: 'Standings' }, { value: 'rankings', label: 'Rankings' }, { value: 'directory', label: 'Directory' }]} />} />
      <Async state={standings} loading={<Skeleton className="h-96" />}>
        {(st) => tab === 'standings' ? (
          <div className="grid gap-6 xl:grid-cols-2">
            <Card title="Eastern Conference" subtitle="Highlighted: top-6 seeds" bodyClass="pt-2"><StandingsTable rows={st.east} conference="East" /></Card>
            <Card title="Western Conference" subtitle="Highlighted: top-6 seeds" bodyClass="pt-2"><StandingsTable rows={st.west} conference="West" /></Card>
          </div>
        ) : tab === 'rankings' ? <Rankings st={st} /> : (
          <Async state={teams}>{(t) => <Directory teams={t} st={st} />}</Async>
        )}
      </Async>
    </>
  )
}
