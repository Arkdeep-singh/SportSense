import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar,
  RadarChart, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis,
} from 'recharts'
import { AXIS, axisProps, BRAND, DIVERGING, GRID, gridProps, LEAGUE, MUTED, POINT, SERIES, SURFACE, TEXT, tooltipProps } from '../../lib/chartTheme'
import { num, pct, shortDate } from '../../lib/format'
import type { DistanceComparison, PeriodShooting, TrendPoint, ZoneComparison } from '../../types/api'

const pctTick = (v: number) => `${Math.round(v * 100)}%`
/** Legend text uses the text colour; only the swatch carries series colour. */
export const legendProps = {
  wrapperStyle: { fontSize: 12, paddingTop: 8 }, iconType: 'circle' as const, iconSize: 8,
  formatter: (value: string) => <span style={{ color: TEXT }}>{value}</span>,
}

/** Per-game values (dots) + trailing rolling average (line) + season average reference. */
export function TrendChart({ points, isPct, statLabel, seasonAvg, window }: {
  points: TrendPoint[]; isPct: boolean; statLabel: string; seasonAvg: number | null; window: number
}) {
  const fmt = (v: number | null) => (isPct ? pct(v) : num(v))
  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="game_number" {...axisProps} tickFormatter={(v) => `G${v}`} minTickGap={24} />
        <YAxis {...axisProps} tickFormatter={isPct ? pctTick : undefined} width={44} domain={isPct ? [0, 1] : ['auto', 'auto']} />
        <Tooltip
          {...tooltipProps}
          labelFormatter={(_, p) => {
            const d = p?.[0]?.payload as TrendPoint | undefined
            return d ? `Game ${d.game_number} · ${shortDate(d.date)} vs ${d.opp}` : ''
          }}
          formatter={(v, name) => [fmt(typeof v === 'number' ? v : null), name]}
        />
        {seasonAvg !== null && (
          <ReferenceLine y={seasonAvg} stroke={MUTED} strokeDasharray="4 4"
            label={{ value: `Season ${fmt(seasonAvg)}`, fill: MUTED, fontSize: 11, position: 'insideTopRight' }} />
        )}
        <Line dataKey="value" name={statLabel} stroke={POINT} strokeWidth={0} isAnimationActive={false}
          dot={{ r: 3, fill: POINT, stroke: 'none' }} activeDot={{ r: 5, fill: TEXT, stroke: SURFACE, strokeWidth: 2 }} connectNulls={false} />
        <Line dataKey="rolling_avg" name={`${window}-game avg`} stroke={BRAND} strokeWidth={2} dot={false} isAnimationActive={false} connectNulls />
        <Legend {...legendProps} />
      </LineChart>
    </ResponsiveContainer>
  )
}

/** Percentile radar for 1-5 players. Identity is also carried by the legend and the table beside it. */
export function PercentileRadar({ metrics, series }: {
  metrics: { key: string; label: string }[]
  series: { id: number; name: string; values: Record<string, number | null> }[]
}) {
  const data = metrics.map((m) => ({
    metric: m.label,
    ...Object.fromEntries(series.map((s) => [String(s.id), s.values[m.key] ?? 0])),
  }))
  return (
    <ResponsiveContainer width="100%" height={360}>
      <RadarChart data={data} outerRadius="72%">
        <PolarGrid stroke={GRID} />
        <PolarAngleAxis dataKey="metric" tick={{ fill: AXIS, fontSize: 11 }} />
        <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
        {series.map((s, i) => (
          <Radar key={s.id} name={s.name} dataKey={String(s.id)} stroke={SERIES[i]} strokeWidth={2}
            fill={SERIES[i]} fillOpacity={series.length > 2 ? 0.08 : 0.16} isAnimationActive={false} />
        ))}
        <Tooltip {...tooltipProps} formatter={(v, name) => [`${Math.round(Number(v))}th pct`, name]} />
        <Legend {...legendProps} />
      </RadarChart>
    </ResponsiveContainer>
  )
}

