import { ChevronDown, Minus, TrendingDown, TrendingUp } from 'lucide-react'
import { useState } from 'react'
import { metricValue } from '../lib/format'
import type { Insight } from '../types/api'
import { cx, EmptyState } from './ui/primitives'

function formatEvidence(v: unknown): string {
  if (v === null || v === undefined) return '—'
  if (typeof v === 'number') return Number.isInteger(v) ? v.toLocaleString('en-US') : String(Math.round(v * 10000) / 10000)
  if (typeof v === 'string' || typeof v === 'boolean') return String(v)
  return JSON.stringify(v)
}

const ICON = {
  positive: <TrendingUp size={15} />,
  negative: <TrendingDown size={15} />,
  neutral: <Minus size={15} />,
}
const TONE = {
  positive: 'bg-good/15 text-good',
  negative: 'bg-bad/15 text-bad',
  neutral: 'bg-ink-700 text-ink-200',
}
const DIRECTION_LABEL = { positive: 'Strength', negative: 'Weakness', neutral: 'Observation' }

/** Backend insights rendered with their own evidence; nothing here is generated client-side. */
export function InsightList({ insights, method }: { insights: Insight[]; method?: string }) {
  const [open, setOpen] = useState<string | null>(null)
  if (insights.length === 0) {
    return <EmptyState title="No insights met the statistical thresholds" hint={method} />
  }
  return (
    <div className="space-y-2">
      {insights.map((i) => {
        const expanded = open === i.id
        return (
          <article key={i.id} className="rounded-xl border border-ink-700/70 bg-ink-900/60">
            <button onClick={() => setOpen(expanded ? null : i.id)} aria-expanded={expanded}
              className="flex w-full items-start gap-3 px-4 py-3 text-left">
              <span className={cx('mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg', TONE[i.direction])} title={DIRECTION_LABEL[i.direction]}>
                {ICON[i.direction]}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-ink-50">{i.title}</span>
                  <span className="rounded bg-ink-800 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-ink-400">{i.category.replace(/_/g, ' ')}</span>
                  <span className="sr-only">{DIRECTION_LABEL[i.direction]}</span>
                </span>
                <span className="mt-1 block text-sm leading-relaxed text-ink-200">{i.statement}</span>
              </span>
              <ChevronDown size={16} className={cx('mt-1 shrink-0 text-ink-400 transition-transform', expanded && 'rotate-180')} />
            </button>
            {expanded && (
              <div className="border-t border-ink-800 px-4 py-3">
                <div className="mb-2 flex flex-wrap gap-x-6 gap-y-1 text-xs">
                  <span className="text-ink-400">Value: <b className="text-ink-50">{metricValue(i.metric, i.value)}</b></span>
                  <span className="text-ink-400">{i.reference_label}: <b className="text-ink-50">{metricValue(i.metric, i.reference_value)}</b></span>
                </div>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-400">Evidence</p>
                <dl className="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
                  {Object.entries(i.evidence).map(([k, v]) => (
                    <div key={k} className="flex min-w-0 justify-between gap-3 border-b border-ink-800/80 py-1">
                      <dt className="shrink-0 text-ink-400">{k.replace(/_/g, ' ')}</dt>
                      <dd className="min-w-0 break-words text-right font-mono text-[11px] text-ink-200">{formatEvidence(v)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </article>
        )
      })}
    </div>
  )
}
