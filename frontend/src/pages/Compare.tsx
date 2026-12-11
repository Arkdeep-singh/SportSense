import { Crown, GitCompareArrows, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../api/endpoints'
import { legendProps, PercentileRadar } from '../components/charts/Charts'
import { PlayerSearch } from '../components/PlayerSearch'
import { SaveComparison } from '../components/SaveComparison'
import { Async, Badge, Card, cx, EmptyState, PageHeader, Skeleton } from '../components/ui/primitives'
import { useSeason } from '../context/SeasonContext'
import { useApi } from '../hooks/useApi'
import { axisProps, gridProps, SERIES, tooltipProps } from '../lib/chartTheme'
import { metricValue, pct, percentileLabel } from '../lib/format'
import type { ComparePlayer, CompareResponse } from '../types/api'

const MAX = 5
const RADAR = [
  { key: 'pts', label: 'Scoring' }, { key: 'reb', label: 'Rebounding' }, { key: 'ast', label: 'Playmaking' },
  { key: 'ts_pct', label: 'Efficiency' }, { key: 'stl', label: 'Steals' }, { key: 'blk', label: 'Blocks' },
  { key: 'usg_pct', label: 'Usage' }, { key: 'net_rating', label: 'Net rating' },
]
const TABLE: { key: string; label: string; group: string }[] = [
  { key: 'min', label: 'Minutes', group: 'Per game' }, { key: 'pts', label: 'Points', group: 'Per game' },
  { key: 'reb', label: 'Rebounds', group: 'Per game' }, { key: 'ast', label: 'Assists', group: 'Per game' },
  { key: 'stl', label: 'Steals', group: 'Per game' }, { key: 'blk', label: 'Blocks', group: 'Per game' },
  { key: 'tov', label: 'Turnovers', group: 'Per game' },
  { key: 'fg_pct', label: 'FG%', group: 'Shooting' }, { key: 'fg3_pct', label: '3P%', group: 'Shooting' },
  { key: 'ft_pct', label: 'FT%', group: 'Shooting' }, { key: 'efg_pct', label: 'eFG%', group: 'Shooting' },
  { key: 'ts_pct', label: 'TS%', group: 'Shooting' },
  { key: 'usg_pct', label: 'Usage %', group: 'Advanced' }, { key: 'ast_pct', label: 'Assist %', group: 'Advanced' },
  { key: 'reb_pct', label: 'Rebound %', group: 'Advanced' }, { key: 'off_rating', label: 'Off. rating', group: 'Advanced' },
  { key: 'def_rating', label: 'Def. rating', group: 'Advanced' }, { key: 'net_rating', label: 'Net rating', group: 'Advanced' },
  { key: 'pie', label: 'PIE', group: 'Advanced' },
]

function reconcileSlots(prev: Map<number, number>, ids: number[]): Map<number, number> {
  const m = new Map([...prev].filter(([id]) => ids.includes(id)))
  for (const id of ids) {
    if (!m.has(id)) {
      const used = new Set(m.values())
      m.set(id, [0, 1, 2, 3, 4].find((s) => !used.has(s)) ?? 0)
    }
  }
  return m
}

/** Colour slots follow each player while they stay selected; removing one never repaints the others. */
function useSlots(ids: number[]): Map<number, number> {
  const [state, setState] = useState(() => ({ key: ids.join(','), slots: reconcileSlots(new Map(), ids) }))
  const key = ids.join(',')
  if (state.key !== key) {
    // Adjusting state while rendering (React's "derive from previous props" pattern)
    const next = { key, slots: reconcileSlots(state.slots, ids) }
    setState(next)
    return next.slots
  }
  return state.slots
}

function ShootingChart({ players, slots }: { players: ComparePlayer[]; slots: Map<number, number> }) {
  const metrics = [['fg_pct', 'FG%'], ['fg3_pct', '3P%'], ['ft_pct', 'FT%'], ['efg_pct', 'eFG%'], ['ts_pct', 'TS%']] as const
  const data = metrics.map(([k, label]) => ({
    label, ...Object.fromEntries(players.map((p) => [String(p.player_id), p.percentiles[k]?.value ?? null])),
  }))
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }} barGap={2} barCategoryGap="22%">
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="label" {...axisProps} />
        <YAxis {...axisProps} domain={[0, 1]} tickFormatter={(v) => `${Math.round(v * 100)}%`} width={44} />
        <Tooltip {...tooltipProps} formatter={(v, name) => [pct(typeof v === 'number' ? v : null), name]} />
        {players.map((p) => (
          <Bar key={p.player_id} dataKey={String(p.player_id)} name={p.name} fill={SERIES[slots.get(p.player_id) ?? 0]} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        ))}
        <Legend {...legendProps} />
      </BarChart>
    </ResponsiveContainer>
  )
}

