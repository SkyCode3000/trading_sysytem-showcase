import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FolderDown,
  RefreshCw,
  Wrench,
} from 'lucide-react'
import { shallow } from 'zustand/shallow'
import {
  api,
  type StrategyCompileStatus,
  type StrategyResponse,
  type TradingViewImportedStrategy,
} from '../../lib/api'
import { toStrategyListItems, upsertCachedStrategy } from '../../lib/strategyCatalog'
import { useAppStore } from '../../store/appStore'
import Button from '../ui/Button'
import Input from '../ui/Input'
import Select from '../ui/Select'

type ImportedScriptsWorkspaceProps = {
  onOpenStudio?: () => void
  onOpenLibrary?: () => void
}

type HealthFilter = 'all' | 'needs-debug' | 'healthy' | 'pending'

const formatCount = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '0'
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}K`
  return String(Math.round(value))
}

const formatDateTime = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 'n/a'
  return new Date(value).toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const formatStageLabel = (value?: string | null) => {
  if (!value) return 'No stage'
  return value.replace(/_/g, ' ')
}

const isHealthy = (item: TradingViewImportedStrategy) =>
  item.engine_last_status === 'completed' && !item.engine_debug_required

const isPending = (item: TradingViewImportedStrategy) =>
  !item.engine_last_status || (!item.engine_debug_required && item.engine_last_status !== 'completed')

const isActiveCompileStatus = (value?: string | null) => value === 'queued' || value === 'running'

const getHealthFilterMatch = (item: TradingViewImportedStrategy, filter: HealthFilter) => {
  if (filter === 'all') return true
  if (filter === 'needs-debug') return item.engine_debug_required
  if (filter === 'healthy') return isHealthy(item)
  return isPending(item)
}

const statusBadge = (item: TradingViewImportedStrategy) => {
  if (item.engine_debug_required) {
    return {
      label: 'Incorrect',
      className:
        'border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] text-destructive',
      icon: Wrench,
    }
  }
  if (isHealthy(item)) {
    return {
      label: 'Correct',
      className:
        'border-[hsl(var(--tv-green)/0.26)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]',
      icon: CheckCircle2,
    }
  }
  return {
    label: 'Pending',
    className:
      'border-[hsl(var(--tv-amber)/0.28)] bg-[hsl(var(--tv-amber)/0.1)] text-[hsl(var(--tv-amber))]',
    icon: AlertTriangle,
  }
}

const itemSortRank = (item: TradingViewImportedStrategy) => {
  if (item.engine_debug_required) return 0
  if (isPending(item)) return 1
  return 2
}

const compareImports = (left: TradingViewImportedStrategy, right: TradingViewImportedStrategy) => {
  const rankDelta = itemSortRank(left) - itemSortRank(right)
  if (rankDelta !== 0) return rankDelta

  const leftTime =
    left.engine_last_failure_at ??
    left.metadata_updated_at ??
    left.source_updated_at ??
    left.source_created_at ??
    0
  const rightTime =
    right.engine_last_failure_at ??
    right.metadata_updated_at ??
    right.source_updated_at ??
    right.source_created_at ??
    0

  return rightTime - leftTime
}

const toSavedStrategy = (strategy: StrategyResponse) => ({
  id: strategy.id,
  name: strategy.name,
  code: strategy.code,
  createdAt: strategy.created_at,
  updatedAt: strategy.updated_at,
})

function CompactStat({
  label,
  value,
  tone = 'default',
}: {
  label: string
  value: string
  tone?: 'default' | 'success' | 'danger' | 'warning'
}) {
  const toneClassName =
    tone === 'success'
      ? 'border-[hsl(var(--tv-green)/0.24)] bg-[hsl(var(--tv-green)/0.1)] text-[hsl(var(--tv-green))]'
      : tone === 'danger'
        ? 'border-[hsl(var(--tv-red)/0.24)] bg-[hsl(var(--tv-red)/0.1)] text-destructive'
        : tone === 'warning'
          ? 'border-[hsl(var(--tv-amber)/0.24)] bg-[hsl(var(--tv-amber)/0.1)] text-[hsl(var(--tv-amber))]'
          : 'border-border/70 bg-[hsl(var(--surface-soft)/0.42)] text-foreground'

  return (
    <div className={`rounded-full border px-3 py-1.5 text-xs ${toneClassName}`}>
      <span className="font-semibold">{label}</span>
      <span className="ml-2">{value}</span>
    </div>
  )
}

export default function ImportedScriptsWorkspace({
  onOpenStudio,
  onOpenLibrary,
}: ImportedScriptsWorkspaceProps) {
  const { strategies, setStrategies, setCurrentStrategy, setCode } = useAppStore(
    (state) => ({
      strategies: state.strategies,
      setStrategies: state.setStrategies,
      setCurrentStrategy: state.setCurrentStrategy,
      setCode: state.setCode,
    }),
    shallow,
  )

  const [imports, setImports] = useState<TradingViewImportedStrategy[]>([])
  const [loading, setLoading] = useState(false)
  const [openingId, setOpeningId] = useState<string | null>(null)
  const [queueingIds, setQueueingIds] = useState<Record<string, boolean>>({})
  const [batchQueueingScope, setBatchQueueingScope] = useState<'incorrect' | 'all' | null>(null)
  const [workspaceError, setWorkspaceError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [healthFilter, setHealthFilter] = useState<HealthFilter>('all')
  const deferredQuery = useDeferredValue(query.trim().toLowerCase())

  const refreshImports = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setLoading(true)
    }
    setWorkspaceError(null)
    try {
      const response = await api.tradingviewListImports()
      setImports(response.items)
    } catch (error) {
      setWorkspaceError(
        error instanceof Error ? error.message : 'Failed to load imported scripts.',
      )
    } finally {
      if (!options?.silent) {
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    void refreshImports()
  }, [refreshImports])

  const hasActiveCompiles = useMemo(
    () => imports.some((item) => isActiveCompileStatus(item.engine_last_status)),
    [imports],
  )

  useEffect(() => {
    if (!hasActiveCompiles) return
    const timer = window.setInterval(() => {
      void refreshImports({ silent: true })
    }, 2000)
    return () => window.clearInterval(timer)
  }, [hasActiveCompiles, refreshImports])

  const sortedImports = useMemo(() => [...imports].sort(compareImports), [imports])

  const visibleImports = useMemo(() => {
    return sortedImports.filter((item) => {
      if (!getHealthFilterMatch(item, healthFilter)) return false
      if (!deferredQuery) return true
      const haystack = [
        item.remote_name,
        item.strategy_name,
        item.author_username ?? '',
        item.description ?? '',
        item.engine_last_message ?? '',
        item.engine_last_error ?? '',
        item.engine_last_stage ?? '',
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(deferredQuery)
    })
  }, [deferredQuery, healthFilter, sortedImports])

  const importsStats = useMemo(() => {
    const total = imports.length
    const incorrect = imports.filter((item) => item.engine_debug_required).length
    const correct = imports.filter((item) => isHealthy(item)).length
    const pending = imports.filter((item) => isPending(item)).length
    const progress = total > 0 ? Math.round((correct / total) * 100) : 0
    return { total, incorrect, correct, pending, progress }
  }, [imports])

  const nextIssue = useMemo(
    () => sortedImports.find((item) => item.engine_debug_required || isPending(item)) ?? null,
    [sortedImports],
  )

  const openStrategyInStudio = useCallback(
    async (strategyId: string) => {
      setOpeningId(strategyId)
      setWorkspaceError(null)
      try {
        const cached = strategies.find((strategy) => strategy.id === strategyId)
        if (cached) {
          setCurrentStrategy(cached)
          setCode(cached.code)
          onOpenStudio?.()
          return
        }

        const strategy = await api.getStrategy(strategyId)
        setStrategies(toStrategyListItems(upsertCachedStrategy(strategy)))
        setCurrentStrategy(toSavedStrategy(strategy))
        setCode(strategy.code)
        onOpenStudio?.()
      } catch (error) {
        setWorkspaceError(
          error instanceof Error ? error.message : 'Failed to open imported strategy.',
        )
      } finally {
        setOpeningId((current) => (current === strategyId ? null : current))
      }
    },
    [onOpenStudio, setCode, setCurrentStrategy, setStrategies, strategies],
  )

  const applyQueuedStatus = useCallback(
    (strategyId: string, status: StrategyCompileStatus) => {
      setImports((current) =>
        current.map((item) =>
          item.strategy_id === strategyId
            ? {
                ...item,
                engine_last_status: status.status,
                engine_last_stage: status.stage,
                engine_last_message: status.message ?? item.engine_last_message,
                engine_last_error: status.error ?? null,
                engine_debug_required: false,
              }
            : item,
        ),
      )
    },
    [],
  )

  const applyQueuedStatuses = useCallback((statuses: StrategyCompileStatus[]) => {
    if (statuses.length === 0) return
    setImports((current) => {
      const byId = new Map(statuses.map((status) => [status.strategy_id, status]))
      return current.map((item) => {
        const status = byId.get(item.strategy_id)
        if (!status) return item
        return {
          ...item,
          engine_last_status: status.status,
          engine_last_stage: status.stage,
          engine_last_message: status.message ?? item.engine_last_message,
          engine_last_error: status.error ?? null,
          engine_debug_required: false,
        }
      })
    })
  }, [])

  const handleRecheck = useCallback(
    async (strategyId: string) => {
      setQueueingIds((current) => ({ ...current, [strategyId]: true }))
      setWorkspaceError(null)
      try {
        const status = await api.queueStrategyCompile(strategyId)
        applyQueuedStatus(strategyId, status)
        void refreshImports({ silent: true })
      } catch (error) {
        setWorkspaceError(
          error instanceof Error ? error.message : 'Failed to queue strategy recheck.',
        )
      } finally {
        setQueueingIds((current) => {
          const next = { ...current }
          delete next[strategyId]
          return next
        })
      }
    },
    [applyQueuedStatus, refreshImports],
  )

  const handleBatchRecheck = useCallback(
    async (scope: 'incorrect' | 'all') => {
      setBatchQueueingScope(scope)
      setWorkspaceError(null)
      try {
        const response = await api.tradingviewRecheckImports({ scope, limit: 500 })
        applyQueuedStatuses(response.items)
        void refreshImports({ silent: true })
      } catch (error) {
        setWorkspaceError(
          error instanceof Error ? error.message : 'Failed to queue import status refresh.',
        )
      } finally {
        setBatchQueueingScope((current) => (current === scope ? null : current))
      }
    },
    [applyQueuedStatuses, refreshImports],
  )

  const openNextIssue = useCallback(() => {
    if (!nextIssue) return
    void openStrategyInStudio(nextIssue.strategy_id)
  }, [nextIssue, openStrategyInStudio])

  return (
    <main className="flex-1 overflow-hidden px-4 pb-4">
      <div className="flex h-full min-h-0 flex-col gap-4">
        <section className="shell-panel flex-shrink-0 overflow-hidden rounded-[28px]">
          <div className="flex min-w-0 flex-col gap-4 bg-[radial-gradient(circle_at_top_left,hsl(var(--primary)/0.14),transparent_42%),linear-gradient(180deg,hsl(var(--surface-soft)/0.48),transparent)] px-5 py-4">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 max-w-3xl">
                <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[hsl(var(--primary)/0.85)]">
                  Imports Debug
                </div>
                <h2 className="mt-1.5 text-xl font-semibold text-foreground">
                  Imported strategy registry
                </h2>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void refreshImports()}
                  disabled={loading}
                >
                  {loading ? <RefreshCw size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                  Reload list
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleBatchRecheck('incorrect')}
                  disabled={batchQueueingScope !== null}
                >
                  {batchQueueingScope === 'incorrect' ? (
                    <RefreshCw size={14} className="animate-spin" />
                  ) : (
                    <Wrench size={14} />
                  )}
                  Recheck incorrect
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleBatchRecheck('all')}
                  disabled={batchQueueingScope !== null}
                >
                  {batchQueueingScope === 'all' ? (
                    <RefreshCw size={14} className="animate-spin" />
                  ) : (
                    <RefreshCw size={14} />
                  )}
                  Recheck all
                </Button>
                {nextIssue ? (
                  <Button variant="secondary" size="sm" onClick={openNextIssue}>
                    <Wrench size={14} />
                    Open next issue
                  </Button>
                ) : null}
                {onOpenLibrary ? (
                  <Button variant="primary" size="sm" onClick={onOpenLibrary}>
                    <FolderDown size={14} />
                    Open TV Library
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <CompactStat label="Total" value={String(importsStats.total)} />
              <CompactStat label="Correct" value={String(importsStats.correct)} tone="success" />
              <CompactStat label="Incorrect" value={String(importsStats.incorrect)} tone="danger" />
              <CompactStat label="Pending" value={String(importsStats.pending)} tone="warning" />
              <CompactStat label="Progress" value={`${importsStats.progress}%`} />
            </div>
          </div>
        </section>

        <section className="shell-panel flex min-h-0 flex-col overflow-hidden rounded-[28px]">
          <div className="flex flex-shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.34),transparent)] px-4 py-3">
            <div className="grid flex-1 gap-3 lg:grid-cols-[minmax(240px,480px)_180px]">
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search by script, author, stage, error, engine message..."
              />
              <Select
                value={healthFilter}
                onChange={(event) => setHealthFilter(event.target.value as HealthFilter)}
              >
                <option value="all">All states</option>
                <option value="needs-debug">Incorrect only</option>
                <option value="pending">Pending only</option>
                <option value="healthy">Correct only</option>
              </Select>
            </div>

            <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.45)] px-3 py-1.5 text-xs text-muted-foreground">
              {visibleImports.length} shown
            </div>
          </div>

          {workspaceError ? (
            <div className="mx-4 mt-3 rounded-[18px] border border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] px-4 py-3 text-sm text-destructive">
              {workspaceError}
            </div>
          ) : null}

          <div className="flex-1 overflow-auto">
            {visibleImports.length === 0 ? (
              <div className="flex min-h-[260px] items-center justify-center px-6 text-center">
                <div>
                  <div className="text-lg font-semibold text-foreground">
                    No imported scripts match this view
                  </div>
                  <div className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
                    Try another search or state filter, or import more public scripts from TV Library.
                  </div>
                </div>
              </div>
            ) : (
              <div className="min-w-[1080px]">
                <div className="sticky top-0 z-10 grid grid-cols-[150px_minmax(0,1.8fr)_minmax(0,1.4fr)_180px_230px] gap-3 border-b border-border/70 bg-[hsl(var(--surface)/0.96)] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground backdrop-blur">
                  <div>Status</div>
                  <div>Script</div>
                  <div>Engine</div>
                  <div>Timeline</div>
                  <div className="text-right">Actions</div>
                </div>

                {visibleImports.map((item) => {
                  const badge = statusBadge(item)
                  const BadgeIcon = badge.icon
                  const isOpening = openingId === item.strategy_id
                  const isQueueing = Boolean(queueingIds[item.strategy_id])
                  const engineSummary =
                    (item.engine_debug_required ? item.engine_last_error : null) ||
                    item.engine_last_message ||
                    'No engine message recorded yet.'
                  const engineDetail =
                    item.engine_debug_required && item.engine_last_error && item.engine_last_message
                      ? item.engine_last_message
                      : `Stage ${formatStageLabel(item.engine_last_stage || item.engine_last_status)}`

                  return (
                    <article
                      key={item.strategy_id}
                      className={`grid grid-cols-[150px_minmax(0,1.8fr)_minmax(0,1.4fr)_180px_230px] gap-3 border-b border-border/60 px-4 py-2.5 text-sm ${
                        item.engine_debug_required
                          ? 'bg-[linear-gradient(90deg,hsl(var(--tv-red)/0.05),transparent_55%)]'
                          : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <div
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${badge.className}`}
                        >
                          <BadgeIcon size={12} />
                          {badge.label}
                        </div>
                        <div className="mt-1 text-[11px] text-muted-foreground">
                          {formatStageLabel(item.engine_last_stage || item.engine_last_status)}
                        </div>
                      </div>

                      <div className="min-w-0">
                        <div className="truncate font-medium text-foreground">{item.remote_name}</div>
                        <div className="mt-1 truncate text-xs text-muted-foreground">
                          {item.author_username || 'Unknown author'} • local v{item.strategy_version} • {item.strategy_kind}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                          <span>{formatCount(item.likes_count)} likes</span>
                          <span>{formatCount(item.comments_count)} comments</span>
                          <span>{formatCount(item.views_count)} views</span>
                          <span>{item.stored_comments_count} cached</span>
                        </div>
                      </div>

                      <div className="min-w-0">
                        <div
                          className={`truncate text-xs font-medium ${
                            item.engine_debug_required && item.engine_last_error
                              ? 'text-destructive'
                              : 'text-foreground'
                          }`}
                          title={engineSummary}
                        >
                          {engineSummary}
                        </div>
                        <div className="mt-1 truncate text-[11px] text-muted-foreground" title={engineDetail}>
                          {engineDetail}
                        </div>
                      </div>

                      <div className="text-[11px] leading-5 text-muted-foreground">
                        <div>Import: {formatDateTime(item.metadata_updated_at)}</div>
                        <div>Source: {formatDateTime(item.source_updated_at || item.source_created_at)}</div>
                        <div>Failure: {formatDateTime(item.engine_last_failure_at)}</div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => void handleRecheck(item.strategy_id)}
                          disabled={isQueueing}
                        >
                          {isQueueing ? (
                            <RefreshCw size={12} className="animate-spin" />
                          ) : (
                            <RefreshCw size={12} />
                          )}
                          Recheck
                        </Button>
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => void openStrategyInStudio(item.strategy_id)}
                          disabled={isOpening}
                        >
                          {isOpening ? <RefreshCw size={12} className="animate-spin" /> : null}
                          Open
                        </Button>
                        <a
                          href={item.detail_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-border/75 px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground transition hover:border-primary/25 hover:text-foreground"
                        >
                          Original
                          <ExternalLink size={12} />
                        </a>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  )
}
