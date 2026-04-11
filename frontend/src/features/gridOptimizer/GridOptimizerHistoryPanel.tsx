import { createPortal } from 'react-dom'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { History, Loader2, MoreHorizontal, RotateCcw, Trash2 } from 'lucide-react'
import type { OptimizerRunSummary } from '../../lib/api'
import { cn } from '../../lib/cn'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../../components/ui/Panel'
import Button from '../../components/ui/Button'

type QueueTiming = {
  position: number
  etaMs: number | null
}

interface GridOptimizerHistoryPanelProps {
  historyPortal?: HTMLElement | null
  headerAction?: ReactNode
  runHistory: OptimizerRunSummary[]
  isLoadingRuns: boolean
  activeRunId: string | null
  statusClock: number
  queueTimingByRunId: Map<string, QueueTiming>
  onSelectRun: (runId: string) => void
  onCancelRun: (runId: string) => void
  onDeleteRun: (run: OptimizerRunSummary) => void
  onRepeatRun: (run: OptimizerRunSummary) => void
  repeatingRunId: string | null
  computeRunProgressValue: (run: Pick<OptimizerRunSummary, 'progress' | 'processed_configs' | 'total_configs'>) => number | null
  estimateRunSpeed: (
    run: Pick<OptimizerRunSummary, 'started_at' | 'processed_configs' | 'total_configs' | 'eta_ms'>,
    now: number
  ) => number | null
  estimateRunningEtaMs: (run: OptimizerRunSummary, now: number) => number | null
  formatListLabel: (items: string[] | undefined, emptyLabel: string) => string
  formatDateRangeLabel: (range?: { from: number; to: number } | null) => string
  formatPresetCount: (value: number | bigint) => string
  formatDurationMs: (value: number | null | undefined) => string
  formatSignedMetric: (value: number | null | undefined, digits?: number, suffix?: string) => string
  error: string | null
  runError: string | null
}

type StatusTone = {
  badge: string
  accent: string
}

const STATUS_TONES: Record<string, StatusTone> = {
  queued: {
    badge: 'border-[hsl(var(--tv-amber)/0.36)] bg-[hsl(var(--tv-amber)/0.12)] text-[hsl(var(--tv-amber))]',
    accent: 'from-[hsl(var(--tv-amber))] to-transparent',
  },
  running: {
    badge: 'border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]',
    accent: 'from-primary to-transparent',
  },
  canceling: {
    badge: 'border-[hsl(var(--tv-amber)/0.28)] bg-[hsl(var(--tv-amber)/0.08)] text-[hsl(var(--tv-amber))]',
    accent: 'from-[hsl(var(--tv-amber)/0.9)] to-transparent',
  },
  completed: {
    badge: 'border-[hsl(var(--tv-green)/0.34)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]',
    accent: 'from-[hsl(var(--tv-green))] to-transparent',
  },
  failed: {
    badge: 'border-[hsl(var(--tv-red)/0.36)] bg-[hsl(var(--tv-red)/0.12)] text-[hsl(var(--tv-red))]',
    accent: 'from-[hsl(var(--tv-red))] to-transparent',
  },
  canceled: {
    badge: 'border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.08)] text-[hsl(var(--tv-red))]',
    accent: 'from-[hsl(var(--tv-red)/0.82)] to-transparent',
  },
}

const formatStatusLabel = (status: string) => {
  switch (status) {
    case 'queued':
      return 'Queued'
    case 'running':
      return 'Running'
    case 'canceling':
      return 'Canceling'
    case 'completed':
      return 'Completed'
    case 'failed':
      return 'Failed'
    case 'canceled':
      return 'Canceled'
    default:
      return status
  }
}

const formatStageLabel = (stage?: string | null) => {
  switch (stage) {
    case 'resuming':
      return 'Restoring checkpoint'
    case 'compiling_strategy':
      return 'Preparing strategy'
    case 'building_parameter_grid':
      return 'Building parameter grid'
    case 'loading_market_data':
      return 'Loading market data'
    case 'warming_up_gpu':
      return 'Warming up GPU'
    case 'gpu_scanning':
      return 'Scanning on GPU'
    case 'cpu_scanning':
      return 'Scanning on CPU'
    case 'reranking_shortlist':
      return 'Re-ranking shortlist'
    case 'finalizing_results':
      return 'Finalizing results'
    default:
      return 'Working'
  }
}

const formatTriggerSource = (triggerSource?: string | null) =>
  triggerSource === 'scheduled' ? 'Scheduled' : 'Manual'

