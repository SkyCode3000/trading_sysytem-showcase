import GridOptimizerActiveRunPipeline from './GridOptimizerActiveRunPipeline'
import GridOptimizerActiveRunTelemetry from './GridOptimizerActiveRunTelemetry'
import { formatProgressPercent } from './gridOptimizerHistoryModel'
import { InfoRow, ProgressBar } from './GridOptimizerActiveRunPrimitives'
import type { OptimizerRunSummary } from '../../lib/api'

type GridOptimizerActiveRunBodyProps = {
  activeStageIndex: number
  etaLabel: string
  framesLabel: string
  isCanceling: boolean
  isQueued: boolean
  overallProgress: number
  pairsLabel: string
  processedLabel: string
  progressValue: number | null
  rangeLabel: string
  run: OptimizerRunSummary
  speedLabel: string
  stageLabel: string
  stageOrdinal: string
  stageProgress: number
}

export default function GridOptimizerActiveRunBody({
  activeStageIndex,
  etaLabel,
  framesLabel,
  isCanceling,
  isQueued,
  overallProgress,
  pairsLabel,
  processedLabel,
  progressValue,
  rangeLabel,
  run,
  speedLabel,
  stageLabel,
  stageOrdinal,
  stageProgress,
}: GridOptimizerActiveRunBodyProps) {
  return (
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
        <GridOptimizerActiveRunTelemetry run={run} />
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
  )
}
