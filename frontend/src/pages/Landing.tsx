import {
  ArrowDown, ArrowRight, BarChart3, Brain, CalendarDays, ChevronRight, Database, GitCompareArrows, Lightbulb, Menu,
  Play, ShieldCheck, Sparkles, Target, TrendingUp, Users, X,
} from 'lucide-react'
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { api } from '../api/endpoints'
import { useAuth } from '../auth/AuthContext'
import { Basketball, CourtScene, Logo, PlayerAvatar } from '../components/brand/Brand'
import { Async, cx, Skeleton } from '../components/ui/primitives'
import { useApi } from '../hooks/useApi'
import { int } from '../lib/format'
import type { PublicOverview } from '../types/api'

/* ------------------------------------------------------------------ helpers */

const SECTIONS = ['top', 'features', 'analytics', 'about'] as const
type SectionId = (typeof SECTIONS)[number] | 'how'

function scrollToSection(id: SectionId) {
  const el = document.getElementById(id)
  if (!el) return
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
  window.history.replaceState(null, '', id === 'top' ? window.location.pathname : `#${id}`)
}

function SectionLink({ id, className, children, onNavigate }: { id: SectionId; className?: string; children: ReactNode; onNavigate?: () => void }) {
  return (
    <a href={`#${id}`} className={className}
      onClick={(e: MouseEvent) => { e.preventDefault(); onNavigate?.(); scrollToSection(id) }}>
      {children}
    </a>
  )
}

/** Which landing section is currently in view (drives the nav underline). */
function useActiveSection(): string {
  const [active, setActive] = useState<string>('top')
  useEffect(() => {
    const els = SECTIONS.map((id) => document.getElementById(id)).filter((e): e is HTMLElement => e !== null)
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setActive(e.target.id)
    }, { rootMargin: '-45% 0px -50% 0px' })
    els.forEach((e) => io.observe(e))
    return () => io.disconnect()
  }, [])
  return active
}

const pill = 'inline-flex h-11 items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold transition-all duration-200'
const pillPrimary = cx(pill, 'bg-cta text-white shadow-[0_10px_30px_-10px_rgb(244_81_30/0.8)] hover:-translate-y-0.5 hover:bg-cta-hover')
const pillGhost = cx(pill, 'border border-white/70 text-white hover:-translate-y-0.5 hover:bg-white hover:text-charcoal')

/* ------------------------------------------------------------------ navigation */

const NAV: { label: string; section?: SectionId; to?: string }[] = [
  { label: 'Home', section: 'top' },
  { label: 'Features', section: 'features' },
  { label: 'Analytics', to: '/dashboard' },
  { label: 'Teams', to: '/teams' },
  { label: 'About', section: 'about' },
]

function AuthButtons({ stacked, onNavigate }: { stacked?: boolean; onNavigate?: () => void }) {
  const { status } = useAuth()
  const wrap = cx('flex items-center gap-2.5', stacked && 'flex-col items-stretch')
  if (status === 'loading') return <div className={cx(wrap, 'h-10 w-48')} aria-hidden />
  if (status === 'signedIn' || status === 'disabled') {
    return (
      <div className={wrap}>
        {status === 'signedIn' && (
          <Link to="/account" onClick={onNavigate} className={cx(pill, 'h-10 border border-white/60 px-5 text-white hover:bg-white hover:text-charcoal')}>Account</Link>
        )}
        <Link to="/dashboard" onClick={onNavigate} className={cx(pillPrimary, 'h-10 px-5')}>Open dashboard</Link>
      </div>
    )
  }
  return (
    <div className={wrap}>
      <Link to="/login" onClick={onNavigate} className={cx(pill, 'h-10 border border-white/60 px-5 text-white hover:bg-white hover:text-charcoal')}>Sign In</Link>
      <Link to="/register" onClick={onNavigate} className={cx(pillPrimary, 'h-10 px-5')}>Get Started</Link>
    </div>
  )
}

