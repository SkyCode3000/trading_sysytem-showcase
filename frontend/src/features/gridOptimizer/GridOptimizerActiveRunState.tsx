import { Activity, Loader2 } from 'lucide-react'
import type { OptimizerRunSummary } from '../../lib/api'
import { cn } from '../../lib/cn'
import { PanelContent } from '../../components/ui/Panel'
import {
  formatProgressPercent,
  formatStageLabel,
  formatStatusLabel,
} from './gridOptimizerHistoryModel'
import {
  computeRunProgressValue,
  formatDateRangeLabel,
  formatDurationMs,
  formatListLabel,
  formatPresetCount,
  formatSignedMetric,
} from './utils'
import GridOptimizerActiveRunPipeline from './GridOptimizerActiveRunPipeline'
import {
  ACTIVE_RUN_SCAN_STAGES,
  clampRunPercent,
  formatActiveRunExecutionMode,
  formatActiveRunStageOrdinal,
  resolveActiveRunRuntimeMs,
  resolveActiveRunStageIndex,
} from './gridOptimizerActiveRunModel'

type GridOptimizerActiveRunStateProps = {
  run: OptimizerRunSummary
  runEtaMs: number | null
  runQueuePosition: number | null
  runSpeed: number | null
  statusClock: number
}

function MetricTile({
  label,
  value,
  accent,
}: {
  label: string
  value: string
  accent?: boolean
}) {
  return (
    <div className="rounded-[14px] border border-border/55 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-3">
      <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {label}
      </div>
      <div
        className={cn(
          'mt-1.5 min-w-0 truncate text-sm font-semibold text-foreground',
          accent && 'text-[hsl(var(--primary)/0.95)]',
        )}
      >
        {value}
      </div>
    </div>
  )
}

function ProgressBar({
  value,
  className,
}: {
  value: number
  className?: string
}) {
  return (
    <div className={cn('h-2 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.42)]', className)}>
      <div
        className="h-full rounded-full bg-[linear-gradient(90deg,hsl(var(--tv-blue)),hsl(var(--primary)))] transition-[width] duration-700 ease-out"
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  )
}

function DetailTile({
  label,
  value,
  detail,
}: {
  label: string
  value: string
  detail: string
}) {
  return (
    <div className="min-w-0 rounded-[12px] border border-border/50 bg-[hsl(var(--surface-soft)/0.1)] px-3 py-2.5">
      <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </div>
      <div className="mt-1 truncate text-sm font-semibold text-foreground">{value}</div>
      <div className="mt-0.5 truncate text-xs text-muted-foreground">{detail}</div>
    </div>
  )
}

function InfoRow({
  label,
  value,
}: {
  label: string
  value: string
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border/35 py-3 last:border-b-0">
      <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {label}
      </span>
      <span className="min-w-0 text-right text-sm font-semibold text-foreground">
        {value}
      </span>
    </div>
  )
}

const formatSortLabel = (value?: string | null) => {
  switch (value) {
    case 'total_return':
      return 'Return'
    case 'sharpe':
      return 'Sharpe'
    case 'win_rate':
      return 'Win rate'
    default:
      return value ?? '--'
  }
}

function ActiveRunTelemetry({ run }: { run: OptimizerRunSummary }) {
  const symbols = run.request_summary?.symbols ?? []
  const timeframes = run.request_summary?.timeframes ?? []
  const marketSlotCount = symbols.length > 0 && timeframes.length > 0
    ? symbols.length * timeframes.length
    : null
  const inputCombinationCount =
    marketSlotCount && run.total_configs
      ? Math.max(1, Math.round(run.total_configs / marketSlotCount))
      : null
  const phaseValue =
    run.stage === 'loading_market_data'
      ? 'Data loading'
      : run.stage === 'warming_up_gpu'
        ? 'GPU warmup'
        : run.stage === 'gpu_scanning'
          ? 'GPU batches'
          : run.stage === 'reranking_shortlist' || run.stage === 'finalizing_results'
            ? 'Verification'
            : 'Grid build'

  return (
    <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      <DetailTile
        label="Market windows"
        value={marketSlotCount != null ? `${formatPresetCount(marketSlotCount)} slots` : '--'}
        detail={
          symbols.length > 0 && timeframes.length > 0
            ? `${symbols.length} pairs x ${timeframes.length} frames`
            : 'Scope pending'
        }
      />
      <DetailTile
        label="Input grid"
        value={inputCombinationCount != null ? `${formatPresetCount(inputCombinationCount)} combos` : '--'}
        detail={`${run.request_summary?.param_count ?? 0} optimized params`}
      />
      <DetailTile
        label="Active work"
        value={phaseValue}
        detail={
          run.processed_configs != null && run.total_configs != null
            ? `${formatPresetCount(run.processed_configs)} / ${formatPresetCount(run.total_configs)} configs`
            : 'Preparing execution'
        }
      />
      <DetailTile
        label="Shortlist"
        value={`Top ${run.request_summary?.top_k ?? '--'}`}
        detail={`Sorted by ${formatSortLabel(run.request_summary?.sort_by)}`}
      />
    </div>
  )
}

