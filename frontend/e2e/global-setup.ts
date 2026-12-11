import { admin, firebaseApiKey } from './admin'

/**
 * The whole platform requires sign-in, so the analytics tests run as a real, verified, disposable
 * Firebase account (sportsense-e2e+<random>@example.com) created with the Admin SDK and deleted in
 * global-teardown. Its credentials and an ID token (for cross-checking the API) are handed to the
 * test workers through process.env; nothing is written to disk.
 */
export default async function globalSetup() {
  const apiKey = firebaseApiKey()
  if (!apiKey) throw new Error('frontend/.env with the Firebase web config is required: every SportSense page needs sign-in')

  const email = `sportsense-e2e+v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@example.com`
  const password = `Viewer${Math.random().toString(36).slice(2, 10)}7`
  admin('create', email, { E2E_PASSWORD: password })

  // ID token for apiJson(): the same Firebase sign-in the web app performs.
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  })
  if (!res.ok) {
    admin('delete', email)
    throw new Error(`test account sign-in failed (${res.status})`)
  }
  const { idToken } = (await res.json()) as { idToken: string }

  process.env.E2E_EMAIL = email
  process.env.E2E_PASSWORD = password
  process.env.E2E_ID_TOKEN = idToken
}
