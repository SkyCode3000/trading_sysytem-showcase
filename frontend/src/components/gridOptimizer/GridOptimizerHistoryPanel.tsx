import { History, Plus, Trash2 } from 'lucide-react'
import { createPortal } from 'react-dom'
import type { OptimizerRunSummary } from '../../lib/api'
import Button from '../ui/Button'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../ui/Panel'

type QueueTiming = {
  position: number
  etaMs: number | null
}

interface GridOptimizerHistoryPanelProps {
  historyPortal?: HTMLElement | null
  runHistory: OptimizerRunSummary[]
  isLoadingRuns: boolean
  activeRunId: string | null
  statusClock: number
  queueTimingByRunId: Map<string, QueueTiming>
  onSelectRun: (runId: string) => void
  onCancelRun: (runId: string) => void
  onDeleteRun: (run: OptimizerRunSummary) => void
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
  formatWinRate: (value: number | null | undefined) => string
  onOpenNewRun: () => void
  error: string | null
  runError: string | null
}

export default function GridOptimizerHistoryPanel({
  historyPortal,
  runHistory,
  isLoadingRuns,
  activeRunId,
  statusClock,
  queueTimingByRunId,
  onSelectRun,
  onCancelRun,
  onDeleteRun,
  computeRunProgressValue,
  estimateRunSpeed,
  estimateRunningEtaMs,
  formatListLabel,
  formatDateRangeLabel,
  formatPresetCount,
  formatDurationMs,
  formatSignedMetric,
  formatWinRate,
  onOpenNewRun,
  error,
  runError,
}: GridOptimizerHistoryPanelProps) {
  const formatProgressPercent = (value: number | null) => {
    if (value == null || !Number.isFinite(value)) return '--'
    const percent = value * 100
    if (percent >= 10) return `${percent.toFixed(1)}%`
    if (percent >= 1) return `${percent.toFixed(2)}%`
    if (percent > 0) return `${percent.toFixed(3)}%`
    return '0.0%'
  }

  const panel = (
    <Panel className={`flex flex-col ${historyPortal ? 'h-full min-h-0' : ''}`}>
      <PanelHeader className="px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History size={16} className="text-muted-foreground" />
            <PanelTitle>Run History</PanelTitle>
          </div>
          <div className="flex items-center gap-2">
            {isLoadingRuns && <span className="text-xs text-muted-foreground">Loading...</span>}
            <Button
              variant="primary"
              size="sm"
              className="min-h-9 whitespace-nowrap rounded-full px-4"
              onClick={onOpenNewRun}
            >
              <Plus size={15} />
              New Run
            </Button>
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
        <div className="flex-1 min-h-0 space-y-3 overflow-auto px-4 pb-4">
          {runHistory.map((run) => {
            const progressValue = computeRunProgressValue(run)
            const queueTiming = queueTimingByRunId.get(run.id)
            const isRunning = run.status === 'running'
            const isCanceling = run.status === 'canceling'
            const isCalibrating = isRunning && (run.processed_configs ?? 0) < 64
            const runtimeMs =
              run.execution_time_ms ??
              (isRunning && run.started_at
                ? Math.max(0, statusClock - run.started_at)
                : null)
            const runSpeed =
              isRunning && !isCalibrating
                ? estimateRunSpeed(run, statusClock)
                : null
            const runEtaMs =
              run.status === 'queued'
                ? run.eta_ms ?? queueTiming?.etaMs ?? null
                : isRunning && !isCalibrating
                  ? run.eta_ms ?? estimateRunningEtaMs(run, statusClock)
                  : null
            const canCancel = run.status === 'queued' || run.status === 'running'
            const canDelete =
              run.status !== 'queued' && run.status !== 'running' && run.status !== 'canceling'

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
                className={`w-full rounded-[22px] border px-4 py-4 text-left transition ${
                  run.id === activeRunId
                    ? 'border-primary/40 bg-[hsl(var(--surface-soft)/0.72)] shadow-[0_12px_30px_hsl(var(--shadow)/0.16)]'
                    : 'border-border/70 bg-[hsl(var(--surface-soft)/0.38)] hover:border-primary/20 hover:bg-[hsl(var(--surface-soft)/0.55)]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-foreground">
                      {run.name ?? `Run ${run.id.slice(0, 8)}`}
                    </div>
                    <div className="mt-1 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                      {run.status}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {canCancel && (
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={(event) => {
                          event.stopPropagation()
                          onCancelRun(run.id)
                        }}
                      >
                        Cancel
                      </Button>
                    )}
                    {canDelete && (
                      <Button
                        variant="danger"
                        size="xs"
                        onClick={(event) => {
                          event.stopPropagation()
                          onDeleteRun(run)
                        }}
                      >
                        <Trash2 size={12} />
                        Delete
                      </Button>
                    )}
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2 text-xs text-muted-foreground">
                  <div className="flex items-start justify-between gap-3">
                    <span>Pairs</span>
                    <span className="text-right text-foreground">
                      {formatListLabel(run.request_summary?.symbols, 'Not available')}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <span>Timeframes</span>
                    <span className="text-right text-foreground">
                      {formatListLabel(run.request_summary?.timeframes, 'Not available')}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <span>Date range</span>
                    <span className="text-right text-foreground">
                      {formatDateRangeLabel(run.request_summary?.range)}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <span>Combinations</span>
                    <span className="text-right text-foreground">
                      {run.total_configs != null ? formatPresetCount(run.total_configs) : 'Estimating...'}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <span>Runtime</span>
                    <span className="text-right text-foreground">
                      {formatDurationMs(runtimeMs)}
                    </span>
                  </div>
                </div>

                {(run.status === 'queued' || run.status === 'running' || run.status === 'canceling') && (
                  <div className="mt-3 space-y-2">
                    {progressValue != null && (isRunning || isCanceling) && (
                      <>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">Progress</span>
                          <span className="font-medium text-foreground">
                            {formatProgressPercent(progressValue)}
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.9)]">
                          <div
                            className="h-full rounded-full bg-[linear-gradient(90deg,hsl(var(--primary)),hsl(var(--tv-blue)))]"
                            style={{ width: `${Math.max(0, Math.min(100, progressValue * 100))}%` }}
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
                      </>
                    )}

                    <div className="grid grid-cols-1 gap-2 text-xs text-muted-foreground">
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
                            <span className="font-medium text-foreground">{formatDurationMs(runEtaMs)}</span>
                          </div>
                        </>
                      )}
                      {isCanceling && (
                        <div className="rounded-xl border border-border/60 bg-background/20 px-3 py-2 text-[11px] text-muted-foreground">
                          Cancellation requested. Speed and ETA are hidden until the backend finalizes the run state.
                        </div>
                      )}
                      {isRunning && (
                        <>
                          {isCalibrating && (
                            <div className="rounded-xl border border-border/60 bg-background/20 px-3 py-2 text-[11px] text-muted-foreground">
                              Calibrating speed and ETA. Early GPU batches include setup overhead, so the first estimate is intentionally hidden until more presets are processed.
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-3">
                            <span>Speed</span>
                            <span className="font-medium text-foreground">
                              {runSpeed ? `${formatSignedMetric(runSpeed, 1)} configs/s` : isCalibrating ? 'Calibrating...' : '--'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <span>Approx. finish</span>
                            <span className="font-medium text-foreground">{isCalibrating ? 'Calibrating...' : formatDurationMs(runEtaMs)}</span>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {run.status === 'completed' && run.result_summary && (
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <div className="rounded-xl border border-border/60 bg-background/20 px-3 py-2">
                      <div className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                        Max Profit
                      </div>
                      <div className="mt-1 text-sm font-semibold text-foreground">
                        {formatSignedMetric(run.result_summary.net_profit, 2)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-background/20 px-3 py-2">
                      <div className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                        Win Rate
                      </div>
                      <div className="mt-1 text-sm font-semibold text-foreground">
                        {formatWinRate(run.result_summary.win_rate)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-background/20 px-3 py-2">
                      <div className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                        Drawdown
                      </div>
                      <div className="mt-1 text-sm font-semibold text-foreground">
                        {formatSignedMetric(run.result_summary.max_drawdown_pct, 2, '%')}
                      </div>
                    </div>
                  </div>
                )}

                {run.error && (
                  <div className="mt-3 rounded-xl border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.12)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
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