function LandingNav() {
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  const active = useActiveSection()
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  const linkCls = (isActive: boolean) => cx('relative py-2 text-[15px] font-medium transition-colors',
    isActive ? 'text-white' : 'text-ink-200 hover:text-white')

  return (
    <header className={cx('theme-dark fixed inset-x-0 top-0 z-50 pt-[env(safe-area-inset-top)] transition-[background-color,box-shadow] duration-300',
      scrolled || open ? 'bg-charcoal-deep/92 shadow-[0_8px_30px_-12px_rgb(0_0_0/0.6)] backdrop-blur-md' : 'bg-transparent')}>
      <div className="mx-auto flex h-[72px] max-w-[1400px] items-center justify-between gap-6 px-5 sm:px-8">
        <SectionLink id="top" className="rounded-lg"><Logo /></SectionLink>
        <nav aria-label="Landing" className="hidden items-center gap-9 lg:flex">
          {NAV.map((n) => n.to ? (
            <Link key={n.label} to={n.to} className={linkCls(false)}>{n.label}</Link>
          ) : (
            <SectionLink key={n.label} id={n.section!} className={linkCls(active === n.section)}>
              {n.label}
              <span aria-hidden className={cx('absolute -bottom-1 left-1/2 h-0.5 -translate-x-1/2 rounded-full bg-ball-500 transition-all duration-300',
                active === n.section ? 'w-full' : 'w-0')} />
            </SectionLink>
          ))}
        </nav>
        <div className="hidden lg:block"><AuthButtons /></div>
        <button className="-mr-2 rounded-lg p-2 text-white lg:hidden" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open}
          aria-controls="landing-menu" onClick={() => setOpen((o) => !o)}>
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>
      {open && (
        <div id="landing-menu" className="border-t border-white/10 px-5 pb-6 pt-3 animate-rise lg:hidden">
          <nav aria-label="Landing mobile" className="flex flex-col">
            {NAV.map((n) => n.to ? (
              <Link key={n.label} to={n.to} className="border-b border-white/10 py-3 text-base font-medium text-ink-200 hover:text-white">{n.label}</Link>
            ) : (
              <SectionLink key={n.label} id={n.section!} onNavigate={() => setOpen(false)}
                className={cx('border-b border-white/10 py-3 text-base font-medium', active === n.section ? 'text-white' : 'text-ink-200 hover:text-white')}>
                {n.label}
              </SectionLink>
            ))}
          </nav>
          <div className="mt-5"><AuthButtons stacked onNavigate={() => setOpen(false)} /></div>
        </div>
      )}
    </header>
  )
}

/* ------------------------------------------------------------------ hero */

const QUICK = [
  { to: '/players', label: 'Player Analytics', icon: <BarChart3 size={18} /> },
  { to: '/teams', label: 'Team Insights', icon: <TrendingUp size={18} /> },
  { to: '/predictions', label: 'AI Predictions', icon: <Brain size={18} /> },
  { to: '/shots', label: 'Shot Analysis', icon: <Target size={18} /> },
]