function Results({ data, slots }: { data: CompareResponse; slots: Map<number, number> }) {
  const players = data.players
  const groups = [...new Set(TABLE.map((t) => t.group))]
  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Percentile profile" subtitle={`League percentile vs ${data.pool.size} qualified players`}>
          <PercentileRadar metrics={RADAR} series={players.map((p) => ({
            id: p.player_id, name: p.name,
            values: Object.fromEntries(RADAR.map((m) => [m.key, p.percentiles[m.key]?.percentile ?? null])),
          }))} />
          {players.some((p) => !p.qualified) && (
            <p className="text-[11px] text-ink-400">Players below the pool threshold are still placed against the pool for reference. {data.pool.definition}</p>
          )}
        </Card>
        <Card title="Shooting comparison" subtitle="Season percentages (NBA Stats)">
          <ShootingChart players={players} slots={slots} />
        </Card>
      </div>
      <Card title="Statistical comparison" subtitle="Crown = best value among the selected players for that metric (fewer turnovers and lower defensive rating are better). Small numbers are league percentiles.">
        <div className="-mx-5 overflow-x-auto px-5">
          <table className="w-full min-w-[560px] text-sm tabular-nums">
            <thead>
              <tr>
                <th className="sticky left-0 bg-ink-850 py-2 pr-3 text-left text-[11px] font-semibold uppercase tracking-wider text-ink-400">Metric</th>
                {players.map((p) => (
                  <th key={p.player_id} className="px-3 py-2 text-right">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-50">
                      <i className="size-2 rounded-full" style={{ background: SERIES[slots.get(p.player_id) ?? 0] }} />{p.name}
                    </span>
                    <span className="block text-[10px] font-normal text-ink-400">{p.team} · {p.gp} GP</span>
                  </th>
                ))}
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g}>
                <tr><td colSpan={players.length + 1} className="pt-4 pb-1 text-[11px] font-semibold uppercase tracking-wider text-ball-400">{g}</td></tr>
                {TABLE.filter((t) => t.group === g).map((t) => (
                  <tr key={t.key} className="border-t border-ink-800">
                    <td className="sticky left-0 bg-ink-850 py-2 pr-3 text-ink-200">{t.label}</td>
                    {players.map((p) => {
                      const pv = p.percentiles[t.key]
                      const lead = data.leaders[t.key]?.includes(p.player_id)
                      return (
                        <td key={p.player_id} className={cx('px-3 py-2 text-right', lead ? 'font-semibold text-ink-50' : 'text-ink-200')}>
                          <span className="inline-flex items-center gap-1">{lead && <Crown size={12} className="text-ball-400" aria-label="Leader" />}{metricValue(t.key, pv?.value)}</span>
                          <span className="block text-[10px] font-normal text-ink-400">{percentileLabel(pv?.percentile)} pct</span>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </Card>
    </div>
  )
}

export default function Compare() {
  const { season } = useSeason()
  const s = season!
  const [params, setParams] = useSearchParams()
  const ids = useMemo(() => [...new Set((params.get('ids') ?? '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, MAX), [params])
  const slots = useSlots(ids)
  const setIds = (next: number[]) => setParams(next.length ? { ids: next.join(',') } : {}, { replace: true })
  const state = useApi(ids.length >= 2 ? `compare:${s}:${ids.join(',')}` : null, () => api.compare(s, ids))
  const single = useApi(ids.length === 1 ? `player:${ids[0]}` : null, () => api.player(ids[0]))
  const names = new Map<number, string>([
    ...(state.data?.players.map((p) => [p.player_id, p.name] as [number, string]) ?? []),
    ...(single.data ? [[single.data.player_id, single.data.name] as [number, string]] : []),
  ])
  const missing = state.error?.code === 'player_season_not_found' ? (state.error.details as { missing_player_ids?: number[] })?.missing_player_ids ?? [] : []

  return (
    <>
      <PageHeader eyebrow={s} title="Player comparison" description="Select 2–5 players to compare per-game production, shooting, advanced metrics and league percentiles." />
      <Card className="mb-6">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <PlayerSearch className="w-full lg:max-w-sm" placeholder={ids.length >= MAX ? 'Maximum of 5 players' : 'Add a player…'}
            exclude={ids} onSelect={(p) => ids.length < MAX && setIds([...ids, p.player_id])} />
          <div className="flex flex-1 flex-wrap gap-2">
            {ids.map((id) => (
              <span key={id} className="inline-flex items-center gap-2 rounded-full border border-ink-700 bg-ink-800 py-1 pl-2.5 pr-1 text-xs text-ink-50">
                <i className="size-2 rounded-full" style={{ background: SERIES[slots.get(id) ?? 0] }} />
                <Link to={`/players/${id}`} className="hover:text-ball-300">{names.get(id) ?? `Player ${id}`}</Link>
                {missing.includes(id) && <Badge tone="bad">no {s} games</Badge>}
                <button aria-label={`Remove ${names.get(id) ?? id}`} onClick={() => setIds(ids.filter((x) => x !== id))} className="rounded-full p-0.5 text-ink-400 hover:bg-ink-700 hover:text-ink-50"><X size={13} /></button>
              </span>
            ))}
          </div>
          {state.data && ids.length >= 2 && (
            <SaveComparison key={ids.join(',') + s} season={s} playerIds={ids}
              defaultName={state.data.players.map((p) => p.name.split(' ').slice(-1)[0]).join(' vs ')} />
          )}
        </div>
      </Card>
      {ids.length < 2 ? (
        <Card><EmptyState icon={<GitCompareArrows size={18} />} title={ids.length === 0 ? 'Add at least two players to compare' : 'Add one more player'} hint="Search by name above. Players must have played in the selected season." /></Card>
      ) : (
        <Async state={state} loading={<div className="grid gap-6 xl:grid-cols-2"><Skeleton className="h-96" /><Skeleton className="h-96" /></div>}>
          {(d) => <Results data={d} slots={slots} />}
        </Async>
      )}
    </>
  )
}
