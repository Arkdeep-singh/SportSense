import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../api/client'

export interface ApiState<T> {
  data: T | undefined
  error: ApiError | undefined
  loading: boolean
  reload: () => void
}

/**
 * Runs `fetcher` whenever `key` changes. Pass key = null to skip (e.g. missing inputs).
 * Stale responses from a previous key are ignored, so fast filter changes never show old data.
 */
export function useApi<T>(key: string | null, fetcher: () => Promise<T>): ApiState<T> {
  const [state, setState] = useState<{ key: string | null; data?: T; error?: ApiError }>({ key: null })
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    if (key === null) return
    let active = true
    fetcher()
      .then((data) => active && setState({ key, data }))
      .catch((e: unknown) => {
        if (!active) return
        const err = e instanceof ApiError ? e : new ApiError(0, 'client_error', String(e))
        setState({ key, error: err })
      })
    return () => {
      active = false
    }
    // fetcher identity changes every render; key captures its inputs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, nonce])

  const reload = useCallback(() => setNonce((n) => n + 1), [])
  const current = state.key === key
  return {
    data: current ? state.data : undefined,
    error: current ? state.error : undefined,
    loading: key !== null && (!current || (state.data === undefined && state.error === undefined)),
    reload,
  }
}

export function useDebounced<T>(value: T, ms = 250): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}
