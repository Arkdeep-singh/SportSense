import { signOut } from 'firebase/auth'
import { config } from '../lib/config'
import { getFirebaseAuth } from '../lib/firebase'
import type { ApiErrorBody } from '../types/api'

/** Error carrying the backend's {"error": {code, message, details}} envelope. */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details: unknown

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

type Params = Record<string, string | number | boolean | null | undefined>

export function buildUrl(path: string, params?: Params): string {
  const url = new URL(config.apiBaseUrl.replace(/\/$/, '') + path)
  for (const [k, v] of Object.entries(params ?? {})) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v))
  }
  return url.toString()
}

/**
 * Session cache: identical GETs share one in-flight request and reuse the result for CACHE_TTL_MS.
 * The dataset only changes when the pipeline runs, so this removes repeat requests when navigating.
 * Failed requests are evicted so a retry really re-fetches. The cache is cleared whenever the signed-in
 * user changes (AuthContext), so analytics fetched for one account are never reused after sign-out.
 */
const CACHE_TTL_MS = 10 * 60 * 1000
const cache = new Map<string, { at: number; promise: Promise<unknown> }>()

/** Bearer header with the signed-in user's Firebase ID token (analytics endpoints require sign-in). */
async function authHeader(forceRefresh: boolean): Promise<Record<string, string>> {
  const user = getFirebaseAuth()?.currentUser
  if (!user) return {}
  try {
    return { Authorization: `Bearer ${await user.getIdToken(forceRefresh)}` }
  } catch {
    return {} // the backend answers 401 and the route guard sends the user to sign in
  }
}

async function request<T>(url: string): Promise<T> {
  const send = async (forceRefresh: boolean) => {
    try {
      return await fetch(url, { headers: { Accept: 'application/json', ...(await authHeader(forceRefresh)) } })
    } catch {
      throw new ApiError(0, 'network_error', 'Cannot reach the SportSense API. Is the backend running?')
    }
  }
  const parse = async (r: Response) => {
    try {
      return (await r.json()) as unknown
    } catch {
      return null /* non-JSON body */
    }
  }
  const codeOf = (b: unknown) => (b as ApiErrorBody | null)?.error?.code

  let res = await send(false)
  let body = await parse(res)
  if (res.status === 401 && (codeOf(body) === 'token_expired' || codeOf(body) === 'invalid_token') && getFirebaseAuth()?.currentUser) {
    res = await send(true) // one retry with a freshly issued token
    body = await parse(res)
  }
  if (res.status === 401 && codeOf(body) === 'token_revoked') {
    const auth = getFirebaseAuth()
    if (auth?.currentUser) await signOut(auth) // "sign out everywhere" elsewhere: end this session too
  }
  if (!res.ok) {
    const err = (body as ApiErrorBody | null)?.error
    throw new ApiError(res.status, err?.code ?? 'http_error', err?.message ?? `Request failed (${res.status})`, err?.details)
  }
  return body as T
}

export function apiGet<T>(path: string, params?: Params): Promise<T> {
  const url = buildUrl(path, params)
  const hit = cache.get(url)
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.promise as Promise<T>
  const promise = request<T>(url).catch((e) => {
    cache.delete(url)
    throw e
  })
  cache.set(url, { at: Date.now(), promise })
  return promise
}

export function clearApiCache(): void {
  cache.clear()
}
