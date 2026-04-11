import { Check, Clock3, Layers3, Search, SlidersHorizontal, X, Zap } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { api, type StrategyCompileStatus } from '../lib/api'
import { cn } from '../lib/cn'
import { loadScriptsByIds, searchScripts } from '../lib/strategyCatalog'
import { useAppEventsStore } from '../store/appEventsStore'
import { buildCompileSnapshot, toneChipClassName } from './strategySearch/strategyCompileSnapshot'
import {
  readRecentStrategyIds,
  readSelectorViewMode,
  rememberRecentStrategy,
  writeSelectorViewMode,
} from './strategySearch/strategySearchStorage'
import type { StrategySelectorViewMode } from './strategySearch/strategySearchTypes'
import IconButton from './ui/IconButton'
import Input from './ui/Input'
import Modal from './ui/Modal'

type StrategyOption = {
  id: string
  name: string
}

type ScriptSearchModalProps = {
  open: boolean
  strategies: StrategyOption[]
  activeStrategyId: string | null
  onSelect: (strategyId: string, strategy?: StrategyOption) => void
  onClose: () => void
  title?: string
}

const STRATEGY_SEARCH_LIMIT = 80
const COMPILE_DIAGNOSTICS_LIMIT = 30

export default function ScriptSearchModal({
  open,
  strategies,
  activeStrategyId,
  onSelect,
  onClose,
  title = 'Script source',
}: ScriptSearchModalProps) {
  const liveStrategyCompiles = useAppEventsStore((state) => state.strategyCompiles)
  const [query, setQuery] = useState('')
  const [recentStrategyIds, setRecentStrategyIds] = useState<string[]>([])
  const [recentStrategies, setRecentStrategies] = useState<StrategyOption[]>([])
  const [remoteStrategies, setRemoteStrategies] = useState<StrategyOption[]>([])
  const [isLoadingStrategies, setIsLoadingStrategies] = useState(false)
  const [strategyLoadError, setStrategyLoadError] = useState<string | null>(null)
  const [compileStatusById, setCompileStatusById] = useState<Record<string, StrategyCompileStatus | null>>({})
  const [compileStatusLoading, setCompileStatusLoading] = useState(false)
  const [compileStatusError, setCompileStatusError] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<StrategySelectorViewMode>('compact')
  const inputRef = useRef<HTMLInputElement | null>(null)
  const deferredQuery = useDeferredValue(query)
  const normalizedQuery = deferredQuery.trim().toLowerCase()

  useEffect(() => {
    if (!open) return
    setQuery('')
    const recentIds = readRecentStrategyIds()
    setRecentStrategyIds(recentIds)
    setViewMode(readSelectorViewMode())
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [open])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      setIsLoadingStrategies(true)
      setStrategyLoadError(null)
      void searchScripts({
        query: normalizedQuery || undefined,
        limit: STRATEGY_SEARCH_LIMIT,
      })
        .then((items) => {
          if (!cancelled) {
            setRemoteStrategies(items)
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setStrategyLoadError(err instanceof Error ? err.message : 'Failed to load strategies')
            setRemoteStrategies([])
          }
        })
        .finally(() => {
          if (!cancelled) {
            setIsLoadingStrategies(false)
          }
        })
    }, normalizedQuery ? 140 : 0)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [normalizedQuery, open])

  useEffect(() => {
    if (!open || recentStrategyIds.length === 0) {
      setRecentStrategies([])
      return
    }
    let cancelled = false
    void loadScriptsByIds(recentStrategyIds)
      .then((items) => {
        if (!cancelled) {
          setRecentStrategies(items)
        }
      })
      .catch(() => {
        if (!cancelled) setRecentStrategies([])
      })

    return () => {
      cancelled = true
    }
  }, [open, recentStrategyIds])

  const recentRank = useMemo(
    () => new Map(recentStrategyIds.map((strategyId, index) => [strategyId, index])),
    [recentStrategyIds],
  )

  const strategyOptions = useMemo(() => {
    const source =
      remoteStrategies.length > 0 || normalizedQuery || isLoadingStrategies
        ? remoteStrategies
        : strategies.slice(0, STRATEGY_SEARCH_LIMIT)
    const byId = new Map<string, StrategyOption>()
    for (const strategy of source) {
      byId.set(strategy.id, strategy)
    }
    for (const strategy of recentStrategies) {
      byId.set(strategy.id, strategy)
    }
    return Array.from(byId.values())
  }, [isLoadingStrategies, normalizedQuery, recentStrategies, remoteStrategies, strategies])

  const visibleStrategies = useMemo(() => {
    const filtered = strategyOptions.filter((strategy) => {
      if (!normalizedQuery) return true
      return strategy.name.toLowerCase().includes(normalizedQuery)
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
  }, [activeStrategyId, normalizedQuery, recentRank, strategyOptions])

  const diagnosticStrategies = useMemo(
    () => (viewMode === 'diagnostics' ? visibleStrategies.slice(0, COMPILE_DIAGNOSTICS_LIMIT) : []),
    [viewMode, visibleStrategies],
  )

  useEffect(() => {
    if (!open || diagnosticStrategies.length === 0) {
      setCompileStatusLoading(false)
      return
    }
    const missingStrategies = diagnosticStrategies.filter(
      (strategy) => compileStatusById[strategy.id] === undefined,
    )
    if (missingStrategies.length === 0) return
    let cancelled = false
    setCompileStatusLoading(true)
    setCompileStatusError(null)

    void Promise.allSettled(
      missingStrategies.map(async (strategy) => ({
        strategyId: strategy.id,
        status: await api.getScriptCompileStatus(strategy.id),
      })),
    )
      .then((results) => {
        if (cancelled) return
        const nextStatuses: Record<string, StrategyCompileStatus | null> = {}
        let successCount = 0
        for (const result of results) {
          if (result.status !== 'fulfilled') continue
          nextStatuses[result.value.strategyId] = result.value.status
          successCount += 1
        }
        if (successCount === 0 && missingStrategies.length > 0) {
          setCompileStatusError('Failed to load saved compile diagnostics.')
        }
        setCompileStatusById((prev) => ({ ...prev, ...nextStatuses }))
      })
      .finally(() => {
        if (!cancelled) {
          setCompileStatusLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [compileStatusById, diagnosticStrategies, open])

  useEffect(() => {
    if (!open) return
    setCompileStatusById((prev) => {
      const next = { ...prev }
      let changed = false
      for (const strategy of visibleStrategies) {
        const liveStatus = liveStrategyCompiles[strategy.id]
        if (!liveStatus) continue
        next[strategy.id] = {
          ...(next[strategy.id] ?? {
            job_id: liveStatus.job_id,
            strategy_id: liveStatus.strategy_id,
            strategy_name: liveStatus.strategy_name,
            version: liveStatus.version,
            status: liveStatus.status,
            stage: liveStatus.stage,
            progress: liveStatus.progress,
            cuda_ready: liveStatus.cuda_ready,
            cuda_fast_ready: liveStatus.cuda_fast_ready,
            artifacts: [],
            created_at: liveStatus.created_at,
            updated_at: liveStatus.updated_at,
          }),
          ...liveStatus,
          artifacts: liveStatus.artifacts ?? next[strategy.id]?.artifacts ?? [],
        }
        changed = true
      }
      return changed ? next : prev
    })
  }, [liveStrategyCompiles, open, visibleStrategies])

  const handleSelect = (strategy: StrategyOption) => {
    const strategyId = strategy.id
    rememberRecentStrategy(strategyId)
    setRecentStrategyIds(readRecentStrategyIds())
    onSelect(strategyId, strategy)
    onClose()
  }

  const updateViewMode = (nextMode: StrategySelectorViewMode) => {
    setViewMode(nextMode)
    writeSelectorViewMode(nextMode)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabel={title}
      overlayClassName="items-start overflow-y-auto px-3 py-5 md:px-5 md:py-7"
      panelClassName="my-auto h-[min(720px,86vh)] w-[min(980px,94vw)] overflow-hidden p-0"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-border/60 px-5 py-4">
          <div className="min-w-0">
            <div className="truncate text-[18px] font-semibold text-foreground">{title}</div>
          </div>
          <div className="flex items-center gap-2">
            <div className="hidden items-center rounded-[12px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] p-1 sm:flex">
              {(['compact', 'diagnostics'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updateViewMode(mode)}
                  className={cn(
                    'rounded-[9px] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] transition',
                    viewMode === mode
                      ? 'bg-[hsl(var(--surface-soft)/0.92)] text-[hsl(var(--primary)/0.92)]'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {mode}
                </button>
              ))}
            </div>
            <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-2.5 py-1 text-[11px] text-muted-foreground">
              {strategies.length} saved scripts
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
              placeholder="Search script"
              className="pl-9 pr-9"
              aria-label="Search script"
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
                  onClick={() => handleSelect(strategy)}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-[11px] border px-2.5 py-1.5 text-xs transition',
                    strategy.id === activeStrategyId
                      ? 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]'
                      : 'border-border/75 bg-[hsl(var(--surface-soft)/0.38)] text-foreground/88 hover:border-primary/18 hover:bg-[hsl(var(--surface-soft)/0.56)] hover:text-foreground',
                  )}
                >
                  <span className="truncate">{strategy.name}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex min-h-0 flex-1 flex-col px-5 py-4">
          <div className="mb-2 flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span>
              {isLoadingStrategies
                ? 'Loading strategies...'
                : `${visibleStrategies.length} strategies${strategyLoadError ? ' (cached)' : ''}`}
            </span>
            {compileStatusLoading ? <span>Syncing compile diagnostics...</span> : null}
          </div>

          <div className="min-h-0 overflow-hidden rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.12)]">
            <div className="h-full overflow-y-auto">
              {visibleStrategies.length === 0 ? (
                <div className="flex h-full min-h-[240px] items-center justify-center px-6 text-center">
                  <div>
                    <div className="text-sm font-medium text-foreground">No matching strategies</div>
                    <div className="mt-1 text-xs text-muted-foreground">Try another strategy name.</div>
                  </div>
                </div>
              ) : (
                <div>
                  {visibleStrategies.map((strategy) => {
                    const isCurrent = strategy.id === activeStrategyId
                    const isRecent = !isCurrent && recentRank.has(strategy.id)
                    const compileSnapshot = buildCompileSnapshot(
                      compileStatusById[strategy.id] ?? null,
                      compileStatusLoading,
                      compileStatusError,
                    )

                    return (
                      <button
                        key={strategy.id}
                        type="button"
                        onClick={() => handleSelect(strategy)}
                        className={cn(
                          'flex w-full items-start justify-between gap-4 border-b border-border/40 px-5 text-left transition last:border-b-0',
                          viewMode === 'diagnostics' ? 'min-h-[118px] py-4' : 'min-h-[82px] py-3',
                          isCurrent
                            ? 'bg-[hsl(var(--surface-soft)/0.36)]'
                            : 'hover:bg-[hsl(var(--surface-soft)/0.26)]',
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="truncate text-sm font-semibold text-foreground">{strategy.name}</span>
                            {isCurrent ? (
                              <span className="rounded-full border border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[hsl(var(--primary)/0.92)]">
                                Current
                              </span>
                            ) : null}
                            {isRecent ? (
                              <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.34)] px-1.5 py-0.5 text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                                Recent
                              </span>
                            ) : null}
                          </div>

                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {(viewMode === 'diagnostics'
                              ? compileSnapshot.diagnosticChips
                              : compileSnapshot.compactChips
                            ).map((chip) => (
                              <span
                                key={`${strategy.id}-${chip.label}`}
                                className={cn(
                                  'inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-medium uppercase tracking-[0.12em]',
                                  toneChipClassName(chip.tone),
                                )}
                              >
                                {chip.tone === 'ok' ? <Check size={11} /> : null}
                                {chip.tone === 'running' ? <Zap size={11} /> : null}
                                {chip.label.includes('regs') ? <Layers3 size={11} /> : null}
                                {chip.label.includes('metrics') ? <SlidersHorizontal size={11} /> : null}
                                <span>{chip.label}</span>
                              </span>
                            ))}
                          </div>

                          <div className="mt-2 truncate text-xs text-muted-foreground">
                            {compileSnapshot.summary}
                          </div>

                          {viewMode === 'diagnostics' ? (
                            <div className="mt-3 grid gap-2 lg:grid-cols-2">
                              <div className="rounded-[12px] border border-border/65 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-2.5">
                                <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                                  GPU exact
                                </div>
                                {compileSnapshot.exactDetails.length > 0 ? (
                                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                                    {compileSnapshot.exactDetails.map((detail) => (
                                      <div key={`${strategy.id}-exact-${detail.label}`} className="contents">
                                        <span className="text-muted-foreground">{detail.label}</span>
                                        <span className="truncate text-right text-foreground/92">{detail.value}</span>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="text-xs text-muted-foreground">
                                    {compileSnapshot.status?.cuda_reason ?? 'Exact kernel has not been exported yet.'}
                                  </div>
                                )}
                              </div>

                              <div className="rounded-[12px] border border-border/65 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-2.5">
                                <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                                  GPU fast
                                </div>
                                {compileSnapshot.fastDetails.length > 0 ? (
                                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                                    {compileSnapshot.fastDetails.map((detail) => (
                                      <div key={`${strategy.id}-fast-${detail.label}`} className="contents">
                                        <span className="text-muted-foreground">{detail.label}</span>
                                        <span className="truncate text-right text-foreground/92">{detail.value}</span>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="text-xs text-muted-foreground">
                                    {compileSnapshot.status?.cuda_fast_reason ?? 'Fast kernel has not been exported yet.'}
                                  </div>
                                )}
                              </div>
                            </div>
                          ) : null}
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
