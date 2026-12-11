import { Search, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { api } from '../api/endpoints'
import { useApi, useDebounced } from '../hooks/useApi'
import type { PlayerSearchResult } from '../types/api'
import { cx } from './ui/primitives'

/** Debounced autocomplete over GET /players/search (all seasons). */
export function PlayerSearch({ onSelect, placeholder = 'Search players…', exclude = [], autoFocus, className }: {
  onSelect: (p: PlayerSearchResult) => void
  placeholder?: string
  exclude?: number[]
  autoFocus?: boolean
  className?: string
}) {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const q = useDebounced(text.trim(), 220)
  const listId = useId()
  const box = useRef<HTMLDivElement>(null)
  const state = useApi(q.length >= 2 ? `search:${q}` : null, () => api.searchPlayers(q, 8))
  const results = (state.data ?? []).filter((r) => !exclude.includes(r.player_id))

  useEffect(() => {
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  const choose = (p: PlayerSearchResult) => {
    onSelect(p)
    setText('')
    setOpen(false)
    setActive(0)
  }

  return (
    <div ref={box} className={cx('relative', className)}>
      <div className="flex h-9 items-center gap-2 rounded-lg border border-ink-700 bg-ink-900 px-2.5 transition-colors focus-within:border-ball-500 focus-within:bg-ink-850">
        <Search size={15} className="shrink-0 text-ink-400" />
        <input
          role="combobox"
          aria-expanded={open && q.length >= 2}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-label="Search players"
          autoFocus={autoFocus}
          value={text}
          placeholder={placeholder}
          onChange={(e) => { setText(e.target.value); setOpen(true); setActive(0) }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)) }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
            else if (e.key === 'Enter' && results[active]) { e.preventDefault(); choose(results[active]) }
            else if (e.key === 'Escape') setOpen(false)
          }}
          className="min-w-0 flex-1 bg-transparent text-sm text-ink-50 outline-none placeholder:text-ink-400"
        />
        {text && <button aria-label="Clear search" onClick={() => setText('')} className="text-ink-400 hover:text-ink-50"><X size={14} /></button>}
      </div>
      {open && q.length >= 2 && (
        <ul id={listId} role="listbox" className="absolute z-40 mt-1.5 max-h-80 w-full min-w-64 overflow-auto rounded-xl border border-ink-700 bg-ink-850 p-1 shadow-[0_18px_40px_-12px_rgb(20_20_20/0.25)]">
          {state.loading && <li className="px-3 py-2 text-xs text-ink-400">Searching…</li>}
          {state.error && <li className="px-3 py-2 text-xs text-bad">{state.error.message}</li>}
          {!state.loading && !state.error && results.length === 0 && <li className="px-3 py-2 text-xs text-ink-400">No players match “{q}”.</li>}
          {results.map((r, i) => (
            <li
              key={r.player_id}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => { e.preventDefault(); choose(r) }}
              className={cx('flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm', i === active ? 'bg-ink-800 text-ink-50' : 'text-ink-200')}
            >
              <span className="truncate">{r.name}</span>
              <span className="shrink-0 text-[11px] text-ink-400">{r.position ?? '—'} · {r.last_team ?? '—'}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