/** FG% by zone: entity vs league (2 series). */
export function ZoneChart({ zones, entityLabel }: { zones: ZoneComparison[]; entityLabel: string }) {
  const data = zones.filter((z) => z.zone !== 'Backcourt').map((z) => ({ ...z, name: z.zone.replace(' (Non-RA)', '') }))
  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 8 }} barGap={2} barCategoryGap="28%">
        <CartesianGrid {...gridProps} horizontal={false} vertical />
        <XAxis type="number" {...axisProps} domain={[0, 1]} tickFormatter={pctTick} />
        <YAxis type="category" dataKey="name" {...axisProps} width={118} />
        <Tooltip
          {...tooltipProps}
          formatter={(v, name) => [pct(Number(v)), name]}
          labelFormatter={(label, p) => {
            const z = p?.[0]?.payload as ZoneComparison | undefined
            return z ? `${label} · ${z.fgm}/${z.fga} (${pct(z.freq)} of shots)` : String(label)
          }}
        />
        <Bar dataKey="fg_pct" name={entityLabel} fill={SERIES[0]} radius={[0, 4, 4, 0]} isAnimationActive={false} />
        <Bar dataKey="league_fg_pct" name="League" fill={LEAGUE} radius={[0, 4, 4, 0]} isAnimationActive={false} />
        <Legend {...legendProps} />
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Shot share and accuracy by distance: two separate single-axis charts (no dual axis). */
export function DistanceCharts({ bins, entityLabel, showLeague }: { bins: DistanceComparison[]; entityLabel: string; showLeague: boolean }) {
  const data = bins.filter((b) => b.ft <= 36)
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <div>
        <p className="mb-2 text-xs font-medium text-ink-400">Share of attempts by distance</p>
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }} barGap={2}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="ft" {...axisProps} tickFormatter={(v) => `${v}ft`} />
            <YAxis {...axisProps} tickFormatter={pctTick} width={44} />
            <Tooltip {...tooltipProps} labelFormatter={(_, p) => (p?.[0]?.payload as DistanceComparison | undefined)?.label ?? ''}
              formatter={(v, name) => [pct(Number(v)), name]} />
            <Bar dataKey="freq" name={entityLabel} fill={SERIES[0]} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            {showLeague && <Bar dataKey="league_freq" name="League" fill={LEAGUE} radius={[4, 4, 0, 0]} isAnimationActive={false} />}
            {showLeague && <Legend {...legendProps} />}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div>
        <p className="mb-2 text-xs font-medium text-ink-400">FG% by distance</p>
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="ft" {...axisProps} tickFormatter={(v) => `${v}ft`} />
            <YAxis {...axisProps} domain={[0, 1]} tickFormatter={pctTick} width={44} />
            <Tooltip {...tooltipProps} labelFormatter={(_, p) => {
              const b = p?.[0]?.payload as DistanceComparison | undefined
              return b ? `${b.label} · ${b.fgm}/${b.fga}` : ''
            }} formatter={(v, name) => [pct(typeof v === 'number' ? v : null), name]} />
            <Line dataKey="fg_pct" name={entityLabel} stroke={SERIES[0]} strokeWidth={2} dot={{ r: 3 }} connectNulls isAnimationActive={false} />
            {showLeague && <Line dataKey="league_fg_pct" name="League" stroke={LEAGUE} strokeWidth={2} strokeDasharray="4 3" dot={false} isAnimationActive={false} />}
            {showLeague && <Legend {...legendProps} />}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

