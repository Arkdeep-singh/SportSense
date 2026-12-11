import { applyActionCode, confirmPasswordReset, verifyPasswordResetCode } from 'firebase/auth'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { authMessage, passwordProblems } from '../../auth/errors'
import { Spinner } from '../../components/ui/primitives'
import { getFirebaseAuth } from '../../lib/firebase'
import { Alert, AuthLayout, Field, Submit } from './AuthLayout'

/**
 * In-app handler for Firebase email action links (?mode=verifyEmail|resetPassword&oobCode=...).
 * Used when the Firebase email templates' action URL points at <site>/auth/action; the default
 * Firebase-hosted handler also works and returns users to /verify-email or /login.
 */
export default function AuthAction() {
  const [params] = useSearchParams()
  const mode = params.get('mode')
  const code = params.get('oobCode') ?? ''
  const auth = getFirebaseAuth()
  const { status, checkVerification } = useAuth()
  const navigate = useNavigate()
  const valid = Boolean(auth && code)
  const [state, setState] = useState<'working' | 'ok' | 'error' | 'form'>(valid ? 'working' : 'error')
  const [error, setError] = useState<string | null>(valid ? null : 'This link is invalid or incomplete.')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const ran = useRef(false) // one-time codes must be applied exactly once (StrictMode runs effects twice)

  useEffect(() => {
    if (ran.current) return
    ran.current = true
    if (!auth || !code) return
    const run = async () => {
      try {
        if (mode === 'verifyEmail') {
          await applyActionCode(auth, code)
          setState('ok')
        } else if (mode === 'resetPassword') {
          const e = await verifyPasswordResetCode(auth, code)
          setEmail(e)
          setState('form')
        } else {
          setState('error')
          setError('Unsupported action.')
        }
      } catch (e) {
        setState('error')
        setError(authMessage(e))
      }
    }
    void run()
  }, [auth, code, mode])

  // If the verifying user is signed in in this tab, refresh their token before offering the feed link.
  // (runs once: checkVerification updates the auth context, which gives it a new identity)
  const [refreshed, setRefreshed] = useState(false)
  const refreshStarted = useRef(false)
  useEffect(() => {
    if (state !== 'ok' || mode !== 'verifyEmail' || status !== 'signedIn' || refreshStarted.current) return
    refreshStarted.current = true
    checkVerification().catch(() => undefined).finally(() => setRefreshed(true))
  }, [state, mode, status, checkVerification])
  const finishing = state === 'ok' && mode === 'verifyEmail' && status === 'signedIn' && !refreshed

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!auth || passwordProblems(pw).length) return
    setBusy(true)
    try {
      await confirmPasswordReset(auth, code, pw)
      navigate('/login?reset=1', { replace: true })
    } catch (err) {
      setError(authMessage(err))
      setBusy(false)
    }
  }

  const title = mode === 'resetPassword' ? 'Choose a new password' : 'Email verification'
  return (
    <AuthLayout title={title}>
      {state === 'working' && <Spinner label="Checking link" />}
      {state === 'error' && <div className="space-y-4"><Alert tone="error">{error}</Alert><Link to="/login" className="text-sm text-ball-300 hover:underline">Back to sign in</Link></div>}
      {finishing && <Spinner label="Updating your session" />}
      {state === 'ok' && !finishing && (
        <div className="space-y-4">
          <Alert tone="success">Your email is verified.</Alert>
          <Link to={status === 'signedIn' ? '/for-you' : '/login'} className="flex h-11 items-center justify-center rounded-xl bg-cta text-sm font-semibold text-white transition-colors hover:bg-cta-hover">
            {status === 'signedIn' ? 'Go to your feed' : 'Sign in'}
          </Link>
        </div>
      )}
      {state === 'form' && (
        <form onSubmit={submit} className="space-y-4" noValidate>
          {error && <Alert tone="error">{error}</Alert>}
          <p className="text-sm text-ink-400">For <b className="text-ink-50">{email}</b></p>
          <Field label="New password" name="new-password" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)}
            error={pw && passwordProblems(pw).length ? passwordProblems(pw).join(' · ') : null} />
          <Submit loading={busy} disabled={!pw || passwordProblems(pw).length > 0}>Update password</Submit>
        </form>
      )}
    </AuthLayout>
  )
}
