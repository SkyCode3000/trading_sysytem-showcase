import type { OptimizerRunSummary } from '../../lib/api'
import {
  formatProgressPercent,
  formatStageLabel,
  type QueueTiming,
} from './gridOptimizerHistoryModel'

type GridOptimizerHistoryRunProgressProps = {
  formatDurationMs: (value: number | null | undefined) => string
  formatPresetCount: (value: number | bigint) => string
  formatSignedMetric: (value: number | null | undefined, digits?: number, suffix?: string) => string
  isCalibrating: boolean
  isCanceling: boolean
  isRunning: boolean
  progressValue: number | null
  queueTiming?: QueueTiming
  run: OptimizerRunSummary
  runEtaMs: number | null
  runSpeed: number | null
}

export default function GridOptimizerHistoryRunProgress({
  formatDurationMs,
  formatPresetCount,
  formatSignedMetric,
  isCalibrating,
  isCanceling,
  isRunning,
  progressValue,
  queueTiming,
  run,
  runEtaMs,
  runSpeed,
}: GridOptimizerHistoryRunProgressProps) {
  if (run.status !== 'queued' && run.status !== 'running' && run.status !== 'canceling') {
    return null
  }

  const stageLabel = formatStageLabel(run.stage)

  return (
    <div className="mt-2 rounded-[14px] border border-border/55 bg-[hsl(var(--surface-soft)/0.1)] px-3 py-2">
      {(run.stage || run.message) && (
        <div className="mb-2 space-y-1.5 rounded-[12px] border border-border/55 bg-[hsl(var(--surface-soft)/0.2)] px-3 py-2">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="text-muted-foreground">Current phase</span>
            <span className="font-medium text-foreground">
              {stageLabel}
              {typeof run.stage_current === 'number' && typeof run.stage_total === 'number'
                ? ` / ${run.stage_current}/${run.stage_total}`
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
  )
}
