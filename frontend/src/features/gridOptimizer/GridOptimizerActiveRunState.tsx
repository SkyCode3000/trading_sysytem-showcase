import type { OptimizerRunSummary } from '../../lib/api'
import { PanelContent } from '../../components/ui/Panel'
import { formatStageLabel } from './gridOptimizerHistoryModel'
import {
  computeRunProgressValue,
  formatDateRangeLabel,
  formatDurationMs,
  formatListLabel,
  formatPresetCount,
  formatSignedMetric,
} from './utils'
import GridOptimizerActiveRunBody from './GridOptimizerActiveRunBody'
import GridOptimizerActiveRunHeader from './GridOptimizerActiveRunHeader'
import {
  ACTIVE_RUN_SCAN_STAGES,
  clampRunPercent,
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
        <GridOptimizerActiveRunHeader
          isQueued={isQueued}
          isRunning={isRunning}
          progressValue={progressValue}
          run={run}
          runQueuePosition={runQueuePosition}
          runtimeMs={runtimeMs}
          stageLabel={stageLabel}
          stageOrdinal={stageOrdinal}
        />
        <GridOptimizerActiveRunBody
          activeStageIndex={activeStageIndex}
          etaLabel={etaLabel}
          framesLabel={framesLabel}
          isCanceling={isCanceling}
          isQueued={isQueued}
          overallProgress={overallProgress}
          pairsLabel={pairsLabel}
          processedLabel={processedLabel}
          progressValue={progressValue}
          rangeLabel={rangeLabel}
          run={run}
          speedLabel={speedLabel}
          stageLabel={stageLabel}
          stageOrdinal={stageOrdinal}
          stageProgress={stageProgress}
        />
      </div>
    </PanelContent>
  )
}
