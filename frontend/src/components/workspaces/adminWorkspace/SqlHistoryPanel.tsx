import { Database, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { SqlQueryEntry } from '../../../lib/observability'
import { cn } from '../../../lib/cn'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import { EmptyBlock, SectionTitle, StatusBanner } from './AdminPrimitives'
import { useSqlQueriesFeed } from './useObservabilityFeed'
import { useVirtualRows } from './useVirtualRows'

const ROW_HEIGHT = 104

type SortKey = 'timestamp' | 'duration_ms' | 'rows_affected' | 'rows_returned' | 'operation'
type Direction = 'asc' | 'desc'

const formatTime = (value: string) => {
  const date = new Date(value)
  return `${date.toLocaleTimeString()}.${String(date.getMilliseconds()).padStart(3, '0')}`
}

const formatDuration = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(value < 10 ? 2 : 1)} ms` : 'n/a'

const formatCount = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? new Intl.NumberFormat().format(value) : 'n/a'

const searchableText = (entry: SqlQueryEntry) =>
  `${entry.operation} ${entry.statement} ${entry.summary ?? ''} ${entry.target}`.toLowerCase()

const sortEntries = (entries: SqlQueryEntry[], sort: SortKey, direction: Direction) => {
  const sorted = [...entries].sort((left, right) => {
    let value = 0
    if (sort === 'duration_ms') {
      value = (left.duration_ms ?? -1) - (right.duration_ms ?? -1)
    } else if (sort === 'rows_affected') {
      value = (left.rows_affected ?? -1) - (right.rows_affected ?? -1)
    } else if (sort === 'rows_returned') {
      value = (left.rows_returned ?? -1) - (right.rows_returned ?? -1)
    } else if (sort === 'operation') {
      value = left.operation.localeCompare(right.operation)
    } else {
      value = left.id - right.id
    }
    return direction === 'asc' ? value : -value
  })
  return sorted
}

export default function SqlHistoryPanel() {
  const { connected, entries, error, limit } = useSqlQueriesFeed()
  const [query, setQuery] = useState('')
  const [operation, setOperation] = useState('')
  const [success, setSuccess] = useState('')
  const [sort, setSort] = useState<SortKey>('timestamp')
  const [direction, setDirection] = useState<Direction>('desc')
  const [errorDismissed, setErrorDismissed] = useState(false)

  useEffect(() => {
    setErrorDismissed(false)
  }, [error])

  const operations = useMemo(
    () => Array.from(new Set(entries.map((entry) => entry.operation))).sort(),
    [entries],
  )
  const visibleEntries = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    const filtered = entries
      .filter((entry) => !operation || entry.operation === operation)
      .filter((entry) => {
        if (success === 'success') return entry.success
        if (success === 'failure') return !entry.success
        return true
      })
      .filter((entry) => !normalizedQuery || searchableText(entry).includes(normalizedQuery))
    return sortEntries(filtered, sort, direction)
  }, [direction, entries, operation, query, sort, success])
  const virtual = useVirtualRows(visibleEntries, ROW_HEIGHT, 8)

  return (
    <section className="overflow-hidden rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)]">
      <div className="border-b border-border/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <SectionTitle icon={Database} label="Live SQL history" />
              <span
                className={cn(
                  'rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em]',
                  connected
                    ? 'border-[hsl(var(--tv-green)/0.24)] bg-[hsl(var(--tv-green)/0.08)] text-[hsl(var(--tv-green))]'
                    : 'border-border/60 bg-[hsl(var(--surface-soft)/0.34)] text-muted-foreground',
                )}
              >
                {connected ? 'live' : 'waiting'}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>{visibleEntries.length} shown</span>
              <span>{entries.length} retained</span>
              <span>Limit {limit}</span>
            </div>
          </div>
          <div className="grid w-full gap-2 sm:grid-cols-[minmax(220px,1fr)_140px_132px_150px_116px] xl:w-auto">
            <div className="relative">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search SQL"
                className="pl-8"
                aria-label="Search SQL history"
              />
            </div>
            <Select value={operation} onChange={(event) => setOperation(event.target.value)} aria-label="SQL operation">
              <option value="">All ops</option>
              {operations.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </Select>
            <Select value={success} onChange={(event) => setSuccess(event.target.value)} aria-label="SQL status">
              <option value="">Any status</option>
              <option value="success">Success</option>
              <option value="failure">Failure</option>
            </Select>
            <Select value={sort} onChange={(event) => setSort(event.target.value as SortKey)} aria-label="Sort SQL history">
              <option value="timestamp">Time</option>
              <option value="duration_ms">Duration</option>
              <option value="rows_affected">Rows affected</option>
              <option value="rows_returned">Rows returned</option>
              <option value="operation">Operation</option>
            </Select>
            <Select value={direction} onChange={(event) => setDirection(event.target.value as Direction)} aria-label="SQL sort direction">
              <option value="desc">Desc</option>
              <option value="asc">Asc</option>
            </Select>
          </div>
        </div>
      </div>

      {error && !errorDismissed ? (
        <div className="p-3">
          <StatusBanner tone="danger" message={error} onClose={() => setErrorDismissed(true)} />
        </div>
      ) : null}

      {visibleEntries.length === 0 ? (
        <EmptyBlock label="No SQL queries match the filters" />
      ) : (
        <div
          ref={virtual.listRef}
          onScroll={(event) => virtual.setScrollTop(event.currentTarget.scrollTop)}
          className="h-[360px] overflow-auto [scrollbar-gutter:stable] [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border/70 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:w-2"
        >
          <div style={{ height: virtual.topPadding }} />
          {virtual.visible.map((entry) => (
            <SqlRow key={entry.id} entry={entry} />
          ))}
          <div style={{ height: virtual.bottomPadding }} />
        </div>
      )}
    </section>
  )
}

function SqlRow({ entry }: { entry: SqlQueryEntry }) {
  return (
    <div className="grid h-[104px] grid-cols-[92px_minmax(0,1fr)_116px_112px_112px] gap-3 border-b border-border/50 px-4 py-3 text-xs hover:bg-[hsl(var(--surface-soft)/0.24)]">
      <div className="min-w-0">
        <div className="font-mono text-[11px] text-muted-foreground">{formatTime(entry.timestamp)}</div>
        <div
          className={cn(
            'mt-2 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold',
            entry.success
              ? 'border-primary/24 bg-primary/10 text-primary'
              : 'border-destructive/35 bg-destructive/10 text-destructive',
          )}
        >
          {entry.success ? 'OK' : 'ERR'}
        </div>
      </div>
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 rounded-full border border-border/60 bg-[hsl(var(--surface-soft)/0.32)] px-2 py-0.5 text-[10px] font-semibold text-foreground">
            {entry.operation}
          </span>
          <span className="truncate text-muted-foreground">{entry.summary ?? entry.target}</span>
        </div>
        <div className="mt-2 max-h-10 overflow-hidden font-mono text-[11px] leading-5 text-foreground" title={entry.statement}>
          {entry.statement}
        </div>
        {entry.error ? (
          <div className="mt-1 truncate text-[11px] text-destructive" title={entry.error}>
            {entry.error}
          </div>
        ) : null}
      </div>
      <Metric label="Duration" value={formatDuration(entry.duration_ms)} />
      <Metric label="Affected" value={formatCount(entry.rows_affected)} />
      <Metric label="Returned" value={formatCount(entry.rows_returned)} />
    </div>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 text-right">
      <div className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
      <div className="mt-2 truncate font-mono text-[12px] font-semibold text-foreground">{value}</div>
    </div>
  )
}
