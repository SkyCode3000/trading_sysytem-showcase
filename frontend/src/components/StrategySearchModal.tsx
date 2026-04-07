import { Check, Clock3, Search, X } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { cn } from '../lib/cn'
import IconButton from './ui/IconButton'
import Input from './ui/Input'
import Modal from './ui/Modal'

type StrategyOption = {
  id: string
  name: string
  code: string
}

type StrategySearchModalProps = {
  open: boolean
  strategies: StrategyOption[]
  activeStrategyId: string | null
  onSelect: (strategyId: string) => void
  onClose: () => void
  title?: string
}

const RECENT_STRATEGIES_STORAGE_KEY = 'pine_terminal_recent_optimizer_strategies_v1'
const RECENT_STRATEGIES_LIMIT = 8

const readRecentStrategyIds = () => {
  if (typeof window === 'undefined') return [] as string[]
  try {
    const raw = window.localStorage.getItem(RECENT_STRATEGIES_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
  } catch {
    return []
  }
}

const writeRecentStrategyIds = (strategyIds: string[]) => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      RECENT_STRATEGIES_STORAGE_KEY,
      JSON.stringify(strategyIds.slice(0, RECENT_STRATEGIES_LIMIT)),
    )
  } catch {
    // Ignore localStorage failures.
  }
}

const rememberRecentStrategy = (strategyId: string) => {
  const previous = readRecentStrategyIds()
  const next = [strategyId, ...previous.filter((item) => item !== strategyId)]
  writeRecentStrategyIds(next)
}

const strategyPreview = (code: string) => {
  const meaningfulLine = code
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith('//'))

  if (!meaningfulLine) return 'Saved strategy'
  if (meaningfulLine.length <= 96) return meaningfulLine
  return `${meaningfulLine.slice(0, 93)}...`
}

const strategyLineCount = (code: string) =>
  code
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0).length

