import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { authMessage } from '../../auth/errors'
import { Alert, AuthLayout, Field, Submit } from './AuthLayout'

export default function ForgotPassword() {
  const { resetPassword } = useAuth()
  const [params] = useSearchParams()
  const [email, setEmail] = useState(params.get('email') ?? '')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await resetPassword(email.trim())
      setSent(true)
    } catch (err) {
      // Firebase does not reveal whether an account exists; only show actionable errors.
      const msg = authMessage(err)
      if (msg === 'Incorrect email or password.') setSent(true)
      else setError(msg)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Reset your password" subtitle="Enter your account email and we'll send you a reset link."
      footer={<Link to="/login" className="font-medium text-ball-300 hover:underline">Back to sign in</Link>}>
      {sent ? (
        <Alert tone="success">If an account exists for <b>{email.trim()}</b>, a password-reset link is on its way. Check your inbox and spam folder; the link expires after a short time.</Alert>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          {error && <Alert tone="error">{error}</Alert>}
          <Field label="Email" name="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          <Submit loading={busy} disabled={!email}>Send reset link</Submit>
        </form>
      )}
    </AuthLayout>
  )
}