function Hero() {
  const { status } = useAuth()
  const signedIn = status === 'signedIn' || status === 'disabled'
  const delay = (ms: number) => ({ animationDelay: `${ms}ms` })
  return (
    <CourtScene variant="hero" className="min-h-[100svh]">
      <section id="top" aria-labelledby="hero-title"
        className="relative mx-auto flex min-h-[100svh] max-w-[1400px] flex-col px-5 pb-8 pt-28 sm:px-8 lg:justify-center lg:pb-16 lg:pt-28">
        <div className="relative z-10 max-w-xl lg:max-w-[46%]">
          <p className="animate-rise text-[11px] font-semibold uppercase tracking-[0.42em] text-ink-200 sm:text-xs" style={delay(80)}>
            Basketball analytics platform
          </p>
          <h1 id="hero-title" className="mt-5 font-brush text-[clamp(4rem,13vw,8.6rem)] font-normal uppercase leading-[0.9] text-white [text-shadow:0_6px_30px_rgb(0_0_0/0.35)]">
            <span className="block animate-rise -rotate-[4deg]" style={delay(180)}>Aim</span>
            <span className="block animate-rise pl-[0.4em] -rotate-[4deg]" style={delay(300)}>Higher</span>
          </h1>
          <p className="mt-7 max-w-md animate-rise text-lg leading-relaxed text-ink-200 sm:text-xl" style={delay(440)}>
            Data, Insights and AI for Smarter Basketball Decisions.
          </p>
          <div className="mt-9 flex flex-wrap gap-3 animate-rise" style={delay(560)}>
            <Link to={signedIn ? '/dashboard' : '/register'} className={pillPrimary}>
              {signedIn ? 'Open dashboard' : 'Get Started'} <ArrowRight size={17} />
            </Link>
            <Link to="/dashboard" className={pillGhost} aria-label="Watch demo: open the SportSense dashboard (sign-in required)">
              <Play size={15} className="fill-current" /> Watch Demo
            </Link>
          </div>
          <ul className="mt-12 grid max-w-lg grid-cols-2 gap-x-6 gap-y-3 animate-rise sm:flex sm:flex-wrap sm:gap-x-8" style={delay(680)}>
            {QUICK.map((q) => (
              <li key={q.to}>
                <Link to={q.to} className="group inline-flex items-center gap-2.5 text-sm text-ink-200 transition-colors hover:text-white">
                  <span className="text-white transition-colors group-hover:text-ball-400">{q.icon}</span>{q.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        {/* Ball: in flow below the text on phones, anchored on the court line on desktop. */}
        <div aria-hidden className="pointer-events-none relative mx-auto mt-6 w-[118%] max-w-[600px] translate-x-[13%] lg:absolute lg:left-[47%] lg:top-1/2 lg:mx-0 lg:mt-0 lg:w-[min(56vw,840px)] lg:max-w-none lg:-translate-y-[46%] lg:translate-x-0">
          <Basketball className="block w-full animate-ball-in" />
        </div>

        <SectionLink id="features" className="absolute bottom-6 right-6 hidden flex-col items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.3em] text-white/85 transition-colors hover:text-white lg:flex">
          <span className="[writing-mode:vertical-rl]">Explore</span>
          <ArrowDown size={18} className="animate-bounce" />
        </SectionLink>
      </section>
    </CourtScene>
  )
}

/* ------------------------------------------------------------------ live dataset strip */

/** The landing page reads only the public overview: every other analytics endpoint requires sign-in. */
const usePublicOverview = () => useApi('public:overview', api.publicOverview)

function datasetStats(m: PublicOverview['dataset']): { label: string; value: string; note: string }[] {
  const shots = m.shots_charted
  const out = [
    { label: 'Seasons', value: String(m.seasons.length), note: `${m.seasons[0]} to ${m.seasons[m.seasons.length - 1]}` },
    { label: 'Games', value: int(m.games), note: m.season_type.toLowerCase() },
    { label: 'Players', value: int(m.players), note: 'across all seasons' },
    { label: 'Teams', value: int(m.teams), note: m.league },
  ]
  if (shots) out.push({ label: 'Shots charted', value: int(shots), note: 'located field-goal attempts' })
  return out
}

function LiveStrip() {
  const state = usePublicOverview()
  return (
    <section aria-label="Dataset at a glance" className="theme-dark border-y border-white/5 bg-ink-950">
      <div className="mx-auto max-w-[1400px] px-5 py-8 sm:px-8">
        <Async state={state} compact loading={<div className="grid grid-cols-2 gap-4 sm:grid-cols-5">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-16" />)}</div>}>
          {(m) => (
            <dl className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
              {datasetStats(m.dataset).map((s) => (
                <div key={s.label} className="border-l-2 border-ball-500 pl-4">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-400">{s.label}</dt>
                  <dd className="mt-1 font-display text-4xl font-bold leading-none tabular-nums text-white">{s.value}</dd>
                  <dd className="mt-1 text-xs text-ink-400">{s.note}</dd>
                </div>
              ))}
            </dl>
          )}
        </Async>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ features */

const FEATURES = [
  {
    to: '/players', title: 'Player Analytics', icon: <BarChart3 size={22} />,
    body: 'Profiles for every player who took the floor: per-game and advanced stats, league percentiles, rolling performance trends and complete game logs.',
    points: ['Percentiles vs qualified players', 'Rolling 3–15 game trends', 'Searchable game logs'],
  },
  {
    to: '/teams', title: 'Team Insights', icon: <TrendingUp size={22} />,
    body: 'Standings, offensive and defensive ratings with league ranks, game-by-game margins and rosters for all 30 teams.',
    points: ['Offense and defense splits', 'Net rating and pace', 'Game-by-game margins'],
  },
  {
    to: '/predictions', title: 'AI Predictions', icon: <Brain size={22} />,
    body: 'Next-game points, rebounds and assists from models trained on earlier seasons and tested on a season they never saw.',
    points: ['80% prediction ranges', 'Per-feature explanations', 'Published test error'],
  },
  {
    to: '/shots', title: 'Shot Analysis', icon: <Target size={22} />,
    body: 'Court heatmaps from NBA shot-chart data in 2×2 ft cells, with accuracy by zone and distance against the league average.',
    points: ['Frequency and FG% views', 'Zone and distance profiles', 'Any player, team or league'],
  },
]

const MORE = [
  { to: '/compare', title: 'Compare players', body: 'Line up 2–5 players across production, shooting and percentiles.', icon: <GitCompareArrows size={18} /> },
  { to: '/matches', title: 'Match analytics', body: 'Every game with box scores, four factors and quarter-by-quarter shooting.', icon: <CalendarDays size={18} /> },
  { to: '/insights', title: 'Statistical insights', body: 'Backend-generated findings, each with the evidence behind it.', icon: <Lightbulb size={18} /> },
  { to: '/for-you', title: 'Your space', body: 'Follow players and teams and save comparisons with a free account.', icon: <Sparkles size={18} /> },
]

function SectionTitle({ id, eyebrow, title, body, dark }: { id: string; eyebrow: string; title: ReactNode; body?: ReactNode; dark?: boolean }) {
  return (
    <div className="max-w-2xl">
      <p className="text-xs font-semibold uppercase tracking-[0.3em] text-ball-400">{eyebrow}</p>
      <h2 id={id} className={cx('mt-3 font-display text-4xl font-bold uppercase leading-[0.95] tracking-tight sm:text-5xl', dark ? 'text-white' : 'text-ink-50')}>{title}</h2>
      {body && <p className="mt-4 text-base leading-relaxed text-ink-400">{body}</p>}
    </div>
  )
}

function Features() {
  return (
    <section id="features" aria-labelledby="features-title" className="scroll-mt-16 bg-ink-900">
      <div className="mx-auto max-w-[1400px] px-5 py-20 sm:px-8 lg:py-28">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <SectionTitle id="features-title" eyebrow="Platform features" title={<>Everything you need<br className="hidden sm:block" /> to read the game.</>}
            body="Four core tools built on one validated NBA dataset. Every chart and number is computed from real games; nothing is simulated." />
          <Link to="/dashboard" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ball-300 hover:underline">Open the dashboard <ArrowRight size={16} /></Link>
        </div>

        <div className="mt-12 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {FEATURES.map((f, i) => (
            <Link key={f.to} to={f.to}
              className="group relative flex flex-col overflow-hidden rounded-xl border border-ink-700 bg-ink-850 p-6 shadow-[0_1px_2px_rgb(20_20_20/0.04)] transition-all duration-300 hover:-translate-y-1 hover:border-transparent hover:shadow-[0_24px_48px_-24px_rgb(20_20_20/0.35)]">
              <span aria-hidden className="absolute inset-x-0 top-0 h-1 origin-left scale-x-0 bg-ball-500 transition-transform duration-300 group-hover:scale-x-100" />
              <div className="flex items-start justify-between">
                <span className="grid size-12 place-items-center rounded-xl bg-charcoal text-ball-500 transition-colors group-hover:bg-cta group-hover:text-white">{f.icon}</span>
                <span className="font-display text-4xl font-bold leading-none text-ink-700 transition-colors group-hover:text-ball-500/30">0{i + 1}</span>
              </div>
              <h3 className="mt-6 font-display text-2xl font-bold uppercase tracking-tight text-ink-50">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-400">{f.body}</p>
              <ul className="mt-5 space-y-1.5 text-sm text-ink-200">
                {f.points.map((p) => <li key={p} className="flex items-center gap-2"><span className="size-1.5 rounded-full bg-ball-500" />{p}</li>)}
              </ul>
              <span className="mt-auto inline-flex items-center gap-1 pt-6 text-sm font-semibold text-ball-300">
                Explore <ChevronRight size={16} className="transition-transform group-hover:translate-x-1" />
              </span>
            </Link>
          ))}
        </div>

        <div className="mt-5 grid gap-px overflow-hidden rounded-xl border border-ink-700 bg-ink-700 sm:grid-cols-2 xl:grid-cols-4">
          {MORE.map((m) => (
            <Link key={m.to} to={m.to} className="group flex gap-3.5 bg-ink-850 p-5 transition-colors hover:bg-ink-900">
              <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg bg-ball-500/10 text-ball-400">{m.icon}</span>
              <span>
                <span className="flex items-center gap-1 text-sm font-semibold text-ink-50">{m.title}<ChevronRight size={14} className="text-ink-600 transition-transform group-hover:translate-x-0.5 group-hover:text-ball-400" /></span>
                <span className="mt-0.5 block text-xs leading-relaxed text-ink-400">{m.body}</span>
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ live platform overview */

function LeadersPanel() {
  const state = usePublicOverview()
  const season = state.data?.scoring_leaders.season
  return (
    <div className="flex flex-col rounded-xl border border-white/10 bg-white/[0.03] p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ball-400">Player analytics · live</p>
          <h3 className="mt-1 font-display text-2xl font-bold uppercase tracking-tight text-white">Scoring leaders {season ?? ''}</h3>
        </div>
        <Users size={20} className="text-ink-400" />
      </div>
      <Async state={state} compact loading={<div className="mt-5 space-y-2">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>}>
        {({ scoring_leaders: b }) => {
          const top = b.leaders[0]?.value ?? 1
          return (
            <>
              <ol className="mt-5 space-y-1">
                {b.leaders.map((l) => (
                  <li key={l.player_id}>
                    <Link to={`/players/${l.player_id}`} className="group grid grid-cols-[1.25rem_2.75rem_1fr_auto] items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-white/5">
                      <span className={cx('font-display text-lg font-bold', l.rank === 1 ? 'text-ball-400' : 'text-ink-400')}>{l.rank}</span>
                      <PlayerAvatar name={l.name} highlight={l.rank === 1} className="size-11 text-base" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-white group-hover:text-ball-300">{l.name}</span>
                        <span className="mt-1 block h-1 overflow-hidden rounded-full bg-white/10">
                          <span className={cx('block h-full rounded-full', l.rank === 1 ? 'bg-ball-500' : 'bg-ball-500/50')} style={{ width: `${(l.value / top) * 100}%` }} />
                        </span>
                      </span>
                      <span className="text-right"><span className="font-display text-2xl font-bold tabular-nums text-white">{l.value.toFixed(1)}</span><span className="ml-1 text-[10px] text-ink-400">PPG</span></span>
                    </Link>
                  </li>
                ))}
              </ol>
              <p className="mt-3 text-[11px] text-ink-400">{b.qualification}</p>
            </>
          )
        }}
      </Async>
      <Link to="/dashboard" className="mt-auto inline-flex items-center gap-1 pt-5 text-sm font-semibold text-ball-300 hover:underline">Full league overview <ArrowRight size={15} /></Link>
    </div>
  )
}

const TARGET_LABEL: Record<string, string> = { pts: 'Points', reb: 'Rebounds', ast: 'Assists' }

function ModelsPanel() {
  const state = usePublicOverview()
  return (
    <div className="flex flex-col rounded-xl border border-white/10 bg-white/[0.03] p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ball-400">AI predictions · live</p>
          <h3 className="mt-1 font-display text-2xl font-bold uppercase tracking-tight text-white">Model scorecard</h3>
        </div>
        <Brain size={20} className="text-ink-400" />
      </div>
      <Async state={state} compact loading={<div className="mt-5 space-y-2">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-16" />)}</div>}>
        {({ models: st }) => st.status !== 'ready' ? (
          <p className="mt-5 text-sm text-ink-200">{st.message}</p>
        ) : (
          <>
            <ul className="mt-5 space-y-2.5">
              {st.models.map((m) => (
                <li key={m.target} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-lg bg-white/[0.04] px-4 py-3">
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-white">{TARGET_LABEL[m.target] ?? m.target_label}</span>
                    <span className="block text-xs text-ink-400">
                      {m.mae_improvement_vs_best_baseline_pct > 0
                        ? `${m.mae_improvement_vs_best_baseline_pct.toFixed(1)}% lower error than the best baseline`
                        : 'Does not beat the best baseline'}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block font-display text-3xl font-bold leading-none tabular-nums text-white">±{m.mae.toFixed(1)}</span>
                    <span className="text-[10px] uppercase tracking-wider text-ink-400">test MAE</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11px] text-ink-400">
              Trained on {st.train_seasons.join(' + ')}, tested on {st.test_season} games the models never saw. MAE = average absolute miss per game.
            </p>
          </>
        )}
      </Async>
      <Link to="/predictions" className="mt-auto inline-flex items-center gap-1 pt-5 text-sm font-semibold text-ball-300 hover:underline">Project a player <ArrowRight size={15} /></Link>
    </div>
  )
}

function Overview() {
  return (
    <section id="analytics" aria-labelledby="analytics-title" className="theme-dark tex-asphalt scroll-mt-16">
      <div className="mx-auto max-w-[1400px] px-5 py-20 sm:px-8 lg:py-28">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,2fr)] lg:gap-14">
          <div>
            <SectionTitle id="analytics-title" dark eyebrow="Platform overview" title={<>Live from<br />the dataset.</>}
              body="These panels are not screenshots. They are read from the SportSense API right now: the same numbers you get inside the dashboard." />
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/dashboard" className={pillPrimary}>Explore analytics <ArrowRight size={17} /></Link>
            </div>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <LeadersPanel />
            <ModelsPanel />
          </div>
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ how it works */

const STEPS = [
  { title: 'Collect', icon: <Database size={18} />, body: 'Regular-season data is pulled from NBA Stats with nba_api: game logs, player and team stats, standings and every located shot.' },
  { title: 'Validate & store', icon: <ShieldCheck size={18} />, body: 'The pipeline cross-checks totals, records every source request and writes the dataset to Firebase Firestore. Missing data stays missing.' },
  { title: 'Analyse', icon: <BarChart3 size={18} />, body: 'A FastAPI backend computes advanced metrics, percentiles, shot grids and evidence-backed insights for any season.' },
  { title: 'Predict', icon: <Brain size={18} />, body: 'Leakage-safe models project next-game points, rebounds and assists, and publish their real out-of-sample error.' },
]

function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className="scroll-mt-16 bg-ink-850">
      <div className="mx-auto max-w-[1400px] px-5 py-20 sm:px-8 lg:py-28">
        <SectionTitle id="how-title" eyebrow="How SportSense works" title="From box score to insight." />
        <ol className="relative mt-14 grid gap-10 md:grid-cols-2 xl:grid-cols-4 xl:gap-8">
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative">
              <div className="flex items-center gap-4">
                <span className="relative grid size-12 place-items-center rounded-full bg-charcoal text-ball-500 ring-8 ring-ink-850">{s.icon}</span>
                <span className="font-display text-5xl font-bold leading-none text-ink-700">0{i + 1}</span>
              </div>
              <h3 className="mt-5 font-display text-2xl font-bold uppercase tracking-tight text-ink-50">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-400">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ about */

function About() {
  return (
    <section id="about" aria-labelledby="about-title" className="scroll-mt-16 border-t border-ink-700 bg-ink-900">
      <div className="mx-auto grid max-w-[1400px] gap-12 px-5 py-20 sm:px-8 lg:grid-cols-2 lg:py-28">
        <div>
          <SectionTitle id="about-title" eyebrow="About SportSense" title={<>Built on real data.<br />Nothing invented.</>} />
          <p className="mt-6 max-w-xl text-base leading-relaxed text-ink-400">
            SportSense is a basketball analytics platform for fans, analysts and coaches who want answers they can trust.
            A free account unlocks the full platform: league, player and team analytics, shot charts and AI predictions,
            plus followed players and teams, personalised insights and saved comparisons.
          </p>
          <Link to="/data" className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-ball-300 hover:underline">
            See data sources &amp; methods <ArrowRight size={15} />
          </Link>
        </div>
        <ul className="grid gap-4 self-start">
          {[
            ['Transparent sources', 'Every number traces back to NBA Stats endpoints listed, with request counts and validation results, on the data sources page.'],
            ['Honest models', 'Prediction accuracy is measured on a held-out season and shown next to simple baselines, including where a model does not beat them.'],
            ['Private by design', 'Accounts use Firebase Authentication, and all personal data is read and written through the verified backend only.'],
          ].map(([t, b]) => (
            <li key={t} className="rounded-xl border border-ink-700 bg-ink-850 p-5">
              <p className="flex items-center gap-2.5 font-semibold text-ink-50"><span className="h-4 w-1 rounded-full bg-ball-500" />{t}</p>
              <p className="mt-1.5 pl-3.5 text-sm leading-relaxed text-ink-400">{b}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ final call to action + footer */

function FinalCta() {
  const { status } = useAuth()
  const signedIn = status === 'signedIn' || status === 'disabled'
  return (
    <section aria-labelledby="cta-title" className="bg-ink-900 px-5 pb-20 sm:px-8 lg:pb-28">
      <div className="theme-dark tex-court relative mx-auto max-w-[1400px] overflow-hidden rounded-2xl px-6 py-14 sm:px-12 lg:py-20">
        <div aria-hidden className="absolute inset-y-0 left-[58%] hidden w-3 -skew-x-[22deg] tex-line md:block" />
        <div aria-hidden className="absolute inset-y-0 left-[calc(58%+20px)] right-0 hidden -skew-x-[22deg] tex-asphalt md:block" />
        <Basketball shadow={false} className="pointer-events-none absolute -bottom-24 right-[4%] hidden w-[300px] md:block lg:w-[380px]" />
        <div className="relative max-w-xl">
          <h2 id="cta-title" className="font-display text-5xl font-bold uppercase leading-[0.9] tracking-tight text-white sm:text-6xl">Ready to aim higher?</h2>
          <p className="mt-4 text-base text-white/90">Create a free account to follow players and teams, get personalised insights and save comparisons. Sign in to open the full analytics platform.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to={signedIn ? '/dashboard' : '/register'} className={cx(pill, 'bg-white text-charcoal shadow-lg hover:-translate-y-0.5 hover:bg-warm')}>
              {signedIn ? 'Open dashboard' : 'Get Started'} <ArrowRight size={17} />
            </Link>
            {!signedIn && <Link to="/login" className={pillGhost}>Sign In</Link>}
          </div>
        </div>
      </div>
    </section>
  )
}

const YEAR = new Date().getFullYear()

function Footer() {
  const { status } = useAuth()
  const cols: { title: string; links: [string, string][] }[] = [
    { title: 'Analytics', links: [['Dashboard', '/dashboard'], ['Players', '/players'], ['Teams', '/teams'], ['Matches', '/matches']] },
    { title: 'Tools', links: [['Compare', '/compare'], ['Shot Analysis', '/shots'], ['Insights', '/insights'], ['Predictions', '/predictions']] },
    {
      title: 'Platform', links: [['Data sources & methods', '/data'],
        ...(status === 'signedIn' ? [['Account', '/account'], ['Saved comparisons', '/account/comparisons']] as [string, string][]
          : status === 'disabled' ? [] : [['Sign in', '/login'], ['Create account', '/register']] as [string, string][])],
    },
  ]
  return (
    <footer className="theme-dark bg-ink-950">
      <div className="mx-auto max-w-[1400px] px-5 pb-10 pt-16 sm:px-8">
        <div className="grid gap-10 md:grid-cols-[1.4fr_repeat(3,1fr)]">
          <div>
            <Logo />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-ink-400">Data, insights and AI for smarter basketball decisions.</p>
          </div>
          {cols.map((c) => (
            <nav key={c.title} aria-label={`Footer ${c.title}`}>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-400">{c.title}</p>
              <ul className="mt-4 space-y-2.5">
                {c.links.map(([label, to]) => <li key={to}><Link to={to} className="text-sm text-ink-200 transition-colors hover:text-ball-300">{label}</Link></li>)}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-14 flex flex-col gap-2 border-t border-white/10 pt-6 text-xs text-ink-400 sm:flex-row sm:justify-between">
          <p>© {YEAR} SportSense. Statistics from NBA Stats via nba_api.</p>
          <p>Not affiliated with or endorsed by the NBA.</p>
        </div>
      </div>
    </footer>
  )
}

/* ------------------------------------------------------------------ page */

export default function Landing() {
  const location = useLocation()
  // Deep links such as /#features scroll to their section once the page has rendered.
  useEffect(() => {
    const id = location.hash.slice(1)
    if (id) requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView())
  }, [location.hash])

  return (
    <div className="min-h-dvh overflow-x-clip bg-ink-900">
      <LandingNav />
      <main>
        <Hero />
        <LiveStrip />
        <Features />
        <Overview />
        <HowItWorks />
        <About />
        <FinalCta />
      </main>
      <Footer />
    </div>
  )
}
