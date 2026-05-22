import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Filter, TerminalSquare, X } from 'lucide-react'
import { shallow } from 'zustand/shallow'
import { useI18n } from '../i18n'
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
  reviewActions?: ReactNode
}

const sourceLineClassName = {
  compile:
    'border-l-[hsl(var(--tv-blue)/0.45)] bg-[hsl(var(--tv-blue)/0.04)]',
  runtime:
    'border-l-[hsl(var(--tv-green)/0.45)] bg-[hsl(var(--tv-green)/0.04)]',
} as const

const toneClassName = {
  error: 'text-[hsl(var(--tv-red))]',
  warn: 'text-[hsl(var(--tv-amber))]',
  info: 'text-foreground/88',
} as const

export default function ConsolePanel({
  embedded = false,
  onHide,
  reviewActions,
}: ConsolePanelProps) {
  const { t } = useI18n()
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
    ? 'flex-1 min-h-0 overflow-auto bg-[hsl(var(--surface-soft)/0.16)] px-2 py-2 font-mono text-[11px] select-text'
    : 'flex-1 min-h-0 overflow-auto bg-[hsl(var(--surface-soft)/0.12)] px-2 py-2 font-mono text-[11px] select-text'

  return (
    <div className="flex h-full flex-col bg-transparent">
      <div className={headerClassName}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.52)] text-muted-foreground">
              <TerminalSquare size={15} />
            </div>
            <div className="min-w-0 truncate text-sm font-semibold text-foreground">{t('console.title')}</div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {reviewActions}
            <div className="rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.52)] px-3 py-2 text-[11px] font-medium text-foreground">
              {t('console.entries', { count: entries.length })}
            </div>
            <div className="flex items-center gap-1 rounded-[14px] border border-border/80 bg-[hsl(var(--surface-soft)/0.72)] p-1">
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
                      ? 'bg-[hsl(var(--surface-soft)/0.62)] text-foreground shadow-[0_1px_0_hsl(var(--foreground)/0.06)]'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {value === 'all' ? t('console.all') : value === 'compile' ? t('console.compile') : t('console.runtime')}
                </button>
              ))}
            </div>
            {onHide ? (
              <button
                type="button"
                onClick={onHide}
                className="inline-flex h-9 items-center gap-2 rounded-[14px] border border-border/80 bg-[hsl(var(--surface-soft)/0.72)] px-3 text-xs font-medium text-foreground transition hover:border-primary/25 hover:bg-[hsl(var(--surface-soft)/0.9)]"
                title={t('console.hideTitle')}
              >
                <X size={14} />
                {t('console.hide')}
              </button>
            ) : null}
          </div>
        </div>
      </div>

      <div ref={scrollRef} className={bodyClassName}>
        {visibleEntries.length === 0 ? (
          <div className="flex h-full min-h-[120px] items-center justify-center rounded-[16px] border border-dashed border-border/70 bg-[hsl(var(--surface-soft)/0.28)] text-center text-muted-foreground/80">
            {t('console.empty')}
          </div>
        ) : (
          <div className="overflow-hidden rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.18)]">
            {visibleEntries.map((entry) => (
              <div
                key={entry.id}
                title={entry.source === 'compile' ? t('console.compileOutput') : t('console.runtimeOutput')}
                className={`border-l-2 px-3 py-1.5 ${
                  sourceLineClassName[entry.source]
                } ${entry.id === visibleEntries[0]?.id ? '' : 'border-t border-t-border/40'}`}
              >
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
