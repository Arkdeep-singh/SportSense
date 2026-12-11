import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2 } from 'lucide-react'
import { useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AuthNotConfigured } from '../../auth/RequireAuth'
import { Basketball, CourtScene, Logo } from '../../components/brand/Brand'
import { cx } from '../../components/ui/primitives'
import { firebaseConfigured } from '../../lib/firebase'

export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-ink-900 lg:grid-cols-[1.05fr_1fr]">
      <CourtScene variant="panel" className="hidden lg:flex lg:flex-col lg:justify-between lg:p-12">
        <Link to="/" aria-label="SportSense home" className="relative w-fit rounded-lg"><Logo size="lg" /></Link>
        <div className="relative max-w-md animate-rise">
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-ink-400">Your SportSense account</p>
          <h2 className="mt-3 font-display text-6xl font-bold uppercase leading-[0.9] tracking-tight text-ink-50">
            Make the numbers <span className="text-ball-400">yours.</span>
          </h2>
          <ul className="mt-7 space-y-3 text-sm text-ink-200">
            <li className="flex gap-3"><CheckCircle2 size={18} className="shrink-0 text-ball-400" /> Follow your favourite teams and players</li>
            <li className="flex gap-3"><CheckCircle2 size={18} className="shrink-0 text-ball-400" /> Save player comparisons and reopen them on any device</li>
            <li className="flex gap-3"><CheckCircle2 size={18} className="shrink-0 text-ball-400" /> Get evidence-backed insights for the players you follow</li>
          </ul>
          <p className="mt-7 text-xs text-ink-400">Sign in to open league, player and team analytics, shot charts and AI predictions.</p>
        </div>
        <Basketball className="pointer-events-none absolute -bottom-16 right-[-6%] w-[40%] max-w-[330px] animate-ball-in" />
        <p className="relative max-w-[55%] text-[11px] text-ink-200 [text-shadow:0_1px_2px_rgb(0_0_0/0.6)]">Data: NBA Stats via nba_api · Accounts by Firebase Authentication</p>
      </CourtScene>

      <main className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md animate-rise">
          <Link to="/" aria-label="SportSense home" className="mb-8 inline-flex rounded-lg lg:hidden"><Logo /></Link>
          <h1 className="font-display text-4xl font-bold uppercase leading-none tracking-tight text-ink-50">{title}</h1>
          {subtitle && <p className="mt-2 text-sm text-ink-400">{subtitle}</p>}
          <div className="mt-8">{firebaseConfigured ? children : <AuthNotConfigured />}</div>
          {footer && <div className="mt-8 text-center text-sm text-ink-400">{footer}</div>}
          <p className="mt-10 text-center text-xs text-ink-400"><Link to="/" className="hover:text-ball-300">← Back to home</Link></p>
        </div>
      </main>
    </div>
  )
}

export function Field({ label, hint, error, type = 'text', ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode; error?: string | null }) {
  const [show, setShow] = useState(false)
  const isPw = type === 'password'
  const id = rest.id ?? rest.name
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-ink-200">{label}</label>
      <div className={cx('flex h-11 items-center rounded-lg border bg-ink-850 px-3.5 transition-colors focus-within:border-ball-500 focus-within:ring-3 focus-within:ring-ball-500/15',
        error ? 'border-bad/70' : 'border-ink-700')}>
        <input id={id} type={isPw && show ? 'text' : type} aria-invalid={Boolean(error)} {...rest}
          className="min-w-0 flex-1 bg-transparent text-sm text-ink-50 outline-none placeholder:text-ink-400" />
        {isPw && (
          <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} className="text-ink-400 hover:text-ink-50">
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        )}
      </div>
      {error ? <p className="mt-1.5 text-xs text-bad">{error}</p> : hint ? <div className="mt-1.5 text-xs text-ink-400">{hint}</div> : null}
    </div>
  )
}

export function Submit({ loading, children, disabled }: { loading: boolean; children: ReactNode; disabled?: boolean }) {
  return (
    <button type="submit" disabled={loading || disabled}
      className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-cta text-sm font-semibold text-white shadow-lg shadow-ball-500/20 transition-colors hover:bg-cta-hover disabled:cursor-not-allowed disabled:opacity-60">
      {loading && <Loader2 size={16} className="animate-spin" />}{children}
    </button>
  )
}

export function Alert({ tone, children }: { tone: 'error' | 'success' | 'info'; children: ReactNode }) {
  const styles = { error: 'border-bad/40 bg-bad/10 text-bad', success: 'border-good/40 bg-good/10 text-good', info: 'border-info/40 bg-info/10 text-info' }
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cx('flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm', styles[tone])}>
      {tone === 'success' ? <CheckCircle2 size={17} className="mt-0.5 shrink-0" /> : <AlertCircle size={17} className="mt-0.5 shrink-0" />}
      <div className="min-w-0 text-ink-50">{children}</div>
    </div>
  )
}
