/**
 * Chart colour roles for the light analytics surface (charts sit on white cards).
 * Categorical order validated with the dataviz validate_palette.js (light mode, surface #ffffff):
 * lightness band, chroma floor, adjacent CVD separation (worst ΔE 10.7), normal-vision floor (17.9)
 * and >= 3:1 contrast all PASS. Colour follows the entity (player/team slot), never its rank.
 */
export const SERIES = ['#e4521f', '#2f7fd6', '#0e9a7c', '#b77d00', '#8b6be0'] as const

export const BRAND = '#e4521f'
export const SURFACE = '#ffffff'
export const GRID = '#ececea'
export const AXIS = '#6b6b72'
export const TEXT = '#202124'
export const MUTED = '#6b6b72'
export const LEAGUE = '#8e8e96' // reference series (league average) is neutral grey
export const POINT = '#b9b9bf' // secondary per-game marks under a highlighted average line

/** Diverging cool blue <-> warm orange with a light grey midpoint (above/below league, net rating sign). */
export const DIVERGING = { cold: '#2f7fd6', mid: '#d6d6d2', hot: '#e4521f' }

/** Sequential single-hue orange ramp (few -> many), used for shot frequency. */
export const SEQUENTIAL = { low: '#fbd3bd', high: '#b8330f' }

export const axisProps = {
  stroke: AXIS,
  tick: { fill: AXIS, fontSize: 11 },
  tickLine: false,
  axisLine: { stroke: GRID },
} as const

export const gridProps = { stroke: GRID, strokeDasharray: '3 3', vertical: false } as const

/** Charcoal tooltips: high contrast against the white chart surface. */
export const TOOLTIP_TEXT = '#ffffff'
export const tooltipProps = {
  contentStyle: {
    background: '#202124',
    border: '1px solid #202124',
    borderRadius: 10,
    color: TOOLTIP_TEXT,
    fontSize: 12,
    boxShadow: '0 12px 28px -8px rgba(20,20,20,.35)',
  },
  labelStyle: { color: '#a1a1aa', marginBottom: 4 },
  itemStyle: { color: TOOLTIP_TEXT, padding: 0 },
  cursor: { fill: 'rgba(32,33,36,0.05)' },
} as const

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Linear mix of two hex colours, k in [0, 1]. */
export function mixColor(from: string, to: string, k: number): string {
  const t = Math.max(0, Math.min(1, k))
  const [r1, g1, b1] = hexToRgb(from)
  const [r2, g2, b2] = hexToRgb(to)
  const mix = (x: number, y: number) => Math.round(x + (y - x) * t)
  return `rgb(${mix(r1, r2)}, ${mix(g1, g2)}, ${mix(b1, b2)})`
}

/** t in [-1, 1] -> diverging colour. */
export function divergingColor(t: number): string {
  const c = Math.max(-1, Math.min(1, t))
  return mixColor(DIVERGING.mid, c < 0 ? DIVERGING.cold : DIVERGING.hot, Math.abs(c))
}
