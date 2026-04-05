import { useEffect, useMemo, useRef, useState } from 'react'
import { Filter, TerminalSquare, X } from 'lucide-react'
import { shallow } from 'zustand/shallow'
import { useAppStore } from '../store/appStore'

type ConsoleEntry = {
  id: string
  message: string
  source: 'compile' | 'runtime'
  tone: 'error' | 'warn' | 'info'
}

type ConsolePanelProps = {
  embedded?: boolean
  onHide?: () => void
}

const sourceChipClassName = {
  compile:
    'border-[hsl(var(--tv-blue)/0.3)] bg-[hsl(var(--tv-blue)/0.12)] text-[hsl(var(--tv-blue))]',
  runtime:
    'border-[hsl(var(--tv-green)/0.3)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]',
} as const

const toneClassName = {
  error: 'text-[hsl(var(--tv-red))]',
  warn: 'text-[hsl(var(--tv-amber))]',
  info: 'text-foreground/88',
} as const

export default function ConsolePanel({
  embedded = false,
  onHide,
}: ConsolePanelProps) {
  const { compileLog, runtimeLogs } = useAppStore(
    (state) => ({
      compileLog: state.compileLog,
      runtimeLogs: state.result?.runtimeLogs ?? [],
    }),
    shallow
  )
  const [filter, setFilter] = useState<'all' | 'compile' | 'runtime'>('all')
  const scrollRef = useRef<HTMLDivElement>(null)

  const entries = useMemo<ConsoleEntry[]>(() => {
    const nextEntries: ConsoleEntry[] = []

    ;(compileLog || []).forEach((entry, index) => {
      const level = (entry.level || 'info').toLowerCase()
      nextEntries.push({
        id: `compile:${index}:${entry.message}`,
        message: `${level.toUpperCase()}: ${entry.message}`,
        source: 'compile',
        tone: level === 'error' ? 'error' : level === 'warn' || level === 'warning' ? 'warn' : 'info',
      })
    })

    ;(runtimeLogs || []).forEach((message, index) => {
      const normalized = message.toLowerCase()
      nextEntries.push({
        id: `runtime:${index}:${message}`,
        message,
        source: 'runtime',
        tone:
          normalized.includes('error') || normalized.includes('exception')
            ? 'error'
            : normalized.includes('warn')
              ? 'warn'
              : 'info',
      })
    })

    return nextEntries
  }, [compileLog, runtimeLogs])

  const visibleEntries = useMemo(
    () => (filter === 'all' ? entries : entries.filter((entry) => entry.source === filter)),
    [entries, filter]
  )

  useEffect(() => {
    const node = scrollRef.current
    if (!node) return
    node.scrollTop = node.scrollHeight
  }, [visibleEntries])

  const headerClassName = embedded
    ? 'border-b border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.72),transparent)] px-3 py-2.5'
    : 'border-b border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.68),transparent)] px-4 py-3'

  const bodyClassName = embedded
    ? 'flex-1 min-h-0 overflow-auto bg-[hsl(var(--background)/0.42)] px-2 py-2 font-mono text-[11px]'
    : 'flex-1 min-h-0 overflow-auto bg-[hsl(var(--background)/0.32)] px-2 py-2 font-mono text-[11px]'

  return (
    <div className="flex h-full flex-col bg-transparent">
      <div className={headerClassName}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-2xl border border-border/70 bg-background/55 text-muted-foreground">
              <TerminalSquare size={15} />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-foreground">Pine Console</div>
              <div className="text-[11px] text-muted-foreground">
                Compile diagnostics and runtime `log.*` output.
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-2xl border border-border/70 bg-background/55 px-3 py-2 text-[11px] font-medium text-foreground">
              {entries.length} entries
            </div>
            <div className="flex items-center gap-1 rounded-2xl border border-border/80 bg-[hsl(var(--surface-soft)/0.72)] p-1">
              <div className="flex h-7 w-7 items-center justify-center text-muted-foreground">
                <Filter size={14} />
              </div>
              {(['all', 'compile', 'runtime'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setFilter(value)}
                  className={`rounded-xl px-3 py-1.5 text-[11px] font-medium transition ${
                    filter === value
                      ? 'bg-background text-foreground shadow-[0_1px_0_hsl(var(--foreground)/0.08)]'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {value === 'all' ? 'All' : value === 'compile' ? 'Compile' : 'Runtime'}
                </button>
              ))}
            </div>
            {onHide ? (
              <button
                type="button"
                onClick={onHide}
                className="inline-flex h-9 items-center gap-2 rounded-2xl border border-border/80 bg-[hsl(var(--surface-soft)/0.72)] px-3 text-xs font-medium text-foreground transition hover:border-primary/25 hover:bg-[hsl(var(--surface-soft)/0.9)]"
                title="Hide Pine console"
              >
                <X size={14} />
                Hide
              </button>
            ) : null}
          </div>
        </div>
      </div>

      <div ref={scrollRef} className={bodyClassName}>
        {visibleEntries.length === 0 ? (
          <div className="flex h-full min-h-[120px] items-center justify-center rounded-[20px] border border-dashed border-border/70 bg-[hsl(var(--surface-soft)/0.28)] text-center text-muted-foreground/80">
            No Pine output yet.
          </div>
        ) : (
          <div className="space-y-1.5">
            {visibleEntries.map((entry) => (
              <div
                key={entry.id}
                className="rounded-[18px] border border-border/60 bg-[hsl(var(--surface-soft)/0.24)] px-3 py-2"
              >
                <div className="mb-1.5 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em]">
                  <span
                    className={`rounded-full border px-2 py-1 leading-none ${sourceChipClassName[entry.source]}`}
                  >
                    {entry.source}
                  </span>
                </div>
                <div className={`whitespace-pre-wrap break-words leading-5 ${toneClassName[entry.tone]}`}>
                  {entry.message}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