export default function StrategySearchModal({
  open,
  strategies,
  activeStrategyId,
  onSelect,
  onClose,
  title = 'Strategy source',
}: StrategySearchModalProps) {
  const [query, setQuery] = useState('')
  const [recentStrategyIds, setRecentStrategyIds] = useState<string[]>([])
  const inputRef = useRef<HTMLInputElement | null>(null)
  const deferredQuery = useDeferredValue(query)
  const normalizedQuery = deferredQuery.trim().toLowerCase()

  useEffect(() => {
    if (!open) return
    setQuery('')
    setRecentStrategyIds(readRecentStrategyIds())
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [open])

  const strategiesWithMeta = useMemo(
    () =>
      strategies.map((strategy) => ({
        ...strategy,
        preview: strategyPreview(strategy.code),
        lines: strategyLineCount(strategy.code),
      })),
    [strategies],
  )

  const recentRank = useMemo(
    () => new Map(recentStrategyIds.map((strategyId, index) => [strategyId, index])),
    [recentStrategyIds],
  )

  const visibleStrategies = useMemo(() => {
    const filtered = strategiesWithMeta.filter((strategy) => {
      if (!normalizedQuery) return true
      return (
        strategy.name.toLowerCase().includes(normalizedQuery) ||
        strategy.preview.toLowerCase().includes(normalizedQuery)
      )
    })

    return filtered.sort((left, right) => {
      const leftIsCurrent = left.id === activeStrategyId
      const rightIsCurrent = right.id === activeStrategyId
      if (leftIsCurrent !== rightIsCurrent) return leftIsCurrent ? -1 : 1

      const leftRecent = recentRank.get(left.id) ?? Number.MAX_SAFE_INTEGER
      const rightRecent = recentRank.get(right.id) ?? Number.MAX_SAFE_INTEGER
      if (leftRecent !== rightRecent) return leftRecent - rightRecent

      return left.name.localeCompare(right.name)
    })
  }, [activeStrategyId, normalizedQuery, recentRank, strategiesWithMeta])

  const recentStrategies = useMemo(
    () =>
      recentStrategyIds
        .map((strategyId) => strategiesWithMeta.find((strategy) => strategy.id === strategyId))
        .filter((item): item is (typeof strategiesWithMeta)[number] => Boolean(item)),
    [recentStrategyIds, strategiesWithMeta],
  )

  const handleSelect = (strategyId: string) => {
    rememberRecentStrategy(strategyId)
    setRecentStrategyIds(readRecentStrategyIds())
    onSelect(strategyId)
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabel={title}
      overlayClassName="items-start overflow-y-auto px-3 py-5 md:px-5 md:py-7"
      panelClassName="my-auto h-[min(700px,84vh)] w-[min(860px,92vw)] overflow-hidden p-0"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-border/60 px-5 py-4">
          <div className="min-w-0">
            <div className="truncate text-[18px] font-semibold text-foreground">{title}</div>
          </div>
          <div className="flex items-center gap-2">
            <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-2.5 py-1 text-[11px] text-muted-foreground">
              {strategies.length} saved
            </div>
            <IconButton
              icon={<X size={15} />}
              onClick={onClose}
              title="Close"
              className="h-9 w-9 rounded-[11px]"
            />
          </div>
        </div>

        <div className="space-y-3 border-b border-border/50 px-5 py-4">
          <div className="relative">
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search strategy by name or code"
              className="pl-9 pr-9"
              aria-label="Search strategy"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition hover:text-foreground"
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            ) : null}
          </div>

          {recentStrategies.length > 0 && !normalizedQuery ? (
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              <div className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-medium text-muted-foreground">
                <Clock3 size={12} />
                Recent
              </div>
              {recentStrategies.slice(0, 6).map((strategy) => (
                <button
                  key={`recent-${strategy.id}`}
                  type="button"
                  onClick={() => handleSelect(strategy.id)}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-[11px] border px-2.5 py-1.5 text-xs transition',
                    strategy.id === activeStrategyId
                      ? 'border-primary/30 bg-primary/12 text-primary'
                      : 'border-border/75 bg-[hsl(var(--surface-soft)/0.38)] text-foreground/88 hover:border-primary/18 hover:text-foreground',
                  )}
                >
                  <span className="truncate">{strategy.name}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex min-h-0 flex-1 flex-col px-5 py-4">
          <div className="mb-2 text-xs text-muted-foreground">{visibleStrategies.length} strategies</div>
          <div className="min-h-0 overflow-hidden rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.14)]">
            <div className="h-full overflow-y-auto">
              {visibleStrategies.length === 0 ? (
                <div className="flex h-full min-h-[240px] items-center justify-center px-6 text-center">
                  <div>
                    <div className="text-sm font-medium text-foreground">No matching strategies</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      Try another name or code fragment.
                    </div>
                  </div>
                </div>
              ) : (
                <div>
                  {visibleStrategies.map((strategy) => {
                    const isCurrent = strategy.id === activeStrategyId
                    const isRecent = !isCurrent && recentRank.has(strategy.id)

                    return (
                      <button
                        key={strategy.id}
                        type="button"
                        onClick={() => handleSelect(strategy.id)}
                        className={cn(
                          'flex min-h-[78px] w-full items-start justify-between gap-4 border-b border-border/40 px-5 py-3 text-left transition last:border-b-0',
                          isCurrent
                            ? 'bg-[hsl(var(--primary)/0.08)]'
                            : 'hover:bg-[hsl(var(--surface-soft)/0.3)]',
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="truncate text-sm font-semibold text-foreground">{strategy.name}</span>
                            {isCurrent ? (
                              <span className="rounded-full border border-primary/20 bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-primary">
                                Current
                              </span>
                            ) : null}
                            {isRecent ? (
                              <span className="rounded-full border border-border/70 bg-background/20 px-1.5 py-0.5 text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                                Recent
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-1 truncate text-xs text-foreground/82">{strategy.preview}</div>
                          <div className="mt-1 text-[11px] text-muted-foreground">{strategy.lines} non-empty lines</div>
                        </div>
                        <div className="flex h-5 w-5 shrink-0 items-center justify-center">
                          {isCurrent ? <Check size={15} className="text-primary" /> : null}
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  )
}
