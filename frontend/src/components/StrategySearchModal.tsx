import { Check, Clock3, Layers3, Search, SlidersHorizontal, X, Zap } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { api, type StrategyCompileStatus } from '../lib/api'
import { cn } from '../lib/cn'
import { useAppEventsStore } from '../store/appEventsStore'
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

type ChipTone = 'muted' | 'ok' | 'running' | 'warn' | 'error'
type StrategySelectorViewMode = 'compact' | 'diagnostics'

type StrategyCompileSnapshot = {
  status: StrategyCompileStatus | null
  compactChips: Array<{ label: string; tone: ChipTone }>
  diagnosticChips: Array<{ label: string; tone: ChipTone }>
  exactDetails: Array<{ label: string; value: string }>
  fastDetails: Array<{ label: string; value: string }>
  summary: string
}

const RECENT_STRATEGIES_STORAGE_KEY = 'pine_terminal_recent_strategy_selector_v1'
const SELECTOR_VIEW_MODE_STORAGE_KEY = 'pine_terminal_strategy_selector_view_v1'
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

const readSelectorViewMode = (): StrategySelectorViewMode => {
  if (typeof window === 'undefined') return 'compact'
  try {
    const raw = window.localStorage.getItem(SELECTOR_VIEW_MODE_STORAGE_KEY)
    return raw === 'diagnostics' ? 'diagnostics' : 'compact'
  } catch {
    return 'compact'
  }
}

const writeSelectorViewMode = (mode: StrategySelectorViewMode) => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(SELECTOR_VIEW_MODE_STORAGE_KEY, mode)
  } catch {
    // Ignore localStorage failures.
  }
}

const formatBytes = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null
  if (value < 1024) return `${value} B`
  const kb = value / 1024
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`
  const mb = kb / 1024
  return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`
}

const formatPercent = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`
}

const shortHash = (value?: string | null) => {
  if (!value) return null
  return value.length <= 10 ? value : value.slice(0, 8)
}

const stageLabel = (value?: string | null) => {
  if (!value) return 'Idle'
  return value
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

const formatUpdatedAt = (timestamp?: number | null) => {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) return null
  const diffMs = Date.now() - timestamp
  const minutes = Math.max(0, Math.floor(diffMs / 60000))
  if (minutes < 1) return 'updated just now'
  if (minutes < 60) return `updated ${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `updated ${hours}h ago`
  const days = Math.floor(hours / 24)
  return `updated ${days}d ago`
}

const findArtifact = (
  status: StrategyCompileStatus | null,
  kernelFlavor: 'exact' | 'fast',
  kind: 'cu' | 'ptx',
) =>
  status?.artifacts.find(
    (artifact) => artifact.kind === kind && (artifact.kernel_flavor ?? 'exact') === kernelFlavor,
  ) ?? null

const toneChipClassName = (tone: ChipTone) => {
  switch (tone) {
    case 'ok':
      return 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.88)] text-[hsl(var(--primary)/0.92)]'
    case 'running':
      return 'border-[hsl(var(--tv-amber)/0.28)] bg-[hsl(var(--tv-amber)/0.12)] text-[hsl(var(--tv-amber))]'
    case 'warn':
      return 'border-[hsl(var(--tv-amber)/0.24)] bg-[hsl(var(--surface-soft)/0.46)] text-foreground/86'
    case 'error':
      return 'border-[hsl(var(--tv-red)/0.26)] bg-[hsl(var(--tv-red)/0.1)] text-[hsl(var(--tv-red))]'
    default:
      return 'border-border/70 bg-[hsl(var(--surface-soft)/0.32)] text-muted-foreground'
  }
}