export default function GridOptimizerActiveRunState({
  run,
  runEtaMs,
  runQueuePosition,
  runSpeed,
  statusClock,
}: GridOptimizerActiveRunStateProps) {
  const activeStageIndex = resolveActiveRunStageIndex(run)
  const progressValue = computeRunProgressValue(run)
  const stageProgress = clampRunPercent(run.stage_progress)
  const overallProgress = clampRunPercent(progressValue)
  const isQueued = run.status === 'queued'
  const isRunning = run.status === 'running'
  const isCanceling = run.status === 'canceling'
  const isScanStage = ACTIVE_RUN_SCAN_STAGES.has(run.stage ?? '') || (isRunning && !run.stage)
  const isCalibrating = isRunning && isScanStage && (run.processed_configs ?? 0) < 64
  const runtimeMs = resolveActiveRunRuntimeMs(run, statusClock)
  const stageLabel = formatStageLabel(run.stage)
  const stageOrdinal = formatActiveRunStageOrdinal(run)

  const processedLabel =
    run.processed_configs != null && run.total_configs != null
      ? `${formatPresetCount(run.processed_configs)} / ${formatPresetCount(run.total_configs)}`
      : '--'
  const speedLabel =
    runSpeed && isScanStage
      ? `${formatSignedMetric(runSpeed, 1)} configs/s`
      : isCalibrating
        ? 'Learning...'
        : '--'
  const etaLabel =
    isQueued || (isRunning && isScanStage && !isCalibrating)
      ? formatDurationMs(runEtaMs)
      : isCalibrating
        ? 'Learning...'
        : '--'
  const pairsLabel = formatListLabel(run.request_summary?.symbols, 'Not available')
  const framesLabel = formatListLabel(run.request_summary?.timeframes, 'Not available')
  const rangeLabel = formatDateRangeLabel(run.request_summary?.range, run.request_summary?.lookback)

  return (
    <PanelContent className="flex-1 min-h-0 overflow-auto px-0 py-0">
      <div className="flex min-h-full w-full flex-col">
        <div className="border-b border-border/55 bg-[hsl(var(--surface-soft)/0.06)] px-5 py-4">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[hsl(var(--primary)/0.9)]">
                {isRunning ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Activity size={14} />
                )}
                {formatStatusLabel(run.status)}
              </div>
              <div className="mt-2 truncate text-xl font-semibold text-foreground">
                {run.name ?? 'Scan run'}
              </div>
              <div className="mt-1 text-sm text-muted-foreground">
                {stageLabel}
                {stageOrdinal}
              </div>
            </div>
            <div className="grid w-full gap-2 sm:grid-cols-2 xl:w-[560px] xl:grid-cols-4">
              <MetricTile
                label="Mode"
                value={formatActiveRunExecutionMode(run.request_summary?.execution_mode)}
                accent
              />
              <MetricTile
                label="Configs"
                value={run.total_configs != null ? formatPresetCount(run.total_configs) : 'Estimating...'}
              />
              <MetricTile label="Runtime" value={formatDurationMs(runtimeMs)} />
              <MetricTile
                label={isQueued ? 'Queue' : 'Progress'}
                value={
                  isQueued
                    ? String(runQueuePosition ?? run.queue_position ?? '--')
                    : formatProgressPercent(progressValue)
                }
                accent
              />
            </div>
          </div>
        </div>

        <div className="grid flex-1 min-h-0 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 px-5 py-5 lg:border-r lg:border-border/45">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-muted-foreground">Current phase</span>
              <span className="font-semibold text-foreground">
                {stageLabel}
                {stageOrdinal}
              </span>
            </div>
            {run.message ? (
              <div className="mt-2 text-sm leading-6 text-muted-foreground">{run.message}</div>
            ) : null}
            <ProgressBar value={stageProgress} className="mt-3" />
            <ActiveRunTelemetry run={run} />
            <GridOptimizerActiveRunPipeline
              activeStageIndex={activeStageIndex}
              stageProgress={stageProgress}
            />
          </div>

          <aside className="border-t border-border/45 bg-[hsl(var(--surface-soft)/0.04)] px-5 py-5 lg:border-t-0">
            <div className="sticky top-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Overall progress</span>
                <span className="font-semibold text-foreground">{formatProgressPercent(progressValue)}</span>
              </div>
              <ProgressBar value={overallProgress} className="mt-3" />
              <div className="mt-4 rounded-[14px] border border-border/45 bg-[hsl(var(--surface-soft)/0.08)] px-3">
                <InfoRow label="Processed" value={processedLabel} />
                <InfoRow label="Speed" value={speedLabel} />
                <InfoRow label={isQueued ? 'Approx. start' : 'Approx. finish'} value={etaLabel} />
              </div>
              {isCanceling ? (
                <div className="mt-3 rounded-[12px] border border-[hsl(var(--tv-amber)/0.3)] bg-[hsl(var(--tv-amber)/0.08)] px-3 py-2 text-xs text-[hsl(var(--tv-amber))]">
                  Cancel requested. Waiting for the active data fetch or compute batch to stop.
                </div>
              ) : null}

              <div className="mt-5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Scope
              </div>
              <div className="mt-2 rounded-[14px] border border-border/45 bg-[hsl(var(--surface-soft)/0.08)] px-3">
                <InfoRow label="Pairs" value={pairsLabel} />
                <InfoRow label="Frames" value={framesLabel} />
                <InfoRow label="Range" value={rangeLabel} />
              </div>
            </div>
          </aside>
        </div>
      </div>
    </PanelContent>
  )
}
