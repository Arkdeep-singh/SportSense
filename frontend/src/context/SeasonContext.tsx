import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { api } from '../api/endpoints'
import { useApi } from '../hooks/useApi'

interface SeasonCtx {
  season: string | null
  seasons: string[]
  setSeason: (s: string) => void
  loading: boolean
  error: string | null
  reload: () => void
}

const Ctx = createContext<SeasonCtx | null>(null)
const STORAGE_KEY = 'sportsense.season'

function readStored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

/** Global season selection. Available seasons come from GET /seasons; the choice persists per browser. */
export function SeasonProvider({ children }: { children: ReactNode }) {
  const { data, error, loading, reload } = useApi('seasons', api.seasons)
  const [chosen, setChosen] = useState<string | null>(readStored)

  const season = data ? (chosen && data.seasons.includes(chosen) ? chosen : data.default_season) : null

  const setSeason = useCallback((s: string) => {
    setChosen(s)
    try {
      localStorage.setItem(STORAGE_KEY, s)
    } catch {
      /* storage unavailable: selection still applies for this session */
    }
  }, [])

  const value = useMemo<SeasonCtx>(
    () => ({ season, seasons: data?.seasons ?? [], setSeason, loading, error: error?.message ?? null, reload }),
    [season, data, setSeason, loading, error, reload],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useSeason(): SeasonCtx {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useSeason must be used inside SeasonProvider')
  return ctx
}
