import { KeyRound } from 'lucide-react'
import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Card, EmptyState, Spinner } from '../components/ui/primitives'
import { missingFirebaseEnv } from '../lib/firebase'
import { useAuth } from './AuthContext'

export function AuthNotConfigured() {
  return (
    <Card>
      <EmptyState icon={<KeyRound size={18} />} title="Accounts are not configured on this deployment"
        hint={<>SportSense requires sign-in, so the platform cannot be opened until Firebase Authentication is configured. Set {missingFirebaseEnv.join(', ')} in frontend/.env.</>} />
    </Card>
  )
}

/** Full-screen state shown instead of any platform UI while the session is unknown or unavailable. */
function GateScreen({ children }: { children: ReactNode }) {
  return <div className="grid min-h-dvh place-items-center bg-ink-900 px-4"><div className="w-full max-w-md">{children}</div></div>
}

/**
 * Route guard. Children (and therefore page content and API calls) render only for a signed-in user;
 * while Firebase restores the session nothing but a loading state is shown, and signed-out visitors are
 * sent to /login with the requested page in `next`.
 * `verified` additionally requires a verified email (personal features).
 */
export function RequireAuth({ children, verified = false, fullScreen = false }: { children: ReactNode; verified?: boolean; fullScreen?: boolean }) {
  const { status, user } = useAuth()
  const location = useLocation()
  const next = encodeURIComponent(location.pathname + location.search + location.hash)
  if (status === 'disabled') return fullScreen ? <GateScreen><AuthNotConfigured /></GateScreen> : <AuthNotConfigured />
  if (status === 'loading') return fullScreen ? <GateScreen><Spinner label="Checking your session" /></GateScreen> : <Spinner label="Checking your session" />
  if (status === 'signedOut' || !user) return <Navigate to={`/login?next=${next}`} replace />
  if (verified && !user.emailVerified) return <Navigate to={`/verify-email?next=${next}`} replace />
  return <>{children}</>
}

/** Only allows internal paths as post-login redirect targets (prevents open redirects). */
export function safeNext(raw: string | null, fallback = '/dashboard'): string {
  if (!raw) return fallback
  try {
    const decoded = decodeURIComponent(raw)
    return decoded.startsWith('/') && !decoded.startsWith('//') ? decoded : fallback
  } catch {
    return fallback
  }
}
