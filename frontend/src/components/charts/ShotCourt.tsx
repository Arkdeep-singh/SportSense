import { useMemo, useState } from 'react'
import { divergingColor, mixColor, SEQUENTIAL } from '../../lib/chartTheme'
import { pct } from '../../lib/format'
import type { GridCell } from '../../types/api'

/**
 * NBA half court in shot-chart coordinates (tenths of a foot, hoop at 0,0, y grows toward half court).
 * Cells come straight from the API grid (2x2 ft bins). Nothing is interpolated or simulated.
 */
const X0 = -250, X1 = 250, Y0 = -47.5, Y1 = 422.5
/** Light hardwood court with soft painted lines; markers carry the colour. */
const COURT = '#faf6f1'
const PAINT = '#f3e9df'
const LINE = '#cdbcaa'

/** Shot frequency: single-hue orange ramp, few attempts (light) -> many (deep burnt orange). */
function frequencyColor(t: number): string {
  return mixColor(SEQUENTIAL.low, SEQUENTIAL.high, t)
}

function CourtLines() {
  const arcY = Math.sqrt(237.5 ** 2 - 220 ** 2) // where the 3pt arc meets the corner lines
  return (
    <g fill="none" stroke={LINE} strokeWidth={2} strokeLinecap="round">
      <rect x={X0} y={Y0} width={X1 - X0} height={Y1 - Y0} />
      <rect x={-80} y={Y0} width={160} height={190} />
      <rect x={-60} y={Y0} width={120} height={190} />
      <path d={`M -60 142.5 A 60 60 0 0 0 60 142.5`} />
      <path d={`M -60 142.5 A 60 60 0 0 1 60 142.5`} strokeDasharray="6 6" />
      <path d={`M -40 0 A 40 40 0 0 0 40 0`} />
      <line x1={-30} y1={-7.5} x2={30} y2={-7.5} />
      <circle cx={0} cy={0} r={7.5} />
      <line x1={-220} y1={Y0} x2={-220} y2={arcY} />
      <line x1={220} y1={Y0} x2={220} y2={arcY} />
      <path d={`M -220 ${arcY} A 237.5 237.5 0 0 0 220 ${arcY}`} />
      <path d={`M -60 ${Y1} A 60 60 0 0 1 60 ${Y1}`} />
      <path d={`M -20 ${Y1} A 20 20 0 0 1 20 ${Y1}`} />
    </g>
  )
}

export type CourtMode = 'frequency' | 'efficiency'

interface Hover { cell: GridCell; league?: GridCell; px: number; py: number }

export function ShotCourt({ grid, leagueGrid, mode, minAttempts = 3, height = 470 }: {
  grid: GridCell[]
  leagueGrid?: GridCell[]
  mode: CourtMode
  minAttempts?: number
  height?: number
}) {
  const [hover, setHover] = useState<Hover | null>(null)
  const league = useMemo(() => new Map((leagueGrid ?? []).map((c) => [`${c.x},${c.y}`, c])), [leagueGrid])
  const maxA = useMemo(() => Math.max(1, ...grid.map((c) => c.a)), [grid])
  const cells = grid.filter((c) => c.a >= (mode === 'efficiency' ? minAttempts : 1))

  return (
    <div className="relative">
      <svg
        viewBox={`${X0 - 4} ${Y0 - 4} ${X1 - X0 + 8} ${Y1 - Y0 + 8}`}
        className="mx-auto block w-full max-w-[560px]"
        style={{ maxHeight: height }}
        role="img"
        aria-label={mode === 'frequency' ? 'Shot frequency by court location' : 'Field goal percentage vs league by court location'}
        onMouseLeave={() => setHover(null)}
      >
        <rect x={X0} y={Y0} width={X1 - X0} height={Y1 - Y0} fill={COURT} />
        <rect x={-80} y={Y0} width={160} height={190} fill={PAINT} />
        {cells.map((c) => {
          const lg = league.get(`${c.x},${c.y}`)
          let fill: string
          let size: number
          if (mode === 'frequency') {
            const t = Math.sqrt(c.a / maxA)
            fill = frequencyColor(t)
            size = 8 + 11 * t
          } else {
            const diff = lg && lg.a ? c.m / c.a - lg.m / lg.a : 0
            fill = divergingColor(diff / 0.15) // +/-15 percentage points saturates the scale
            size = 8 + 11 * Math.sqrt(c.a / maxA)
          }
          return (
            <rect
              key={`${c.x},${c.y}`}
              x={c.x - size / 2}
              y={c.y - size / 2}
              width={size}
              height={size}
              rx={2}
              fill={fill}
              stroke={hover?.cell === c ? '#202124' : COURT}
              strokeWidth={hover?.cell === c ? 1.5 : 1}
              onMouseEnter={() => setHover({ cell: c, league: lg, px: (c.x - X0) / (X1 - X0), py: (c.y - Y0) / (Y1 - Y0) })}
            />
          )
        })}
        <CourtLines />
      </svg>
      {hover && (
        <div
          className="theme-dark pointer-events-none absolute z-10 rounded-lg bg-ink-850 px-3 py-2 text-xs shadow-xl shadow-black/25"
          style={{ left: `${Math.min(70, Math.max(5, hover.px * 100))}%`, top: `${Math.min(80, hover.py * 100)}%` }}
        >
          <p className="font-medium text-ink-50">{hover.cell.m}/{hover.cell.a} made · {pct(hover.cell.m / hover.cell.a)}</p>
          {hover.league && <p className="text-ink-400">League here: {pct(hover.league.m / hover.league.a)}</p>}
          <p className="text-ink-400">{(Math.hypot(hover.cell.x, hover.cell.y) / 10).toFixed(0)} ft from rim</p>
        </div>
      )}
    </div>
  )
}

export function CourtLegend({ mode, minAttempts }: { mode: CourtMode; minAttempts: number }) {
  if (mode === 'frequency') {
    return (
      <div className="flex items-center gap-2 text-[11px] text-ink-400">
        <span>Fewer attempts</span>
        <span className="h-2 w-24 rounded-full" style={{ background: `linear-gradient(90deg, ${frequencyColor(0)}, ${frequencyColor(0.5)}, ${frequencyColor(1)})` }} />
        <span>More</span>
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-400">
      <span>Below league</span>
      <span className="h-2 w-28 rounded-full" style={{ background: `linear-gradient(90deg, ${divergingColor(-1)}, ${divergingColor(0)}, ${divergingColor(1)})` }} />
      <span>Above league (±15 pts)</span>
      <span className="text-ink-600" aria-hidden>·</span>
      <span>cells with ≥{minAttempts} attempts; size = volume</span>
    </div>
  )
}
