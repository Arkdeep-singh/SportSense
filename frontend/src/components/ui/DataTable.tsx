import { ArrowDown, ArrowUp } from 'lucide-react'
import type { ReactNode } from 'react'
import { cx } from './primitives'

export interface Column<T> {
  key: string
  header: ReactNode
  cell: (row: T, index: number) => ReactNode
  align?: 'left' | 'right' | 'center'
  sortable?: boolean
  className?: string
  /** Hide on narrow screens */
  hideBelow?: 'sm' | 'md' | 'lg'
  title?: string
}

const HIDE = { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell' }

/** Accessible table. Sorting is controlled by the caller (usually server-side via the API). */
export function DataTable<T>({ columns, rows, rowKey, sort, order, onSort, onRowClick, highlight, dense }: {
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string | number
  sort?: string
  order?: 'asc' | 'desc'
  onSort?: (key: string) => void
  onRowClick?: (row: T) => void
  highlight?: (row: T) => boolean
  dense?: boolean
}) {
  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <table className="w-full min-w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            {columns.map((c) => {
              const active = sort === c.key
              const align = c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left'
              return (
                <th
                  key={c.key}
                  scope="col"
                  title={c.title}
                  aria-sort={active ? (order === 'asc' ? 'ascending' : 'descending') : undefined}
                  className={cx('sticky top-0 border-b border-ink-700 bg-ink-850 px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-ink-400 whitespace-nowrap',
                    align, c.hideBelow && HIDE[c.hideBelow], c.className)}
                >
                  {c.sortable && onSort ? (
                    <button onClick={() => onSort(c.key)} className={cx('inline-flex items-center gap-1 uppercase hover:text-ink-50', active && 'text-ball-300')}>
                      {c.header}
                      {active && (order === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
                    </button>
                  ) : c.header}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr
              key={rowKey(r)}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              className={cx('group', onRowClick && 'cursor-pointer', highlight?.(r) && 'bg-ball-500/[0.06]')}
            >
              {columns.map((c) => (
                <td
                  key={c.key}
                  className={cx('border-b border-ink-800 px-2.5 tabular-nums text-ink-200 group-hover:bg-ink-800/60 whitespace-nowrap',
                    dense ? 'py-1.5' : 'py-2.5',
                    c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left',
                    c.hideBelow && HIDE[c.hideBelow], c.className)}
                >
                  {c.cell(r, i)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
