import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, type ShotEntity } from '../api/endpoints'
import { DistanceCharts, ZoneChart } from '../components/charts/Charts'
import { CourtLegend, ShotCourt, type CourtMode } from '../components/charts/ShotCourt'
import { PlayerSearch } from '../components/PlayerSearch'
import { DataTable, type Column } from '../components/ui/DataTable'
import { Async, Card, EmptyState, PageHeader, Segmented, Select, Skeleton, StatTile } from '../components/ui/primitives'
import { useSeason } from '../context/SeasonContext'
import { useApi } from '../hooks/useApi'
import { int, num, pct, signed } from '../lib/format'
import type { ZoneComparison } from '../types/api'

type Kind = 'player' | 'team' | 'league'
const ENTITY: Record<Kind, ShotEntity> = { player: 'players', team: 'teams', league: 'league' }

const zoneCols: Column<ZoneComparison>[] = [
  { key: 'zone', header: 'Zone', cell: (z) => <span className="font-medium text-ink-50">{z.zone}</span> },
  { key: 'fg', header: 'FGM-FGA', align: 'right', cell: (z) => `${int(z.fgm)}-${int(z.fga)}` },
  { key: 'pct', header: 'FG%', align: 'right', cell: (z) => pct(z.fg_pct) },
  { key: 'lg', header: 'League', align: 'right', cell: (z) => pct(z.league_fg_pct), hideBelow: 'sm' },
  { key: 'diff', header: '± League', align: 'right', cell: (z) => <span className={(z.fg_pct_diff ?? 0) >= 0 ? 'text-ball-300' : 'text-info'}>{signed(z.fg_pct_diff, 1, true)}</span> },
  { key: 'freq', header: 'Share', align: 'right', cell: (z) => pct(z.freq), hideBelow: 'md' },
  { key: 'pps', header: 'Pts/shot', align: 'right', cell: (z) => num(z.points_per_shot, 2), hideBelow: 'md', title: 'Shot value × FG% (excludes free throws)' },
]