const buildKernelDetails = (
  status: StrategyCompileStatus | null,
  kernelFlavor: 'exact' | 'fast',
): Array<{ label: string; value: string }> => {
  const kernel = findArtifact(status, kernelFlavor, 'cu')
  if (!kernel) return []

  const rows: Array<{ label: string; value: string | null }> = [
    { label: 'CU', value: formatBytes(kernel.size_bytes) },
    { label: 'Entry', value: kernel.entry_point ?? null },
    {
      label: 'Regs',
      value:
        typeof kernel.register_count === 'number' && Number.isFinite(kernel.register_count)
          ? String(kernel.register_count)
          : null,
    },
    {
      label: 'Threads',
      value:
        typeof kernel.max_threads_per_block === 'number' &&
        Number.isFinite(kernel.max_threads_per_block)
          ? String(kernel.max_threads_per_block)
          : null,
    },
    {
      label: 'Vars',
      value:
        typeof kernel.variable_count === 'number' && Number.isFinite(kernel.variable_count)
          ? String(kernel.variable_count)
          : null,
    },
    {
      label: 'Hist',
      value:
        typeof kernel.hist_depth === 'number' && Number.isFinite(kernel.hist_depth)
          ? String(kernel.hist_depth)
          : null,
    },
    {
      label: 'Slots',
      value:
        typeof kernel.hist_slot_count === 'number' && Number.isFinite(kernel.hist_slot_count)
          ? String(kernel.hist_slot_count)
          : null,
    },
    {
      label: 'TA state',
      value:
        typeof kernel.ta_state_doubles === 'number' && Number.isFinite(kernel.ta_state_doubles)
          ? String(kernel.ta_state_doubles)
          : null,
    },
    {
      label: 'Metrics',
      value:
        typeof kernel.metric_count === 'number' && Number.isFinite(kernel.metric_count)
          ? String(kernel.metric_count)
          : null,
    },
  ]

  return rows.filter((row): row is { label: string; value: string } => Boolean(row.value))
}

const buildCompileSnapshot = (
  status: StrategyCompileStatus | null,
  isLoading: boolean,
  loadError: string | null,
): StrategyCompileSnapshot => {
  if (!status) {
    if (isLoading) {
      return {
        status: null,
        compactChips: [{ label: 'Loading compile diagnostics', tone: 'running' }],
        diagnosticChips: [{ label: 'Loading compile diagnostics', tone: 'running' }],
        exactDetails: [],
        fastDetails: [],
        summary: 'Fetching IR and GPU readiness metadata for saved strategies.',
      }
    }
    if (loadError) {
      return {
        status: null,
        compactChips: [{ label: 'Compile diagnostics unavailable', tone: 'error' }],
        diagnosticChips: [{ label: 'Compile diagnostics unavailable', tone: 'error' }],
        exactDetails: [],
        fastDetails: [],
        summary: loadError,
      }
    }
    return {
      status: null,
      compactChips: [{ label: 'Compile pipeline idle', tone: 'muted' }],
      diagnosticChips: [{ label: 'Compile pipeline idle', tone: 'muted' }],
      exactDetails: [],
      fastDetails: [],
      summary: 'No saved compile diagnostics are available for this strategy yet.',
    }
  }

  const exactCu = findArtifact(status, 'exact', 'cu')
  const fastCu = findArtifact(status, 'fast', 'cu')
  const preferredKernel = exactCu ?? fastCu
  const chips: Array<{ label: string; tone: ChipTone }> = []

  chips.push({ label: `v${status.version}`, tone: 'muted' })

  const irToken = shortHash(status.ir_hash ?? status.ir_id)
  if (irToken) {
    chips.push({ label: `IR ${irToken}`, tone: 'muted' })
  }

  const isRunning = status.status === 'queued' || status.status === 'running'
  chips.push({
    label: isRunning
      ? 'GPU exact building'
      : status.cuda_ready
        ? 'GPU exact ready'
        : status.cuda_reason
          ? 'GPU exact blocked'
          : 'GPU exact pending',
    tone: isRunning ? 'running' : status.cuda_ready ? 'ok' : status.cuda_reason ? 'error' : 'warn',
  })
  chips.push({
    label: isRunning
      ? 'GPU fast building'
      : status.cuda_fast_ready
        ? 'GPU fast ready'
        : status.cuda_fast_reason
          ? 'GPU fast blocked'
          : 'GPU fast pending',
    tone: isRunning
      ? 'running'
      : status.cuda_fast_ready
        ? 'ok'
        : status.cuda_fast_reason
          ? 'error'
          : 'warn',
  })

  const exactSize = formatBytes(exactCu?.size_bytes)
  if (exactSize) {
    chips.push({ label: `Exact ${exactSize}`, tone: 'muted' })
  }
  const fastSize = formatBytes(fastCu?.size_bytes)
  if (fastSize) {
    chips.push({ label: `Fast ${fastSize}`, tone: 'muted' })
  }

  if (preferredKernel?.register_count) {
    chips.push({ label: `${preferredKernel.register_count} regs`, tone: 'muted' })
  }
  if (preferredKernel?.max_threads_per_block) {
    chips.push({ label: `${preferredKernel.max_threads_per_block} thr`, tone: 'muted' })
  }
  if (preferredKernel?.hist_depth) {
    chips.push({ label: `${preferredKernel.hist_depth} hist`, tone: 'muted' })
  }
  if (preferredKernel?.hist_slot_count) {
    chips.push({ label: `${preferredKernel.hist_slot_count} slots`, tone: 'muted' })
  }
  if (preferredKernel?.variable_count) {
    chips.push({ label: `${preferredKernel.variable_count} vars`, tone: 'muted' })
  }
  if (preferredKernel?.metric_count) {
    chips.push({ label: `${preferredKernel.metric_count} metrics`, tone: 'muted' })
  }

  const progressLabel = formatPercent(status.progress)
  const updatedLabel = formatUpdatedAt(status.updated_at)
  const summary = isRunning
    ? [stageLabel(status.stage), progressLabel, status.message]
        .filter((item): item is string => Boolean(item))
        .join(' · ')
    : status.error ??
      status.cuda_reason ??
      status.cuda_fast_reason ??
      status.message ??
      updatedLabel ??
      'Saved compile diagnostics are ready.'

  return {
    status,
    compactChips: chips.filter((_, index) => index < 4),
    diagnosticChips: chips,
    exactDetails: buildKernelDetails(status, 'exact'),
    fastDetails: buildKernelDetails(status, 'fast'),
    summary,
  }
}

