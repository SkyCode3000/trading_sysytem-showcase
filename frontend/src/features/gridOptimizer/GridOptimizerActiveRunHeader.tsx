import { Activity, Loader2 } from 'lucide-react'
import type { OptimizerRunSummary } from '../../lib/api'
import { formatProgressPercent, formatStatusLabel } from './gridOptimizerHistoryModel'
import { formatActiveRunExecutionMode } from './gridOptimizerActiveRunModel'
import { formatDurationMs, formatPresetCount } from './utils'
import { MetricTile } from './GridOptimizerActiveRunPrimitives'

type GridOptimizerActiveRunHeaderProps = {
  isQueued: boolean
  isRunning: boolean
  progressValue: number | null
  run: OptimizerRunSummary
  runQueuePosition: number | null
  runtimeMs: number | null
  stageLabel: string
  stageOrdinal: string
}

export default function GridOptimizerActiveRunHeader({
  isQueued,
  isRunning,
  progressValue,
  run,
  runQueuePosition,
  runtimeMs,
  stageLabel,
  stageOrdinal,
}: GridOptimizerActiveRunHeaderProps) {
  return (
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
  )
}
