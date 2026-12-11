import { MailCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { authMessage } from '../../auth/errors'
import { safeNext } from '../../auth/RequireAuth'
import { Spinner } from '../../components/ui/primitives'
import { Alert, AuthLayout } from './AuthLayout'

const RESEND_COOLDOWN_S = 60

export default function VerifyEmail() {
  const { status, user, resendVerification, checkVerification, logout } = useAuth()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'), '/for-you')
  const navigate = useNavigate()
  const [msg, setMsg] = useState<{ tone: 'error' | 'success' | 'info'; text: string } | null>(
    params.get('sent') === '1' ? { tone: 'success', text: 'Account created. We sent a verification link to your email.' } : null)
  const [busy, setBusy] = useState<'check' | 'resend' | null>(null)
  const [cooldown, setCooldown] = useState(params.get('sent') === '1' ? RESEND_COOLDOWN_S : 0)

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  if (status === 'loading') return <Spinner label="Checking your session" />
  if (status === 'signedOut') return <Navigate to={`/login?next=${encodeURIComponent('/verify-email')}`} replace />
  if (user?.emailVerified && !busy) return <Navigate to={next} replace />

  const check = async () => {
    setBusy('check')
    setMsg(null)
    try {
      if (await checkVerification()) navigate(next, { replace: true })
      else setMsg({ tone: 'info', text: 'Not verified yet. Open the link in the email, then try again.' })
    } catch (e) {
      setMsg({ tone: 'error', text: authMessage(e) })
    } finally {
      setBusy(null)
    }
  }

  const resend = async () => {
    setBusy('resend')
    setMsg(null)
    try {
      await resendVerification()
      setCooldown(RESEND_COOLDOWN_S)
      setMsg({ tone: 'success', text: 'Verification email sent again.' })
    } catch (e) {
      setMsg({ tone: 'error', text: authMessage(e) })
    } finally {
      setBusy(null)
    }
  }

  return (
    <AuthLayout title="Verify your email" subtitle={<>We sent a verification link to <b className="text-ink-50">{user?.email}</b>.</>}
      footer={<button onClick={() => void logout()} className="text-ball-300 hover:underline">Use a different account</button>}>
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-xl border border-ink-700 bg-ink-850 p-4 text-sm text-ink-200">
          <MailCheck size={22} className="shrink-0 text-ball-400" />
          <span>Open the link in that email to unlock favourites, saved comparisons and personalised insights. You can keep browsing analytics meanwhile.</span>
        </div>
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <button onClick={check} disabled={busy !== null}
          className="flex h-11 w-full items-center justify-center rounded-xl bg-cta text-sm font-semibold text-white transition-colors hover:bg-cta-hover disabled:opacity-60">
          {busy === 'check' ? 'Checking…' : "I've verified my email"}
        </button>
        <button onClick={resend} disabled={busy !== null || cooldown > 0}
          className="flex h-11 w-full items-center justify-center rounded-xl border border-ink-700 text-sm font-medium text-ink-200 hover:border-ball-500 disabled:opacity-50">
          {busy === 'resend' ? 'Sending…' : cooldown > 0 ? `Resend email (${cooldown}s)` : 'Resend email'}
        </button>
        <p className="text-center text-xs text-ink-400"><Link to="/dashboard" className="hover:text-ball-300">Continue browsing analytics</Link></p>
      </div>
    </AuthLayout>
  )
}