export default function StrategySearchModal({
  open,
  strategies,
  activeStrategyId,
  onSelect,
  onClose,
  title = 'Strategy source',
}: StrategySearchModalProps) {
  const liveStrategyCompiles = useAppEventsStore((state) => state.strategyCompiles)
  const [query, setQuery] = useState('')
  const [recentStrategyIds, setRecentStrategyIds] = useState<string[]>([])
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
    setRecentStrategyIds(readRecentStrategyIds())
    setViewMode(readSelectorViewMode())
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [open])

  useEffect(() => {
    if (!open || strategies.length === 0) return
    let cancelled = false
    setCompileStatusLoading(true)
    setCompileStatusError(null)

    void Promise.allSettled(
      strategies.map(async (strategy) => ({
        strategyId: strategy.id,
        status: await api.getStrategyCompileStatus(strategy.id),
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
        if (successCount === 0 && strategies.length > 0) {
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
  }, [open, strategies])

  useEffect(() => {
    if (!open) return
    setCompileStatusById((prev) => {
      const next = { ...prev }
      let changed = false
      for (const strategy of strategies) {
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
  }, [liveStrategyCompiles, open, strategies])

  const recentRank = useMemo(
    () => new Map(recentStrategyIds.map((strategyId, index) => [strategyId, index])),
    [recentStrategyIds],
  )

  const visibleStrategies = useMemo(() => {
    const filtered = strategies.filter((strategy) => {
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
  }, [activeStrategyId, normalizedQuery, recentRank, strategies])

  const recentStrategies = useMemo(
    () =>
      recentStrategyIds
        .map((strategyId) => strategies.find((strategy) => strategy.id === strategyId))
        .filter((item): item is StrategyOption => Boolean(item)),
    [recentStrategyIds, strategies],
  )

  const handleSelect = (strategyId: string) => {
    rememberRecentStrategy(strategyId)
    setRecentStrategyIds(readRecentStrategyIds())
    onSelect(strategyId)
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
              placeholder="Search strategy"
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
            <span>{visibleStrategies.length} strategies</span>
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
                        onClick={() => handleSelect(strategy.id)}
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
