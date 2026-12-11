import { AlertTriangle, ChevronLeft, ChevronRight, Inbox, Loader2, RotateCw } from 'lucide-react'
import type { ReactNode } from 'react'
import type { ApiError } from '../../api/client'

export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(' ')
}

export function Card({ title, subtitle, actions, children, className, bodyClass }: {
  title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string
}) {
  return (
    <section className={cx('min-w-0 rounded-xl border border-ink-700 bg-ink-850 shadow-[0_1px_2px_rgb(20_20_20/0.04),0_8px_24px_-16px_rgb(20_20_20/0.12)]', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-semibold tracking-tight text-ink-50">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-ink-400">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cx('p-5', title || actions ? 'pt-4' : '', bodyClass)}>{children}</div>
    </section>
  )
}

/**
 * Page title block. `tone="feature"` renders a charcoal banner (asphalt texture, orange glow) for sections
 * that deserve a distinct identity, e.g. the AI predictions page.
 */
export function PageHeader({ eyebrow, title, description, actions, tone = 'default', icon }: {
  eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; actions?: ReactNode; tone?: 'default' | 'feature'; icon?: ReactNode
}) {
  const body = (
    <>
      <div className="flex min-w-0 items-start gap-4">
        {icon && <span className="hidden size-12 shrink-0 place-items-center rounded-xl bg-cta text-white shadow-lg shadow-black/25 sm:grid">{icon}</span>}
        <div className="min-w-0">
          {eyebrow && <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-ball-400">{eyebrow}</p>}
          <h1 className="font-display text-3xl font-bold uppercase leading-[0.95] tracking-tight text-ink-50 sm:text-4xl">{title}</h1>
          {description && <p className={cx('mt-2 max-w-2xl text-sm', tone === 'feature' ? 'text-ink-200' : 'text-ink-400')}>{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </>
  )
  if (tone === 'feature') {
    return (
      <div className="theme-dark tex-asphalt relative mb-6 overflow-hidden rounded-xl px-5 py-6 sm:px-7 sm:py-8">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-24 size-72 rounded-full bg-ball-500/25 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute inset-y-0 right-[18%] hidden w-3 -skew-x-[24deg] tex-line opacity-80 md:block" />
        <div aria-hidden className="pointer-events-none absolute inset-y-0 -right-6 hidden w-[19%] -skew-x-[24deg] tex-court md:block" />
        <div className="relative flex flex-wrap items-end justify-between gap-4 md:pr-[24%]">{body}</div>
      </div>
    )
  }
  return <div className="mb-6 flex flex-wrap items-end justify-between gap-4">{body}</div>
}

/** Charcoal profile banner (player / team headers): asphalt texture with a painted court edge. */
export function HeroCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cx('theme-dark tex-asphalt relative isolate min-w-0 overflow-hidden rounded-xl', className)}>
      <div aria-hidden className="pointer-events-none absolute -right-10 top-0 hidden h-full w-[30%] -skew-x-[22deg] md:block">
        <div className="absolute inset-y-0 left-0 w-3 tex-line opacity-90" />
        <div className="absolute inset-y-0 left-5 right-0 tex-court opacity-95" />
      </div>
      <div aria-hidden className="pointer-events-none absolute -left-24 -top-24 size-72 rounded-full bg-ball-500/15 blur-3xl" />
      <div className="relative">{children}</div>
    </section>
  )
}

export function StatTile({ label, value, sub, icon, accent = false }: {
  label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; accent?: boolean
}) {
  return (
    <div className={cx('relative overflow-hidden rounded-xl border p-4 transition-shadow hover:shadow-[0_10px_28px_-18px_rgb(20_20_20/0.35)]',
      accent ? 'theme-dark tex-asphalt border-transparent' : 'border-ink-700 bg-ink-850 shadow-[0_1px_2px_rgb(20_20_20/0.04)]')}>
      {accent && <span aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-ball-500" />}
      <div className="flex items-center justify-between gap-2">
        <p className={cx('text-[11px] font-semibold uppercase tracking-[0.12em]', accent ? 'text-ball-400' : 'text-ink-400')}>{label}</p>
        {icon && <span className={cx('grid size-7 place-items-center rounded-lg', accent ? 'bg-ball-500/20 text-ball-300' : 'bg-ball-500/10 text-ball-400')}>{icon}</span>}
      </div>
      <p className="mt-2 font-display text-[32px] font-bold leading-none tabular-nums text-ink-50">{value}</p>
      {sub && <div className="mt-1.5 text-xs text-ink-400">{sub}</div>}
    </div>
  )
}

export function Badge({ children, tone = 'neutral', className }: {
  children: ReactNode; tone?: 'neutral' | 'brand' | 'good' | 'bad' | 'info'; className?: string
}) {
  const tones = {
    neutral: 'bg-ink-800 text-ink-200 ring-1 ring-inset ring-ink-700',
    brand: 'bg-ball-500/12 text-ball-300',
    good: 'bg-good/12 text-good',
    bad: 'bg-bad/12 text-bad',
    info: 'bg-info/12 text-info',
  }
  return <span className={cx('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold', tones[tone], className)}>{children}</span>
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 py-12 text-sm text-ink-400">
      <Loader2 size={18} className="animate-spin text-ball-500" /> {label}…
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('animate-pulse rounded-lg bg-ink-800', className)} />
}

export function ErrorState({ error, onRetry, compact = false }: { error: ApiError | string; onRetry?: () => void; compact?: boolean }) {
  const message = typeof error === 'string' ? error : error.message
  const code = typeof error === 'string' ? undefined : error.code
  return (
    <div role="alert" className={cx('flex flex-col items-center justify-center gap-3 text-center', compact ? 'py-6' : 'py-14')}>
      <span className="grid size-10 place-items-center rounded-full bg-bad/12 text-bad"><AlertTriangle size={18} /></span>
      <div>
        <p className="text-sm font-medium text-ink-50">{message}</p>
        {code && <p className="mt-0.5 font-mono text-[11px] text-ink-400">{code}</p>}
      </div>
      {onRetry && (
        <button onClick={onRetry} className="inline-flex items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-850 px-3 py-1.5 text-xs font-medium text-ink-200 transition-colors hover:border-ball-500 hover:text-ball-300">
          <RotateCw size={13} /> Try again
        </button>
      )}
    </div>
  )
}

export function EmptyState({ title, hint, icon }: { title: string; hint?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
      <span className="grid size-10 place-items-center rounded-full bg-ink-800 text-ink-400">{icon ?? <Inbox size={18} />}</span>
      <p className="text-sm font-medium text-ink-200">{title}</p>
      {hint && <p className="max-w-sm text-xs text-ink-400">{hint}</p>}
    </div>
  )
}

/** Renders loading / error / content for one useApi() state. */
export function Async<T>({ state, children, loading, compact }: {
  state: { data: T | undefined; error: ApiError | undefined; loading: boolean; reload: () => void }
  children: (data: T) => ReactNode
  loading?: ReactNode
  compact?: boolean
}) {
  if (state.error) return <ErrorState error={state.error} onRetry={state.reload} compact={compact} />
  if (state.loading || state.data === undefined) return <>{loading ?? <Spinner />}</>
  return <>{children(state.data)}</>
}

export function Pagination({ page, totalPages, total, pageSize, onPage }: {
  page: number; totalPages: number; total: number; pageSize: number; onPage: (p: number) => void
}) {
  if (total === 0) return null
  const from = (page - 1) * pageSize + 1
  const to = Math.min(total, page * pageSize)
  const btn = 'inline-flex size-8 items-center justify-center rounded-lg border border-ink-700 bg-ink-850 text-ink-200 transition-colors enabled:hover:border-ball-500 enabled:hover:text-ball-300 disabled:opacity-35'
  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3 pt-4 text-xs text-ink-400">
      <span className="tabular-nums">{from}–{to} of {total.toLocaleString('en-US')}</span>
      <div className="flex items-center gap-2">
        <button className={btn} disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft size={15} /></button>
        <span className="tabular-nums">Page {page} / {totalPages}</span>
        <button className={btn} disabled={page >= totalPages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight size={15} /></button>
      </div>
    </nav>
  )
}

export function Select<T extends string>({ value, onChange, options, label, className }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string; className?: string
}) {
  return (
    <label className={cx('flex flex-col gap-1 text-[11px] font-medium uppercase tracking-wider text-ink-400', className)}>
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="h-9 rounded-lg border border-ink-700 bg-ink-850 px-2.5 text-sm font-normal normal-case tracking-normal text-ink-50 outline-none transition-colors hover:border-ink-600 focus:border-ball-500"
      >
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  )
}

