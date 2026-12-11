import { useId, type ReactNode } from 'react'
import { cx } from '../ui/primitives'

/** SportSense mark: three rising bars in basketball orange. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cx('shrink-0', className)} aria-hidden>
      <rect x="2.5" y="13" width="5" height="9" rx="1.2" fill="#F4511E" />
      <rect x="9.5" y="8" width="5" height="14" rx="1.2" fill="#F4511E" />
      <rect x="16.5" y="2" width="5" height="20" rx="1.2" fill="#F4511E" />
    </svg>
  )
}

/** Mark + wordmark. The wordmark follows the surrounding text colour (white on dark, charcoal on light). */
export function Logo({ compact = false, size = 'md', className }: { compact?: boolean; size?: 'md' | 'lg'; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-2.5', className)}>
      <LogoMark className={size === 'lg' ? 'size-8' : 'size-7'} />
      {!compact && (
        <span className={cx('font-sans font-extrabold tracking-tight text-ink-50', size === 'lg' ? 'text-2xl' : 'text-[19px]')}>
          SportSense
        </span>
      )}
    </span>
  )
}

/**
 * Illustrated basketball with a cast shadow, drawn in SVG (pebbled leather from turbulence lighting,
 * seams, spherical shading). Decorative only.
 */
export function Basketball({ className, shadow = true }: { className?: string; shadow?: boolean }) {
  const uid = useId().replace(/:/g, '')
  const id = (n: string) => `${uid}-${n}`
  const R = 210
  return (
    <svg viewBox={shadow ? '-235 -235 640 545' : '-215 -215 430 430'} className={className} aria-hidden>
      <defs>
        <radialGradient id={id('base')} cx="36%" cy="30%" r="78%">
          <stop offset="0" stopColor="#ff9358" />
          <stop offset="0.32" stopColor="#f05f22" />
          <stop offset="0.68" stopColor="#c9400f" />
          <stop offset="1" stopColor="#5a1804" />
        </radialGradient>
        <radialGradient id={id('shade')} cx="34%" cy="28%" r="82%">
          <stop offset="0.5" stopColor="#000" stopOpacity="0" />
          <stop offset="0.86" stopColor="#1a0500" stopOpacity="0.38" />
          <stop offset="1" stopColor="#0d0200" stopOpacity="0.72" />
        </radialGradient>
        <radialGradient id={id('rim')} cx="70%" cy="78%" r="40%">
          <stop offset="0" stopColor="#ff7a3d" stopOpacity="0.28" />
          <stop offset="1" stopColor="#ff7a3d" stopOpacity="0" />
        </radialGradient>
        <filter id={id('pebble')} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="1.25" numOctaves="2" seed="7" result="noise" />
          <feDiffuseLighting in="noise" surfaceScale="2.4" lightingColor="#ffffff" result="lit">
            <feDistantLight azimuth="225" elevation="48" />
          </feDiffuseLighting>
          <feComposite in="lit" in2="SourceGraphic" operator="in" />
        </filter>
        <filter id={id('soft')} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="16" />
        </filter>
        <filter id={id('spec')} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="22" />
        </filter>
        <clipPath id={id('clip')}><circle r={R} /></clipPath>
      </defs>

      {shadow && (
        <g>
          {/* long cast shadow toward the lower right (light from the upper left) */}
          <ellipse cx="128" cy="92" rx="265" ry="182" transform="rotate(28 128 92)" fill="#0b0302" opacity="0.62" filter={`url(#${id('soft')})`} />
          <ellipse cx="40" cy="40" rx="215" ry="205" fill="#0b0302" opacity="0.45" filter={`url(#${id('soft')})`} />
        </g>
      )}

      <g clipPath={`url(#${id('clip')})`}>
        <circle r={R} fill={`url(#${id('base')})`} />
        <rect x={-R} y={-R} width={2 * R} height={2 * R} fill="#fff" filter={`url(#${id('pebble')})`} opacity="0.5" style={{ mixBlendMode: 'multiply' }} />
        <g transform="rotate(-24)" fill="none" strokeLinecap="round">
          <g stroke="#1b0b05" strokeWidth="8.5">
            <path d={`M 0 ${-R} A 62 ${R} 0 0 1 0 ${R}`} />
            <path d={`M ${-R} 0 A ${R} 52 0 0 0 ${R} 0`} />
            <path d="M -126 -168 Q -36 0 -126 168" />
            <path d="M 150 -147 Q 72 0 150 147" />
          </g>
          <g stroke="#ff9a62" strokeWidth="1.6" opacity="0.22" transform="translate(-3 -3)">
            <path d={`M 0 ${-R} A 62 ${R} 0 0 1 0 ${R}`} />
            <path d={`M ${-R} 0 A ${R} 52 0 0 0 ${R} 0`} />
            <path d="M -126 -168 Q -36 0 -126 168" />
            <path d="M 150 -147 Q 72 0 150 147" />
          </g>
        </g>
        <circle r={R} fill={`url(#${id('rim')})`} />
        <circle r={R} fill={`url(#${id('shade')})`} />
        <ellipse cx="-82" cy="-98" rx="78" ry="48" transform="rotate(-32 -82 -98)" fill="#fff4ea" opacity="0.22" filter={`url(#${id('spec')})`} />
      </g>
    </svg>
  )
}

