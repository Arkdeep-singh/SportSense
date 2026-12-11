import type { Num } from '../types/api'

export const DASH = '—'

export function num(v: Num | undefined, digits = 1): string {
  return v === null || v === undefined || Number.isNaN(v) ? DASH : v.toFixed(digits)
}

export function int(v: Num | undefined): string {
  return v === null || v === undefined ? DASH : Math.round(v).toLocaleString('en-US')
}

/** 0-1 fraction -> "45.2%" */
export function pct(v: Num | undefined, digits = 1): string {
  return v === null || v === undefined ? DASH : `${(v * 100).toFixed(digits)}%`
}

export function signed(v: Num | undefined, digits = 1, asPct = false): string {
  if (v === null || v === undefined) return DASH
  const s = asPct ? `${(v * 100).toFixed(digits)}` : v.toFixed(digits)
  return `${v > 0 ? '+' : ''}${s}${asPct ? ' pts' : ''}`
}

export function ordinal(n: number): string {
  const r = Math.round(n)
  const suffix = r % 100 >= 11 && r % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[r % 10] ?? 'th'
  return `${r}${suffix}`
}

/** Percentiles are displayed 1st..99th by convention. */
export function percentileLabel(p: Num | undefined): string {
  if (p === null || p === undefined) return DASH
  return ordinal(Math.min(99, Math.max(1, Math.round(p))))
}

export function date(iso: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' })
}

export function shortDate(iso: string): string {
  return date(iso, { month: 'short', day: 'numeric' })
}

/** Keys whose values are 0-1 fractions in the API. advanced.tov_pct (0-100) is intentionally absent. */
export const FRACTION_KEYS = new Set([
  'fg_pct', 'fg3_pct', 'ft_pct', 'efg_pct', 'ts_pct', 'usg_pct', 'ast_pct', 'reb_pct', 'oreb_pct', 'dreb_pct',
  'pie', 'fta_rate', 'opp_efg_pct', 'opp_fta_rate', 'opp_tov_pct', 'opp_oreb_pct', 'ft_rate', 'fg3a_rate',
  'win_pct', 'home_win_pct',
])

export function metricValue(key: string, v: Num | undefined): string {
  if (FRACTION_KEYS.has(key)) return pct(v)
  if (key === 'ast_to') return num(v, 2)
  return num(v)
}