export function Segmented<T extends string>({ value, onChange, options, ariaLabel }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; ariaLabel: string
}) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="inline-flex max-w-full overflow-x-auto rounded-lg bg-ink-800 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx('whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors',
            value === o.value ? 'bg-cta text-white shadow-sm' : 'text-ink-400 hover:bg-ink-850 hover:text-ink-50')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function PercentileBar({ value, label }: { value: number | null; label?: string }) {
  const v = value ?? 0
  const tone = value === null ? 'bg-ink-600' : v >= 75 ? 'bg-ball-500' : v >= 40 ? 'bg-ball-700' : 'bg-ink-600'
  return (
    <div className="flex items-center gap-2" aria-label={label}>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-800">
        <div className={cx('h-full rounded-full', tone)} style={{ width: `${value === null ? 0 : Math.max(2, v)}%` }} />
      </div>
    </div>
  )
}

export function TeamChip({ abbr, size = 'sm' }: { abbr: string | null | undefined; size?: 'sm' | 'md' | 'lg' }) {
  const s = { sm: 'h-6 min-w-9 text-[11px]', md: 'h-8 min-w-11 text-sm', lg: 'h-14 min-w-16 text-xl' }[size]
  return (
    <span className={cx('inline-flex items-center justify-center rounded-md bg-ink-50 px-1.5 font-display font-bold tracking-wider text-ink-900', s)}>
      {abbr ?? '—'}
    </span>
  )
}