/** Field-goal points by period for both teams. */
export function PeriodChart({ home, away, homeLabel, awayLabel }: {
  home: PeriodShooting[]; away: PeriodShooting[]; homeLabel: string; awayLabel: string
}) {
  const periods = [...new Set([...home, ...away].map((p) => p.period))].sort((a, b) => a - b)
  const data = periods.map((p) => ({
    label: p <= 4 ? `Q${p}` : `OT${p - 4}`,
    home: home.find((x) => x.period === p)?.fg_points ?? 0,
    away: away.find((x) => x.period === p)?.fg_points ?? 0,
  }))
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }} barGap={2}>
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="label" {...axisProps} />
        <YAxis {...axisProps} width={40} />
        <Tooltip {...tooltipProps} formatter={(v, name) => [`${v} FG pts`, name]} />
        <Bar dataKey="away" name={awayLabel} fill={SERIES[1]} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        <Bar dataKey="home" name={homeLabel} fill={SERIES[0]} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        <Legend {...legendProps} />
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Team scatter (one series) with league-average quadrant lines. yReversed puts "better" at the top. */
export function TeamScatter({ teams, avgX, avgY, xLabel, yLabel, yReversed, onSelect, highlightId }: {
  teams: { team_id: number; abbreviation: string; x: number; y: number; wins: number; losses: number }[]
  avgX: number; avgY: number; xLabel: string; yLabel: string; yReversed?: boolean
  onSelect?: (id: number) => void; highlightId?: number
}) {
  return (
    <ResponsiveContainer width="100%" height={320}>
      <ScatterChart margin={{ top: 8, right: 16, bottom: 8, left: -4 }}>
        <CartesianGrid {...gridProps} vertical />
        <XAxis type="number" dataKey="x" name={xLabel} {...axisProps} domain={['dataMin - 1', 'dataMax + 1']}
          tickFormatter={(v) => Number(v).toFixed(0)}
          label={{ value: `${xLabel} →`, position: 'insideBottomRight', offset: -4, fill: MUTED, fontSize: 11 }} />
        <YAxis type="number" dataKey="y" name={yLabel} {...axisProps} reversed={yReversed} domain={['dataMin - 1', 'dataMax + 1']}
          tickFormatter={(v) => Number(v).toFixed(0)} width={44}
          label={{ value: `${yLabel} ${yReversed ? '(better ↑)' : '↑'}`, angle: -90, position: 'insideLeft', offset: 14, fill: MUTED, fontSize: 11 }} />
        <ZAxis range={[90, 90]} />
        <ReferenceLine x={avgX} stroke={MUTED} strokeDasharray="4 4" />
        <ReferenceLine y={avgY} stroke={MUTED} strokeDasharray="4 4" />
        <Tooltip {...tooltipProps} cursor={{ strokeDasharray: '3 3', stroke: GRID }}
          content={({ payload }) => {
            const t = payload?.[0]?.payload as (typeof teams)[number] | undefined
            if (!t) return null
            return (
              <div style={tooltipProps.contentStyle} className="theme-dark px-3 py-2">
                <p className="font-semibold">{t.abbreviation} · {t.wins}-{t.losses}</p>
                <p className="text-ink-400">{xLabel}: {t.x.toFixed(1)}</p>
                <p className="text-ink-400">{yLabel}: {t.y.toFixed(1)}</p>
              </div>
            )
          }} />
        <Scatter data={teams} isAnimationActive={false} onClick={(d) => onSelect?.((d as unknown as { team_id: number }).team_id)}
          shape={(p: unknown) => {
            const { cx, cy, payload } = p as { cx: number; cy: number; payload: (typeof teams)[number] }
            const hl = payload.team_id === highlightId
            return (
              <g style={{ cursor: onSelect ? 'pointer' : undefined }}>
                <circle cx={cx} cy={cy} r={hl ? 7 : 5} fill={hl ? BRAND : SERIES[1]} stroke={SURFACE} strokeWidth={2} />
                <text x={cx} y={cy - 9} textAnchor="middle" fontSize={9.5} fill={hl ? TEXT : AXIS}>{payload.abbreviation}</text>
              </g>
            )
          }} />
      </ScatterChart>
    </ResponsiveContainer>
  )
}

/** Diverging column bars (e.g. net rating): positive and negative arms in the diverging pair. */
export function DivergingBars({ data, height = 280, valueLabel, onSelect }: {
  data: { id: number; label: string; value: number }[]; height?: number; valueLabel: string; onSelect?: (id: number) => void
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="18%">
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="label" {...axisProps} interval={0} angle={-60} textAnchor="end" height={44} tick={{ fill: AXIS, fontSize: 10 }} />
        <YAxis {...axisProps} width={40} tickFormatter={(v) => (v > 0 ? `+${v}` : String(v))} />
        <ReferenceLine y={0} stroke={AXIS} />
        <Tooltip {...tooltipProps} formatter={(v) => [(Number(v) > 0 ? '+' : '') + Number(v).toFixed(1), valueLabel]} />
        <Bar dataKey="value" radius={4} isAnimationActive={false} onClick={(d) => onSelect?.((d as unknown as { id: number }).id)}
          style={{ cursor: onSelect ? 'pointer' : undefined }}>
          {data.map((d) => <Cell key={d.id} fill={d.value >= 0 ? DIVERGING.hot : DIVERGING.cold} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}
