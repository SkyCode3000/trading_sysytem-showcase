import { Activity, Search, ScrollText } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { ServerLogEntry } from '../../../lib/observability'
import { cn } from '../../../lib/cn'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import { EmptyBlock, SectionTitle, StatusBanner } from './AdminPrimitives'
import { useServerLogsFeed } from './useObservabilityFeed'
import { useVirtualRows } from './useVirtualRows'

const ROW_HEIGHT = 92

const formatTime = (value: string) => {
  const date = new Date(value)
  return `${date.toLocaleTimeString()}.${String(date.getMilliseconds()).padStart(3, '0')}`
}

const levelClassName = (level: string) => {
  const normalized = level.toUpperCase()
  if (normalized === 'ERROR') return 'border-destructive/35 bg-destructive/10 text-destructive'
  if (normalized === 'WARN') return 'border-[hsl(var(--tv-yellow)/0.38)] bg-[hsl(var(--tv-yellow)/0.10)] text-[hsl(var(--tv-yellow))]'
  if (normalized === 'DEBUG' || normalized === 'TRACE') {
    return 'border-primary/24 bg-primary/10 text-primary'
  }
  return 'border-border/70 bg-[hsl(var(--surface-soft)/0.34)] text-foreground'
}

const searchableText = (entry: ServerLogEntry) =>
  `${entry.level} ${entry.target} ${entry.message} ${JSON.stringify(entry.fields ?? {})}`.toLowerCase()

export default function ServerLogsPanel() {
  const { connected, entries, error, limit } = useServerLogsFeed()
  const [level, setLevel] = useState('')
  const [query, setQuery] = useState('')
  const [target, setTarget] = useState('')
  const [errorDismissed, setErrorDismissed] = useState(false)

  useEffect(() => {
    setErrorDismissed(false)
  }, [error])

  const levels = useMemo(
    () => Array.from(new Set(entries.map((entry) => entry.level.toUpperCase()))).sort(),
    [entries],
  )
  const visibleEntries = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    const normalizedTarget = target.trim().toLowerCase()
    return [...entries]
      .reverse()
      .filter((entry) => !level || entry.level.toUpperCase() === level)
      .filter((entry) => !normalizedTarget || entry.target.toLowerCase().includes(normalizedTarget))
      .filter((entry) => !normalizedQuery || searchableText(entry).includes(normalizedQuery))
  }, [entries, level, query, target])
  const virtual = useVirtualRows(visibleEntries, ROW_HEIGHT, 8)

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <SectionTitle icon={ScrollText} label="Server logs" />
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
          <div className="flex min-w-[280px] flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search logs"
                className="pl-8"
                aria-label="Search server logs"
              />
            </div>
            <div className="w-32">
              <Select value={level} onChange={(event) => setLevel(event.target.value)} aria-label="Log level">
                <option value="">All levels</option>
                {levels.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </div>
        <div className="mt-3">
          <Input
            value={target}
            onChange={(event) => setTarget(event.target.value)}
            placeholder="Filter target/module"
            aria-label="Filter log target"
          />
        </div>
      </section>

      {error && !errorDismissed ? (
        <StatusBanner tone="danger" message={error} onClose={() => setErrorDismissed(true)} />
      ) : null}

      <section className="overflow-hidden rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)]">
        <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
          <SectionTitle icon={Activity} label="Live stream" />
          <div className="text-xs text-muted-foreground">Newest first</div>
        </div>
        {visibleEntries.length === 0 ? (
          <EmptyBlock label="No server logs match the filters" />
        ) : (
          <div
            ref={virtual.listRef}
            onScroll={(event) => virtual.setScrollTop(event.currentTarget.scrollTop)}
            className="h-[620px] overflow-auto [scrollbar-gutter:stable] [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border/70 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:w-2"
          >
            <div style={{ height: virtual.topPadding }} />
            {virtual.visible.map((entry) => (
              <LogRow key={entry.id} entry={entry} />
            ))}
            <div style={{ height: virtual.bottomPadding }} />
          </div>
        )}
      </section>
    </div>
  )
}

function LogRow({ entry }: { entry: ServerLogEntry }) {
  const fields = JSON.stringify(entry.fields ?? {})
  return (
    <div
      className="grid h-[92px] grid-cols-[92px_minmax(0,1fr)] gap-3 border-b border-border/50 px-4 py-3 text-xs hover:bg-[hsl(var(--surface-soft)/0.24)]"
      title={entry.message}
    >
      <div className="min-w-0">
        <div className="font-mono text-[11px] text-muted-foreground">{formatTime(entry.timestamp)}</div>
        <div
          className={cn(
            'mt-2 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold',
            levelClassName(entry.level),
          )}
        >
          {entry.level.toUpperCase()}
        </div>
      </div>
      <div className="min-w-0">
        <div className="truncate font-medium text-foreground">{entry.message}</div>
        <div className="mt-1 truncate font-mono text-[11px] text-muted-foreground" title={entry.target}>
          {entry.target}
          {entry.file ? ` ${entry.file}${entry.line ? `:${entry.line}` : ''}` : ''}
        </div>
        {fields && fields !== '{}' ? (
          <div className="mt-1 truncate font-mono text-[11px] text-muted-foreground" title={fields}>
            {fields}
          </div>
        ) : null}
      </div>
    </div>
  )
}
