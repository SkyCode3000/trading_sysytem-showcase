import type { RefObject } from 'react'
import type { OptimizerRunSummary } from '../../lib/api'
import { cn } from '../../lib/cn'
import {
  STATUS_TONES,
  type QueueTiming,
} from './gridOptimizerHistoryModel'
import GridOptimizerHistoryRunDetails from './GridOptimizerHistoryRunDetails'
import GridOptimizerHistoryRunHeader from './GridOptimizerHistoryRunHeader'
import GridOptimizerHistoryRunProgress from './GridOptimizerHistoryRunProgress'

type GridOptimizerHistoryRunCardProps = {
  activeRunId: string | null
  computeRunProgressValue: (run: Pick<OptimizerRunSummary, 'progress' | 'processed_configs' | 'total_configs'>) => number | null
  estimateRunSpeed: (
    run: Pick<OptimizerRunSummary, 'started_at' | 'processed_configs' | 'total_configs' | 'eta_ms'>,
    now: number
  ) => number | null
  estimateRunningEtaMs: (run: OptimizerRunSummary, now: number) => number | null
  formatDateRangeLabel: (range?: { from: number; to: number } | null) => string
  formatDurationMs: (value: number | null | undefined) => string
  formatListLabel: (items: string[] | undefined, emptyLabel: string) => string
  formatPresetCount: (value: number | bigint) => string
  formatSignedMetric: (value: number | null | undefined, digits?: number, suffix?: string) => string
  isMenuOpen: boolean
  menuRef: RefObject<HTMLDivElement>
  onCancelRun: (runId: string) => void
  onCloseMenu: () => void
  onDeleteRun: (run: OptimizerRunSummary) => void
  onRepeatRun: (run: OptimizerRunSummary) => void
  onSelectRun: (runId: string) => void
  onToggleMenu: (runId: string) => void
  queueTiming?: QueueTiming
  repeatingRunId: string | null
  run: OptimizerRunSummary
  statusClock: number
}

export default function GridOptimizerHistoryRunCard({
  activeRunId,
  computeRunProgressValue,
  estimateRunSpeed,
  estimateRunningEtaMs,
  formatDateRangeLabel,
  formatDurationMs,
  formatListLabel,
  formatPresetCount,
  formatSignedMetric,
  isMenuOpen,
  menuRef,
  onCancelRun,
  onCloseMenu,
  onDeleteRun,
  onRepeatRun,
  onSelectRun,
  onToggleMenu,
  queueTiming,
  repeatingRunId,
  run,
  statusClock,
}: GridOptimizerHistoryRunCardProps) {
  const progressValue = computeRunProgressValue(run)
  const isRunning = run.status === 'running'
  const isCanceling = run.status === 'canceling'
  const isScanStage =
    run.stage === 'gpu_scanning' ||
    run.stage === 'cpu_scanning' ||
    run.stage === 'cpu_adaptive_scanning' ||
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

  return (
    <div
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
        'relative w-full rounded-lg border px-3.5 py-3 text-left transition',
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

      <GridOptimizerHistoryRunHeader
        activeRunId={activeRunId}
        canCancel={canCancel}
        canDelete={canDelete}
        isMenuOpen={isMenuOpen}
        menuRef={menuRef}
        onCancelRun={onCancelRun}
        onCloseMenu={onCloseMenu}
        onDeleteRun={onDeleteRun}
        onRepeatRun={onRepeatRun}
        onToggleMenu={onToggleMenu}
        repeatingRunId={repeatingRunId}
        run={run}
      />

      <GridOptimizerHistoryRunDetails
        formatDateRangeLabel={formatDateRangeLabel}
        formatDurationMs={formatDurationMs}
        formatListLabel={formatListLabel}
        formatPresetCount={formatPresetCount}
        formatSignedMetric={formatSignedMetric}
        run={run}
        runtimeMs={runtimeMs}
      />

      <GridOptimizerHistoryRunProgress
        formatDurationMs={formatDurationMs}
        formatPresetCount={formatPresetCount}
        formatSignedMetric={formatSignedMetric}
        isCalibrating={isCalibrating}
        isCanceling={isCanceling}
        isRunning={isRunning}
        progressValue={progressValue}
        queueTiming={queueTiming}
        run={run}
        runEtaMs={runEtaMs}
        runSpeed={runSpeed}
      />

      {run.error && (
        <div className="mt-2.5 rounded-[12px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.12)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
          {run.error}
        </div>
      )}
    </div>
  )
}