/**
 * The court scene from the brand imagery: charcoal asphalt, a diagonal painted line and the orange court.
 * `variant` picks the split geometry (hero: left/right on desktop; panel: lower diagonal).
 */
export function CourtScene({ variant = 'hero', className, children }: { variant?: 'hero' | 'panel'; className?: string; children?: ReactNode }) {
  return (
    <div className={cx('theme-dark relative isolate overflow-hidden tex-asphalt', className)}>
      <div aria-hidden className={cx('absolute inset-0 tex-line', variant === 'hero' ? 'court-split-line' : 'court-panel-line')} />
      <div aria-hidden className={cx('absolute inset-0 tex-court', variant === 'hero' ? 'court-split-court' : 'court-panel-court')} />
      {/* soft vignette for depth */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_100%_at_50%_40%,transparent_55%,rgb(0_0_0/0.45))]" />
      {children}
    </div>
  )
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')
}

/** Monogram avatar for a player (no external images: every mark comes from the player's own name). */
export function PlayerAvatar({ name, highlight, className }: { name: string; highlight?: boolean; className?: string }) {
  return (
    <span aria-hidden className={cx('grid shrink-0 place-items-center rounded-full font-display font-bold tracking-wide',
      highlight ? 'bg-cta text-white' : 'bg-ink-50 text-ink-900', className)}>
      {initials(name)}
    </span>
  )
}

/**
 * Jersey graphic for profile headers: the player's real jersey number (or initials when the source has none)
 * and surname on an orange court-textured tank top.
 */
export function Jersey({ name, number, className }: { name: string; number: string | null | undefined; className?: string }) {
  const uid = useId().replace(/:/g, '')
  const surname = (name.split(/\s+/).slice(1).join(' ') || name).toUpperCase()
  const label = number ? number : initials(name)
  return (
    <svg viewBox="0 0 200 220" className={cx('shrink-0', className)} role="img" aria-label={number ? `${name}, jersey number ${number}` : name}>
      <defs>
        <linearGradient id={`${uid}-j`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff6a35" />
          <stop offset="0.55" stopColor="#e4521f" />
          <stop offset="1" stopColor="#a8310d" />
        </linearGradient>
        <filter id={`${uid}-d`} x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#000" floodOpacity="0.45" />
        </filter>
      </defs>
      <path filter={`url(#${uid}-d)`} fill={`url(#${uid}-j)`} stroke="#f7f7f5" strokeWidth="5" strokeLinejoin="round"
        d="M62 12 Q100 52 138 12 L164 20 Q158 66 186 84 L186 206 Q100 216 14 206 L14 84 Q42 66 36 20 Z" />
      <path d="M62 12 Q100 52 138 12" fill="none" stroke="#202124" strokeWidth="3" opacity="0.5" />
      <text x="100" y="86" textAnchor="middle" fill="#fff" fontFamily="Barlow Condensed, Inter, sans-serif" fontWeight="700"
        fontSize="17" letterSpacing="2" {...(surname.length > 11 ? { textLength: 132, lengthAdjust: 'spacingAndGlyphs' } : {})}>{surname}</text>
      <text x="100" y="178" textAnchor="middle" fill="#fff" stroke="#202124" strokeWidth="2.5" paintOrder="stroke"
        fontFamily="Barlow Condensed, Inter, sans-serif" fontWeight="800" fontSize={label.length > 2 ? 64 : 92}>{label}</text>
    </svg>
  )
}
