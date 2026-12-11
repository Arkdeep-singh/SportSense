import { signOut } from 'firebase/auth'
import { getFirebaseAuth } from '../lib/firebase'
import type { ApiErrorBody } from '../types/api'
import { ApiError, buildUrl } from './client'

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

/**
 * Request to an authenticated endpoint with the current user's Firebase ID token.
 * - A 403 email_not_verified right after verification triggers one refresh-and-retry.
 * - The SDK refreshes tokens automatically before they expire.
 * - If the backend still reports an expired/invalid token, the token is force-refreshed once and the
 *   request retried.
 * - A revoked session ("sign out of all devices" elsewhere) signs the user out locally.
 * Responses are never cached on the client (personal data).
 */
export async function authed<T>(method: Method, path: string, body?: unknown, params?: Record<string, string>): Promise<T> {
  const auth = getFirebaseAuth()
  const user = auth?.currentUser
  if (!auth || !user) throw new ApiError(401, 'auth_required', 'Sign in to use this feature.')

  const send = async (forceRefresh: boolean) => {
    let token: string
    try {
      token = await user.getIdToken(forceRefresh)
    } catch {
      await signOut(auth)
      throw new ApiError(401, 'token_revoked', 'Your session has ended. Please sign in again.')
    }
    try {
      return await fetch(buildUrl(path, params), {
        method,
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        cache: 'no-store',
      })
    } catch {
      throw new ApiError(0, 'network_error', 'Cannot reach the SportSense API. Is the backend running?')
    }
  }

  const parse = async (res: Response) => {
    if (res.status === 204) return { ok: true, data: undefined, err: undefined }
    let data: unknown = null
    try { data = await res.json() } catch { /* empty body */ }
    return { ok: res.ok, data, err: (data as ApiErrorBody | null)?.error }
  }

  let res = await send(false)
  let parsed = await parse(res)
  if (res.status === 401 && (parsed.err?.code === 'token_expired' || parsed.err?.code === 'invalid_token')) {
    res = await send(true)
    parsed = await parse(res)
  }
  if (res.status === 403 && parsed.err?.code === 'email_not_verified') {
    // The email may have been verified after this token was issued (e.g. just now, in another tab).
    // Ask Firebase for the current state; if verified, a fresh token carries email_verified=true.
    try { await user.reload() } catch { /* keep original error */ }
    if (user.emailVerified) {
      res = await send(true)
      parsed = await parse(res)
    }
  }
  if (res.status === 401 && parsed.err?.code === 'token_revoked') {
    await signOut(auth)
  }
  if (!parsed.ok) {
    throw new ApiError(res.status, parsed.err?.code ?? 'http_error', parsed.err?.message ?? `Request failed (${res.status})`, parsed.err?.details)
  }
  return parsed.data as T
}
