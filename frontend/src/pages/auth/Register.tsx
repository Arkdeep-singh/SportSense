import { Check, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { authMessage, passwordProblems } from '../../auth/errors'
import { safeNext } from '../../auth/RequireAuth'
import { Spinner } from '../../components/ui/primitives'
import { Alert, AuthLayout, Field, Submit } from './AuthLayout'

const RULES = ['At least 8 characters', 'At least one letter', 'At least one number']

export default function Register() {
  const { register, status, user } = useAuth()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const problems = passwordProblems(password)
  const mismatch = confirm.length > 0 && confirm !== password
  const nameOk = name.trim().length >= 1 && name.trim().length <= 50 && !/[<>]/.test(name)

  if (status === 'loading') return <Spinner label="Checking your session" />
  if (status === 'signedIn' && user && !busy) return <Navigate to={user.emailVerified ? next : '/verify-email'} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (problems.length || mismatch || !nameOk) return
    setError(null)
    setBusy(true)
    try {
      await register(name.trim(), email.trim(), password)
      navigate(`/verify-email?sent=1&next=${encodeURIComponent(next)}`, { replace: true })
    } catch (err) {
      setError(authMessage(err))
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Create your account" subtitle="Follow teams and players, save comparisons and get personalised insights."
      footer={<>Already have an account? <Link to="/login" className="font-medium text-ball-300 hover:underline">Sign in</Link></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Display name" name="name" autoComplete="nickname" maxLength={50} required value={name} onChange={(e) => setName(e.target.value)}
          error={name && !nameOk ? 'Use 1–50 characters without < or >.' : null} />
        <Field label="Email" name="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        <Field label="Password" name="password" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)}
          hint={password ? (
            <ul className="mt-1 grid grid-cols-3 gap-1">
              {RULES.map((r) => {
                const ok = !problems.includes(r)
                return <li key={r} className={ok ? 'flex items-center gap-1 text-good' : 'flex items-center gap-1 text-ink-400'}>{ok ? <Check size={12} /> : <X size={12} />}{r}</li>
              })}
            </ul>
          ) : 'Use at least 8 characters with letters and numbers.'} />
        <Field label="Confirm password" name="confirm" type="password" autoComplete="new-password" required value={confirm}
          onChange={(e) => setConfirm(e.target.value)} error={mismatch ? 'Passwords do not match.' : null} />
        <Submit loading={busy} disabled={!email || !nameOk || problems.length > 0 || !confirm || mismatch}>Create account</Submit>
        <p className="text-center text-[11px] text-ink-400">We'll send a verification link to your email. Your password is handled by Firebase Authentication and never stored by SportSense.</p>
      </form>
    </AuthLayout>
  )
}