const formatTimestamp = (value: number | null | undefined) => {
  if (!value) return '--'
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function MetaRow({
  label,
  value,
  valueClassName,
  className,
}: {
  label: string
  value: string
  valueClassName?: string
  className?: string
}) {
  return (
    <div className={cn('grid grid-cols-[72px_minmax(0,1fr)] items-start gap-2.5 text-[12px]', className)}>
      <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </span>
      <span className={cn('min-w-0 text-right font-medium text-foreground', valueClassName)}>{value}</span>
    </div>
  )
}

export default function GridOptimizerHistoryPanel({
  historyPortal,
  headerAction,
  runHistory,
  isLoadingRuns,
  activeRunId,
  statusClock,
  queueTimingByRunId,
  onSelectRun,
  onCancelRun,
  onDeleteRun,
  onRepeatRun,
  repeatingRunId,
  computeRunProgressValue,
  estimateRunSpeed,
  estimateRunningEtaMs,
  formatListLabel,
  formatDateRangeLabel,
  formatPresetCount,
  formatDurationMs,
  formatSignedMetric,
  error,
  runError,
}: GridOptimizerHistoryPanelProps) {
  const [menuRunId, setMenuRunId] = useState<string | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!menuRunId) return undefined

    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return
      setMenuRunId(null)
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuRunId(null)
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [menuRunId])

  const formatProgressPercent = (value: number | null) => {
    if (value == null || !Number.isFinite(value)) return '--'
    const percent = value * 100
    if (percent >= 10) return `${percent.toFixed(1)}%`
    if (percent >= 1) return `${percent.toFixed(2)}%`
    if (percent > 0) return `${percent.toFixed(3)}%`
    return '0.0%'
  }

  const panel = (
    <Panel
      className={cn(
        'flex flex-col border-border/70 bg-[hsl(var(--surface-soft)/0.08)] shadow-none',
        historyPortal ? 'h-full min-h-0 rounded-none border-0 bg-transparent shadow-none' : '',
      )}
    >
      <PanelHeader className={cn('px-4 py-3', historyPortal ? 'border-b border-border/55 bg-transparent px-0 pb-3 pt-0' : '')}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History size={16} className="text-muted-foreground" />
            <PanelTitle>Run History</PanelTitle>
          </div>
          <div className="flex items-center gap-3">
            {isLoadingRuns && <span className="text-xs text-muted-foreground">Loading...</span>}
            {headerAction}
          </div>
        </div>
      </PanelHeader>

      {(error || runError) && (
        <div className="border-b border-[hsl(var(--tv-red)/0.25)] bg-[hsl(var(--tv-red)/0.1)] px-4 py-3 text-sm text-[hsl(var(--tv-red))]">
          {error ?? runError}
        </div>
      )}

      {runHistory.length === 0 ? (
        <PanelContent className="text-sm text-muted-foreground">No runs yet.</PanelContent>
      ) : (
        <div className="flex-1 min-h-0 space-y-2 overflow-auto px-4 pb-4">
          {runHistory.map((run) => {
            const progressValue = computeRunProgressValue(run)
            const queueTiming = queueTimingByRunId.get(run.id)
            const isRunning = run.status === 'running'
            const isCanceling = run.status === 'canceling'
            const stageLabel = formatStageLabel(run.stage)
            const isScanStage =
              run.stage === 'gpu_scanning' ||
              run.stage === 'cpu_scanning' ||
              (isRunning && !run.stage)
            const isCalibrating = isRunning && isScanStage && (run.processed_configs ?? 0) < 64
            const runtimeMs =
              run.execution_time_ms ??
              (isRunning && run.started_at ? Math.max(0, statusClock - run.started_at) : null)
            const runSpeed =
              isRunning && isScanStage && !isCalibrating ? estimateRunSpeed(run, statusClock) : null
            const runEtaMs =
              run.status === 'queued'
                ? run.eta_ms ?? queueTiming?.etaMs ?? null
                : isRunning && isScanStage && !isCalibrating
                  ? run.eta_ms ?? estimateRunningEtaMs(run, statusClock)
                  : null
            const canCancel = run.status === 'queued' || run.status === 'running'
            const canDelete =
              run.status !== 'queued' &&
              run.status !== 'running' &&
              run.status !== 'canceling'
            const tone = STATUS_TONES[run.status] ?? STATUS_TONES.completed
            const returnValue =
              run.result_summary?.total_return_pct != null
                ? formatSignedMetric(run.result_summary.total_return_pct, 2, '%')
                : '--'
            const bestResultLabel =
              run.result_summary?.symbol && run.result_summary?.timeframe
                ? `${run.result_summary.symbol} · ${run.result_summary.timeframe}`
                : run.result_summary?.symbol ?? run.result_summary?.timeframe ?? '--'

            return (
              <div
                key={run.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectRun(run.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onSelectRun(run.id)
                  }
                }}
                className={cn(
                  'relative w-full rounded-[20px] border px-3.5 py-3 text-left transition',
                  run.id === activeRunId
                    ? 'border-[hsl(var(--primary)/0.18)] bg-[hsl(var(--surface-soft)/0.2)] shadow-[0_10px_20px_hsl(var(--shadow)/0.08)]'
                    : 'border-border/65 bg-[hsl(var(--surface-soft)/0.12)] hover:border-[hsl(var(--primary)/0.14)] hover:bg-[hsl(var(--surface-soft)/0.16)]'
                )}
              >
                <div
                  className={cn(
                    'pointer-events-none absolute left-4 right-4 top-0 h-px bg-gradient-to-r opacity-90',
                    tone.accent
                  )}
                />

                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.16em]',
                          tone.badge
                        )}
                      >
                        {formatStatusLabel(run.status)}
                      </span>
                      <span className="inline-flex items-center rounded-full border border-border/80 bg-[hsl(var(--surface-soft)/0.28)] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                        {formatTriggerSource(run.trigger_source)}
                      </span>
                      {run.id === activeRunId && (
                        <span className="inline-flex items-center rounded-full border border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-[hsl(var(--primary)/0.92)]">
                          Selected
                        </span>
                      )}
                    </div>

                    <div className="mt-1.5 truncate text-[15px] font-semibold text-foreground">
                      {run.name ?? `Run ${run.id.slice(0, 8)}`}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      Queued {formatTimestamp(run.queued_at || run.created_at)}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {canCancel && (
                      <Button
                        variant="outline"
                        size="xs"
                        className="rounded-full px-3"
                        onClick={(event: ReactMouseEvent<HTMLButtonElement>) => {
                          event.stopPropagation()
                          onCancelRun(run.id)
                        }}
                      >
                        Cancel
                      </Button>
                    )}

                    <div
                      className="relative"
                      ref={menuRunId === run.id ? menuRef : null}
                    >
                      <button
                        type="button"
                        aria-label="Run actions"
                        onClick={(event) => {
                          event.stopPropagation()
                          setMenuRunId((prev) => (prev === run.id ? null : run.id))
                        }}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border/75 bg-[hsl(var(--surface-soft)/0.4)] text-muted-foreground transition hover:border-primary/18 hover:text-foreground"
                      >
                        {repeatingRunId === run.id ? (
                          <Loader2 size={15} className="animate-spin" />
                        ) : (
                          <MoreHorizontal size={15} />
                        )}
                      </button>

                      {menuRunId === run.id && (
                        <div className="absolute right-0 top-full z-20 mt-2 w-44 rounded-[16px] border border-border/85 bg-[hsl(var(--panel-bg))] p-1 shadow-[0_18px_36px_hsl(var(--shadow)/0.32)]">
                          <button
                            type="button"
                            onClick={(event: ReactMouseEvent<HTMLButtonElement>) => {
                              event.stopPropagation()
                              setMenuRunId(null)
                              onRepeatRun(run)
                            }}
                            className="flex w-full items-center gap-2 rounded-[12px] px-3 py-2 text-left text-sm text-foreground transition hover:bg-[hsl(var(--surface-soft)/0.5)]"
                          >
                            <RotateCcw size={14} className="text-muted-foreground" />
                            Repeat run
                          </button>

                          {canDelete ? (
                            <button
                              type="button"
                              onClick={(event: ReactMouseEvent<HTMLButtonElement>) => {
                                event.stopPropagation()
                                setMenuRunId(null)
                                onDeleteRun(run)
                              }}
                              className="flex w-full items-center gap-2 rounded-[12px] px-3 py-2 text-left text-sm text-[hsl(var(--tv-red))] transition hover:bg-[hsl(var(--tv-red)/0.12)]"
                            >
                              <Trash2 size={14} />
                              Delete run
                            </button>
                          ) : null}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="mt-3.5 rounded-[16px] border border-border/55 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-3">
                  <div className="space-y-1.5">
                    <MetaRow
                      label="Pairs"
                      value={formatListLabel(run.request_summary?.symbols, 'Not available')}
                    />
                    <MetaRow
                      label="Frames"
                      value={formatListLabel(run.request_summary?.timeframes, 'Not available')}
                    />
                    <MetaRow
                      label="Configs"
                      value={
                        run.total_configs != null
                          ? formatPresetCount(run.total_configs)
                          : 'Estimating...'
                      }
                    />
                    <MetaRow label="Runtime" value={formatDurationMs(runtimeMs)} />
                    {run.status === 'completed' && run.result_summary ? (
                      <MetaRow
                        label="Best result"
                        value={`${returnValue} · ${bestResultLabel}`}
                        valueClassName={
                          run.result_summary.total_return_pct != null &&
                          run.result_summary.total_return_pct >= 0
                            ? 'text-[hsl(var(--tv-green))]'
                            : 'text-[hsl(var(--tv-red))]'
                        }
                      />
                    ) : null}
                    <MetaRow
                      label="Range"
                      value={formatDateRangeLabel(run.request_summary?.range)}
                      valueClassName="text-[12px]"
                    />
                  </div>
                </div>

                {(run.status === 'queued' ||
                  run.status === 'running' ||
                  run.status === 'canceling') && (
                  <div className="mt-2 rounded-[14px] border border-border/55 bg-[hsl(var(--surface-soft)/0.1)] px-3 py-2">
                    {(run.stage || run.message) && (
                      <div className="mb-2 space-y-1.5 rounded-[12px] border border-border/55 bg-[hsl(var(--surface-soft)/0.2)] px-3 py-2">
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="text-muted-foreground">Current phase</span>
                          <span className="font-medium text-foreground">
                            {stageLabel}
                            {typeof run.stage_current === 'number' && typeof run.stage_total === 'number'
                              ? ` · ${run.stage_current}/${run.stage_total}`
                              : ''}
                          </span>
                        </div>
                        {run.message ? (
                          <div className="text-[11px] text-muted-foreground">{run.message}</div>
                        ) : null}
                        {run.stage_progress != null && Number.isFinite(run.stage_progress) ? (
                          <div className="h-1.5 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.42)]">
                            <div
                              className="h-full rounded-full bg-[linear-gradient(90deg,hsl(var(--tv-blue)),hsl(var(--primary)))]"
                              style={{
                                width: `${Math.max(0, Math.min(100, run.stage_progress * 100))}%`,
                              }}
                            />
                          </div>
                        ) : null}
                      </div>
                    )}

                    {progressValue != null && (isRunning || isCanceling) && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">Overall progress</span>
                          <span className="font-medium text-foreground">
                            {formatProgressPercent(progressValue)}
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.42)]">
                          <div
                            className="h-full rounded-full bg-[linear-gradient(90deg,hsl(var(--primary)),hsl(var(--tv-blue)))]"
                            style={{
                              width: `${Math.max(0, Math.min(100, progressValue * 100))}%`,
                            }}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                          <span>Processed</span>
                          <span className="font-medium text-foreground">
                            {run.processed_configs != null && run.total_configs != null
                              ? `${formatPresetCount(run.processed_configs)} / ${formatPresetCount(run.total_configs)}`
                              : '--'}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="mt-2 grid grid-cols-1 gap-1.5 text-xs text-muted-foreground">
                      {run.status === 'queued' && (
                        <>
                          <div className="flex items-center justify-between gap-3">
                            <span>Queue position</span>
                            <span className="font-medium text-foreground">
                              {run.queue_position ?? queueTiming?.position ?? '--'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <span>Approx. start</span>
                            <span className="font-medium text-foreground">
                              {formatDurationMs(runEtaMs)}
                            </span>
                          </div>
                        </>
                      )}

                      {isCanceling && (
                          <div className="rounded-[12px] border border-border/55 bg-[hsl(var(--surface-soft)/0.2)] px-3 py-1.5 text-[11px]">
                            Cancel requested. Waiting for the current data fetch or GPU batch to finish.
                          </div>
                      )}

                      {isRunning && (
                        <>
                          <div className="flex items-center justify-between gap-3">
                            <span>Speed</span>
                            <span className="font-medium text-foreground">
                              {runSpeed
                                ? `${formatSignedMetric(runSpeed, 1)} configs/s`
                                : isCalibrating
                                  ? 'Learning...'
                                  : '--'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <span>Approx. finish</span>
                            <span className="font-medium text-foreground">
                              {isCalibrating ? 'Learning...' : formatDurationMs(runEtaMs)}
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {run.error && (
                  <div className="mt-2.5 rounded-[12px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.12)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
                    {run.error}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </Panel>
  )

  return historyPortal ? createPortal(panel, historyPortal) : panel
}
