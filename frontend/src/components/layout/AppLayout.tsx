import {
  BarChart3, Bookmark, Brain, CalendarDays, ChevronsLeft, ChevronsRight, Database, GitCompareArrows,
  LayoutDashboard, Lightbulb, Lock, LogIn, LogOut, Menu, Shield, Sparkles, Target, UserRound, Users, X,
} from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { useSeason } from '../../context/SeasonContext'
import { Logo } from '../brand/Brand'
import { PlayerSearch } from '../PlayerSearch'
import { cx } from '../ui/primitives'

const NAV: { to: string; label: string; icon: ReactNode; end?: boolean }[] = [
  { to: '/dashboard', label: 'Dashboard', icon: <LayoutDashboard size={18} />, end: true },
  { to: '/players', label: 'Players', icon: <Users size={18} /> },
  { to: '/teams', label: 'Teams', icon: <Shield size={18} /> },
  { to: '/matches', label: 'Matches', icon: <CalendarDays size={18} /> },
  { to: '/compare', label: 'Compare', icon: <GitCompareArrows size={18} /> },
  { to: '/shots', label: 'Shot Analysis', icon: <Target size={18} /> },
  { to: '/insights', label: 'Insights', icon: <Lightbulb size={18} /> },
  { to: '/predictions', label: 'Predictions', icon: <Brain size={18} /> },
]

/** Personal routes; they require sign-in (and are hidden when accounts are not configured). */
const PERSONAL: { to: string; label: string; icon: ReactNode }[] = [
  { to: '/for-you', label: 'For You', icon: <Sparkles size={18} /> },
  { to: '/account/comparisons', label: 'Saved', icon: <Bookmark size={18} /> },
  { to: '/account', label: 'Account', icon: <UserRound size={18} /> },
]

function readCollapsed(): boolean {
  try { return localStorage.getItem('sportsense.sidebar') === 'collapsed' } catch { return false }
}

/** Brand link back to the public landing page. */
function HomeLink({ compact }: { compact: boolean }) {
  return (
    <Link to="/" aria-label="SportSense home" className="rounded-lg">
      <Logo compact={compact} />
    </Link>
  )
}

