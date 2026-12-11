import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { authMessage } from '../../auth/errors'
import { safeNext } from '../../auth/RequireAuth'
import { Spinner } from '../../components/ui/primitives'
import { Alert, AuthLayout, Field, Submit } from './AuthLayout'

export default function Login() {
  const { login, status, user, notice, clearNotice } = useAuth()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (status === 'loading') return <Spinner label="Checking your session" />
  if (status === 'signedIn' && user && !busy) {
    return <Navigate to={user.emailVerified ? next : `/verify-email?next=${encodeURIComponent(next)}`} replace />
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    clearNotice()
    setBusy(true)
    try {
      const u = await login(email.trim(), password)
      navigate(u.emailVerified ? next : `/verify-email?next=${encodeURIComponent(next)}`, { replace: true })
    } catch (err) {
      setError(authMessage(err))
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to your SportSense account."
      footer={<>New to SportSense? <Link to={`/register${params.get('next') ? `?next=${encodeURIComponent(next)}` : ''}`} className="font-medium text-ball-300 hover:underline">Create an account</Link></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {params.get('next') && !notice && params.get('reset') !== '1' && <Alert tone="info">Please sign in to access SportSense.</Alert>}
        {params.get('reset') === '1' && <Alert tone="success">Password updated. Sign in with your new password.</Alert>}
        {notice === 'account_deleted' && <Alert tone="info">Your account and data were deleted.</Alert>}
        {notice === 'signed_out_everywhere' && <Alert tone="info">You were signed out on all devices.</Alert>}
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Email" name="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required value={password}
          onChange={(e) => setPassword(e.target.value)}
          hint={<Link to={`/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ''}`} className="text-ball-300 hover:underline">Forgot password?</Link>} />
        <Submit loading={busy} disabled={!email || !password}>Sign in</Submit>
      </form>
    </AuthLayout>
  )
}