export default function Shots() {
  const { season } = useSeason()
  const s = season!
  const [params, setParams] = useSearchParams()
  const kind = (['player', 'team', 'league'].includes(params.get('type') ?? '') ? params.get('type') : 'league') as Kind
  const id = kind === 'league' ? null : Number(params.get('id')) || null
  const [mode, setMode] = useState<CourtMode>('frequency')
  const [minA, setMinA] = useState('3')
  const teams = useApi('teams', api.teams)

  const ready = kind === 'league' || id !== null
  const e = ENTITY[kind]
  const profile = useApi(ready ? `shots:${e}:${id}:${s}` : null, () => api.shots(e, id, s))
  const league = useApi(`shots:league:null:${s}`, () => api.shots('league', null, s))
  const zones = useApi(ready ? `zones:${e}:${id}:${s}` : null, () => api.shotZones(e, id, s))
  const dist = useApi(ready ? `dist:${e}:${id}:${s}` : null, () => api.shotDistance(e, id, s))
  const label = profile.data?.name ?? 'Selection'

  return (
    <>
      <PageHeader eyebrow={s} title="Shot analysis" description="Shot locations from NBA shot-chart data, aggregated to 2×2 ft cells. Compare any player or team with league-wide accuracy."
        actions={<Segmented ariaLabel="Shot chart subject" value={kind} onChange={(v) => setParams(v === 'league' ? {} : { type: v }, { replace: true })}
          options={[{ value: 'league', label: 'League' }, { value: 'team', label: 'Team' }, { value: 'player', label: 'Player' }]} />} />

      {kind !== 'league' && (
        <Card className="mb-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            {kind === 'player' ? (
              <PlayerSearch className="w-full sm:max-w-sm" placeholder="Choose a player…" onSelect={(p) => setParams({ type: 'player', id: String(p.player_id) }, { replace: true })} />
            ) : (
              <Select className="w-full sm:max-w-xs" label="Team" value={id ? String(id) : ''} onChange={(v) => setParams({ type: 'team', id: v }, { replace: true })}
                options={[{ value: '', label: 'Choose a team…' }, ...(teams.data ?? []).map((t) => ({ value: String(t.team_id), label: t.name }))]} />
            )}
            {profile.data && <p className="text-sm text-ink-400">Showing <b className="text-ink-50">{profile.data.name}</b>{profile.data.teams && profile.data.teams.length > 0 ? ` · ${profile.data.teams.join(', ')}` : ''}</p>}
          </div>
        </Card>
      )}

      {!ready ? (
        <Card><EmptyState title={kind === 'player' ? 'Choose a player to load their shot chart' : 'Choose a team to load its shot chart'} /></Card>
      ) : (
        <Async state={profile} loading={<div className="grid gap-6 lg:grid-cols-2"><Skeleton className="h-[480px]" /><Skeleton className="h-[480px]" /></div>}>
          {(p) => (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
                <StatTile accent label="Field goals" value={`${int(p.totals.fgm)}/${int(p.totals.fga)}`} sub={`${pct(p.totals.fg_pct)} FG`} />
                <StatTile label="2-pointers" value={pct(p.totals.fg2_pct)} sub={`${int(p.totals.fg2m)}/${int(p.totals.fg2a)}`} />
                <StatTile label="3-pointers" value={pct(p.totals.fg3_pct)} sub={`${int(p.totals.fg3m)}/${int(p.totals.fg3a)}`} />
                <StatTile label="eFG%" value={pct(p.totals.efg_pct)} sub="(FGM + 0.5·3PM) / FGA" />
                <StatTile label="3PA share" value={pct(p.totals.fga ? p.totals.fg3a / p.totals.fga : null)}
                  sub={league.data && kind !== 'league' ? `League ${pct(league.data.totals.fg3a / league.data.totals.fga)}` : 'of all attempts'} />
                <StatTile label="Avg. distance" value={`${num(p.totals.avg_distance_ft)} ft`}
                  sub={league.data && kind !== 'league' ? `League ${num(league.data.totals.avg_distance_ft)} ft` : 'from the rim'} />
              </div>

              <div className="grid gap-6 xl:grid-cols-5">
                <Card className="xl:col-span-3" title={mode === 'frequency' ? 'Where shots come from' : 'Accuracy vs league average'}
                  subtitle={`${label} · ${int(p.totals.fga - p.totals.grid_excluded_fga)} attempts plotted (${int(p.totals.grid_excluded_fga)} long heaves excluded from the court view)`}
                  actions={<>
                    <Segmented ariaLabel="Court view" value={mode} onChange={setMode}
                      options={[{ value: 'frequency', label: 'Frequency' }, { value: 'efficiency', label: 'FG% vs league' }]} />
                    {mode === 'efficiency' && (
                      <Select label="Min. attempts" value={minA} onChange={setMinA} options={['1', '3', '5', '10', '25'].map((v) => ({ value: v, label: `${v}+` }))} />
                    )}
                  </>}>
                  {p.grid.length === 0 ? <EmptyState title="No located shots" /> : (
                    <>
                      <ShotCourt grid={p.grid} leagueGrid={league.data?.grid} mode={mode} minAttempts={Number(minA)} />
                      <div className="mt-3 flex justify-center"><CourtLegend mode={mode} minAttempts={Number(minA)} /></div>
                      {mode === 'efficiency' && kind === 'league' && <p className="mt-2 text-center text-[11px] text-ink-400">League compared with itself is neutral everywhere; choose a team or player to see differences.</p>}
                    </>
                  )}
                </Card>
                <Card className="xl:col-span-2" title="FG% by zone" subtitle="Selection vs league; Backcourt omitted from the chart">
                  <Async state={zones} compact loading={<Skeleton className="h-[300px]" />}>
                    {(z) => <ZoneChart zones={z.zones} entityLabel={kind === 'league' ? 'NBA' : label} />}
                  </Async>
                </Card>
              </div>

              <Card title="Zone breakdown" subtitle="Points per shot = shot value × FG% (free throws and and-ones excluded)">
                <Async state={zones} compact>
                  {(z) => <DataTable columns={zoneCols} rows={z.zones} rowKey={(r) => r.zone} dense />}
                </Async>
              </Card>

              <Card title="Distance profile" subtitle={dist.data ? `Average shot distance ${num(dist.data.avg_distance_ft)} ft · 2-ft bins (0–36 ft shown)` : undefined}>
                <Async state={dist} compact loading={<Skeleton className="h-[240px]" />}>
                  {(d) => <DistanceCharts bins={d.bins} entityLabel={kind === 'league' ? 'NBA' : label} showLeague={kind !== 'league'} />}
                </Async>
              </Card>

              <Card title="Shot types" subtitle="Ten most frequent NBA play-by-play action types">
                <DataTable columns={[
                  { key: 'a', header: 'Action', cell: (r: (typeof p.action_types)[number]) => r.action },
                  { key: 'fga', header: 'FGA', align: 'right', cell: (r) => int(r.fga) },
                  { key: 'fgm', header: 'FGM', align: 'right', cell: (r) => int(r.fgm) },
                  { key: 'pct', header: 'FG%', align: 'right', cell: (r) => pct(r.fg_pct) },
                  { key: 'share', header: 'Share', align: 'right', cell: (r) => pct(r.fga / p.totals.fga), hideBelow: 'sm' },
                ]} rows={p.action_types} rowKey={(r) => r.action} dense />
              </Card>
            </div>
          )}
        </Async>
      )}
    </>
  )
}