function NavItems({ compact, onNavigate }: { compact: boolean; onNavigate?: () => void }) {
  const { status } = useAuth()
  return (
    <>
      <NavList items={NAV} label="Main" compact={compact} onNavigate={onNavigate} />
      {status !== 'disabled' && (
        <div className="mt-6">
          {!compact && <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-400">Your space</p>}
          {compact && <div className="mx-3 mb-3 border-t border-ink-800" />}
          <NavList items={PERSONAL} label="Personal" compact={compact} onNavigate={onNavigate} locked={status === 'signedOut'} />
        </div>
      )}
    </>
  )
}

function NavList({ items, label, compact, onNavigate, locked }: {
  items: { to: string; label: string; icon: ReactNode; end?: boolean }[]; label: string; compact: boolean; onNavigate?: () => void; locked?: boolean
}) {
  return (
    <nav aria-label={label} className="flex flex-col gap-1">
      {items.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.end ?? n.to === '/account'}
          onClick={onNavigate}
          title={compact ? n.label : undefined}
          className={({ isActive }) => cx(
            'group relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-150',
            isActive ? 'bg-cta text-white shadow-[0_6px_18px_-8px_rgb(244_81_30/0.7)]' : 'text-ink-400 hover:bg-ink-800 hover:text-ink-50',
            compact && 'justify-center px-0',
          )}
        >
          {({ isActive }) => (
            <>
              {n.icon}
              {!compact && <span className="flex-1">{n.label}</span>}
              {!compact && locked && <Lock size={12} className={isActive ? 'text-white/80' : 'text-ink-600'} aria-label="Sign in required" />}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}

function SidebarFooter({ compact, onNavigate }: { compact: boolean; onNavigate?: () => void }) {
  return (
    <NavLink
      to="/data"
      onClick={onNavigate}
      title={compact ? 'Data sources' : undefined}
      className={({ isActive }) => cx('flex items-center gap-3 rounded-lg px-3 py-2 text-xs transition-colors',
        isActive ? 'text-ball-300' : 'text-ink-400 hover:text-ink-50', compact && 'justify-center px-0')}
    >
      <Database size={16} />
      {!compact && <span>Data sources &amp; methods</span>}
    </NavLink>
  )
}

function UserMenu() {
  const { status, user, profile, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const location = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])
  if (status === 'disabled' || status === 'loading') return null
  if (status === 'signedOut' || !user) {
    return (
      <Link to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`}
        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-cta px-3.5 text-sm font-semibold text-white transition-colors hover:bg-cta-hover">
        <LogIn size={15} /> <span className="hidden sm:inline">Sign in</span>
      </Link>
    )
  }
  const name = profile?.display_name || user.email || 'Account'
  const initials = name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')
  const item = 'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-ink-200 hover:bg-ink-800 hover:text-ink-50'
  return (
    <div ref={ref} className="relative shrink-0">
      <button onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label="Account menu"
        className="flex items-center gap-2 rounded-lg border border-ink-700 bg-ink-850 py-1 pl-1 pr-2 transition-colors hover:border-ball-500">
        <span className="grid size-7 place-items-center rounded-md bg-charcoal text-[11px] font-bold text-white">{initials || '?'}</span>
        <span className="hidden max-w-32 truncate text-sm text-ink-50 md:inline">{name}</span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-1.5 w-60 rounded-xl border border-ink-700 bg-ink-850 p-1.5 shadow-[0_18px_40px_-12px_rgb(20_20_20/0.25)]">
          <div className="border-b border-ink-700 px-3 py-2">
            <p className="truncate text-sm font-medium text-ink-50">{name}</p>
            <p className="truncate text-xs text-ink-400">{user.email}</p>
            {!user.emailVerified && <Link to="/verify-email" onClick={() => setOpen(false)} className="mt-1 inline-block text-xs text-ball-300 hover:underline">Verify your email</Link>}
          </div>
          <div className="pt-1.5">
            {PERSONAL.map((p) => <Link key={p.to} role="menuitem" to={p.to} onClick={() => setOpen(false)} className={item}>{p.icon}{p.label}</Link>)}
            <button role="menuitem" className={cx(item, 'w-full')} onClick={async () => { setOpen(false); await logout(); navigate('/') }}>
              <LogOut size={18} /> Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function SeasonSelect() {
  const { season, seasons, setSeason } = useSeason()
  if (!season) return null
  return (
    <label className="flex items-center gap-2 text-xs text-ink-400">
      <BarChart3 size={15} className="hidden lg:block" />
      <span className="sr-only lg:not-sr-only">Season</span>
      <select
        aria-label="Season"
        value={season}
        onChange={(e) => setSeason(e.target.value)}
        className="h-9 rounded-lg border border-ink-700 bg-ink-850 px-2.5 text-sm font-medium text-ink-50 outline-none transition-colors hover:border-ink-600 focus:border-ball-500"
      >
        {[...seasons].reverse().map((s) => <option key={s} value={s}>{s}</option>)}
      </select>
    </label>
  )
}

export function AppLayout() {
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const [mobileOpen, setMobileOpen] = useState(false)
  const navigate = useNavigate()

  useEffect(() => {
    try { localStorage.setItem('sportsense.sidebar', collapsed ? 'collapsed' : 'expanded') } catch { /* ignore */ }
  }, [collapsed])

  return (
    <div className="min-h-dvh bg-ink-900">
      {/* Desktop sidebar */}
      <aside className={cx('theme-dark fixed inset-y-0 left-0 z-30 hidden flex-col bg-ink-950 lg:flex transition-[width] duration-200',
        collapsed ? 'w-[76px]' : 'w-64')}>
        <div className={cx('flex h-16 items-center', collapsed ? 'justify-center' : 'px-5')}><HomeLink compact={collapsed} /></div>
        <div className="flex-1 overflow-y-auto px-3 py-4"><NavItems compact={collapsed} /></div>
        <div className="space-y-1 border-t border-ink-800 px-3 py-3">
          <SidebarFooter compact={collapsed} />
          <button
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={cx('flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs text-ink-400 transition-colors hover:bg-ink-800 hover:text-ink-50', collapsed && 'justify-center px-0')}
          >
            {collapsed ? <ChevronsRight size={16} /> : <><ChevronsLeft size={16} /> Collapse</>}
          </button>
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <button aria-label="Close menu" className="absolute inset-0 bg-black/50 animate-fade" onClick={() => setMobileOpen(false)} />
          <aside className="theme-dark absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-ink-950 pt-[env(safe-area-inset-top)] shadow-2xl">
            <div className="flex h-16 items-center justify-between px-5">
              <HomeLink compact={false} />
              <button aria-label="Close menu" onClick={() => setMobileOpen(false)} className="text-ink-400 hover:text-ink-50"><X size={20} /></button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-4"><NavItems compact={false} onNavigate={() => setMobileOpen(false)} /></div>
            <div className="border-t border-ink-800 px-3 py-3"><SidebarFooter compact={false} onNavigate={() => setMobileOpen(false)} /></div>
          </aside>
        </div>
      )}

      <div className={cx('transition-[padding] duration-200', collapsed ? 'lg:pl-[76px]' : 'lg:pl-64')}>
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-ink-700 bg-ink-850/90 px-4 backdrop-blur-md sm:px-6">
          <button onClick={() => setMobileOpen(true)} aria-label="Open menu" className="-ml-1 rounded-lg p-1.5 text-ink-200 hover:bg-ink-800 lg:hidden"><Menu size={20} /></button>
          <div className="lg:hidden"><HomeLink compact /></div>
          <PlayerSearch className="min-w-0 flex-1 lg:max-w-xs lg:flex-none lg:w-80" onSelect={(p) => navigate(`/players/${p.player_id}`)} />
          <div className="flex shrink-0 items-center gap-2 lg:ml-auto"><SeasonSelect /><UserMenu /></div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
