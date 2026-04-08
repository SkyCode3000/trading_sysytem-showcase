import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  FolderDown,
  Heart,
  MessageSquare,
  RefreshCw,
  Wrench,
} from 'lucide-react'
import { shallow } from 'zustand/shallow'
import { api, type StrategyResponse, type TradingViewImportedStrategy } from '../../lib/api'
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

function TradingViewPreviewImage({ src, alt }: { src?: string | null; alt: string }) {
  const [failed, setFailed] = useState(false)
  const previewUrl = api.tradingviewPreviewUrl(src)

  useEffect(() => {
    setFailed(false)
  }, [previewUrl])

  if (!previewUrl || failed) {
    return (
      <div className="flex h-full min-h-[160px] items-center justify-center bg-[radial-gradient(circle_at_top,hsl(var(--primary)/0.14),transparent_65%)] px-4 text-center text-xs text-muted-foreground">
        Preview image unavailable
      </div>
    )
  }

  return (
    <img
      src={previewUrl}
      alt={alt}
      className="h-full w-full object-cover"
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  )
}

const formatCount = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '0'
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}K`
  return String(Math.round(value))
}

const formatDate = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 'n/a'
  return new Date(value).toLocaleDateString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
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

const getHealthFilterMatch = (item: TradingViewImportedStrategy, filter: HealthFilter) => {
  if (filter === 'all') return true
  if (filter === 'needs-debug') return item.engine_debug_required
  if (filter === 'healthy') return item.engine_last_status === 'completed' && !item.engine_debug_required
  return !item.engine_last_status || (!item.engine_debug_required && item.engine_last_status !== 'completed')
}

const statusBadge = (item: TradingViewImportedStrategy) => {
  if (item.engine_debug_required) {
    return {
      label: 'Needs Debug',
      className:
        'border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] text-destructive',
      icon: Wrench,
    }
  }
  if (item.engine_last_status === 'completed') {
    return {
      label: 'Healthy',
      className:
        'border-[hsl(var(--tv-green)/0.26)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]',
      icon: CheckCircle2,
    }
  }
  return {
    label: item.engine_last_status ? formatStageLabel(item.engine_last_status) : 'Pending',
    className:
      'border-[hsl(var(--tv-amber)/0.28)] bg-[hsl(var(--tv-amber)/0.1)] text-[hsl(var(--tv-amber))]',
    icon: AlertTriangle,
  }
}

const toSavedStrategy = (strategy: StrategyResponse) => ({
  id: strategy.id,
  name: strategy.name,
  code: strategy.code,
  createdAt: strategy.created_at,
  updatedAt: strategy.updated_at,
})

function SummaryCard({
  title,
  value,
  detail,
}: {
  title: string
  value: string
  detail: string
}) {
  return (
    <div className="rounded-[20px] border border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.54),transparent)] px-4 py-4">
      <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {title}
      </div>
      <div className="mt-3 text-2xl font-semibold text-foreground">{value}</div>
      <div className="mt-2 text-xs leading-5 text-muted-foreground">{detail}</div>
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
  const [workspaceError, setWorkspaceError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [healthFilter, setHealthFilter] = useState<HealthFilter>('all')
  const deferredQuery = useDeferredValue(query.trim().toLowerCase())

  const refreshImports = useCallback(async () => {
    setLoading(true)
    setWorkspaceError(null)
    try {
      const response = await api.tradingviewListImports()
      setImports(response.items)
    } catch (error) {
      setWorkspaceError(
        error instanceof Error ? error.message : 'Failed to load imported scripts.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refreshImports()
  }, [refreshImports])

  const visibleImports = useMemo(() => {
    return imports.filter((item) => {
      if (!getHealthFilterMatch(item, healthFilter)) return false
      if (!deferredQuery) return true
      const haystack = [
        item.remote_name,
        item.strategy_name,
        item.author_username ?? '',
        item.description ?? '',
        item.engine_last_message ?? '',
        item.engine_last_error ?? '',
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(deferredQuery)
    })
  }, [deferredQuery, healthFilter, imports])

  const importsStats = useMemo(() => {
    const total = imports.length
    const needsDebug = imports.filter((item) => item.engine_debug_required).length
    const healthy = imports.filter(
      (item) => item.engine_last_status === 'completed' && !item.engine_debug_required,
    ).length
    const comments = imports.reduce((sum, item) => sum + (item.stored_comments_count ?? 0), 0)
    return { total, needsDebug, healthy, comments }
  }, [imports])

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

  return (
    <main className="flex-1 overflow-hidden px-4 pb-4">
      <div className="flex h-full min-h-0 flex-col gap-4">
        <section className="shell-panel overflow-hidden rounded-[28px]">
          <div className="flex flex-col gap-5 bg-[radial-gradient(circle_at_top_left,hsl(var(--primary)/0.16),transparent_46%),linear-gradient(180deg,hsl(var(--surface-soft)/0.56),transparent)] px-5 py-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-3xl">
                <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[hsl(var(--primary)/0.85)]">
                  Imported Scripts
                </div>
                <h2 className="mt-2 text-2xl font-semibold text-foreground">
                  Imported strategy states
                </h2>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Review all scripts imported from TradingView, see which ones are healthy, which
                  still need engine work, and open any saved copy directly in Studio.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void refreshImports()}
                  disabled={loading}
                >
                  {loading ? <RefreshCw size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                  Refresh states
                </Button>
                {onOpenLibrary ? (
                  <Button variant="primary" size="sm" onClick={onOpenLibrary}>
                    <FolderDown size={14} />
                    Open TV Library
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <SummaryCard
                title="Imports"
                value={String(importsStats.total)}
                detail="Saved TradingView scripts available in the local database."
              />
              <SummaryCard
                title="Healthy"
                value={String(importsStats.healthy)}
                detail="Scripts whose latest engine pipeline completed without pending debug flags."
              />
              <SummaryCard
                title="Needs Debug"
                value={String(importsStats.needsDebug)}
                detail="Scripts whose latest parse/compile/native pipeline still needs engine attention."
              />
              <SummaryCard
                title="Comments"
                value={formatCount(importsStats.comments)}
                detail="Stored comment bodies already cached locally alongside imported metadata."
              />
            </div>
          </div>
        </section>

        <section className="shell-panel flex min-h-0 flex-col overflow-hidden rounded-[28px]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.36),transparent)] px-5 py-4">
            <div className="grid flex-1 gap-3 md:grid-cols-[minmax(220px,420px)_180px]">
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search imported scripts, authors, engine messages..."
              />
              <Select
                value={healthFilter}
                onChange={(event) => setHealthFilter(event.target.value as HealthFilter)}
              >
                <option value="all">All states</option>
                <option value="needs-debug">Needs debug</option>
                <option value="healthy">Healthy</option>
                <option value="pending">Pending</option>
              </Select>
            </div>

            <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.45)] px-3 py-1.5 text-xs text-muted-foreground">
              {visibleImports.length} shown
            </div>
          </div>

          {workspaceError ? (
            <div className="mx-5 mt-4 rounded-[20px] border border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] px-4 py-3 text-sm text-destructive">
              {workspaceError}
            </div>
          ) : null}

          <div className="flex-1 overflow-y-auto px-5 py-5">
            {visibleImports.length === 0 ? (
              <div className="flex min-h-[320px] items-center justify-center rounded-[24px] border border-dashed border-border/80 bg-[radial-gradient(circle_at_top,hsl(var(--primary)/0.12),transparent_60%)] px-6 text-center">
                <div>
                  <div className="text-lg font-semibold text-foreground">
                    No imported scripts match this view
                  </div>
                  <div className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
                    Try another search or state filter, or open TV Library to import more public
                    strategies.
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid gap-4">
                {visibleImports.map((item) => {
                  const badge = statusBadge(item)
                  const BadgeIcon = badge.icon
                  const isOpening = openingId === item.strategy_id
                  return (
                    <article
                      key={item.strategy_id}
                      className="overflow-hidden rounded-[24px] border border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.58),transparent)]"
                    >
                      <div className="grid gap-4 p-5 xl:grid-cols-[220px_minmax(0,1fr)]">
                        <div className="overflow-hidden rounded-[20px] border border-border/70 bg-[hsl(var(--surface-soft)/0.36)]">
                          <TradingViewPreviewImage src={item.preview_image_url} alt={item.remote_name} />
                        </div>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="truncate text-lg font-semibold text-foreground">
                                {item.remote_name}
                              </div>
                              <div className="mt-1 text-sm text-muted-foreground">
                                {item.author_username || 'Unknown author'} - local v{item.strategy_version}
                              </div>
                            </div>

                            <div className="flex flex-wrap gap-2">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-medium ${badge.className}`}
                              >
                                <BadgeIcon size={12} />
                                {badge.label}
                              </span>
                              <Button
                                variant="secondary"
                                size="xs"
                                onClick={() => void openStrategyInStudio(item.strategy_id)}
                                disabled={isOpening}
                              >
                                {isOpening ? (
                                  <RefreshCw size={12} className="animate-spin" />
                                ) : null}
                                Open in Studio
                              </Button>
                              <a
                                href={item.detail_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-border/75 px-3 py-1 text-[11px] font-medium text-muted-foreground transition hover:border-primary/25 hover:text-foreground"
                              >
                                Original
                                <ExternalLink size={12} />
                              </a>
                            </div>
                          </div>

                          <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-muted-foreground">
                            <span className="rounded-full border border-border/70 px-2 py-1">
                              <Heart size={11} className="mr-1 inline-block" />
                              {formatCount(item.likes_count)}
                            </span>
                            <span className="rounded-full border border-border/70 px-2 py-1">
                              <MessageSquare size={11} className="mr-1 inline-block" />
                              {formatCount(item.comments_count)}
                            </span>
                            <span className="rounded-full border border-border/70 px-2 py-1">
                              Cached {item.stored_comments_count}
                            </span>
                            <span className="rounded-full border border-border/70 px-2 py-1">
                              <Eye size={11} className="mr-1 inline-block" />
                              {formatCount(item.views_count)}
                            </span>
                            <span className="rounded-full border border-border/70 px-2 py-1">
                              Stage {formatStageLabel(item.engine_last_stage || item.engine_last_status)}
                            </span>
                          </div>

                          {item.description ? (
                            <p className="mt-4 line-clamp-3 text-sm leading-7 text-muted-foreground">
                              {item.description}
                            </p>
                          ) : (
                            <p className="mt-4 text-sm leading-7 text-muted-foreground">
                              No description preview was exposed for this imported publication.
                            </p>
                          )}

                          <div className="mt-4 grid gap-3 lg:grid-cols-2">
                            <div className="rounded-[18px] border border-border/70 bg-[hsl(var(--surface-soft)/0.3)] px-4 py-3">
                              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                                Engine State
                              </div>
                              <div className="mt-2 text-sm font-medium text-foreground">
                                {item.engine_last_message || 'No engine message recorded yet.'}
                              </div>
                              {item.engine_last_error ? (
                                <div className="mt-2 text-xs leading-5 text-destructive">
                                  {item.engine_last_error}
                                </div>
                              ) : null}
                            </div>

                            <div className="rounded-[18px] border border-border/70 bg-[hsl(var(--surface-soft)/0.3)] px-4 py-3 text-sm text-muted-foreground">
                              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                                Timeline
                              </div>
                              <div className="mt-2 flex flex-col gap-1 leading-6">
                                <span>Imported: {formatDateTime(item.metadata_updated_at)}</span>
                                <span>Source updated: {formatDate(item.source_updated_at || item.source_created_at)}</span>
                                <span>Last engine failure: {formatDateTime(item.engine_last_failure_at)}</span>
                              </div>
                            </div>
                          </div>
                        </div>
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
