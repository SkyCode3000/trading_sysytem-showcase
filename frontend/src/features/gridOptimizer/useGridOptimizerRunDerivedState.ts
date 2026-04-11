import { useMemo } from 'react'
import type { OptimizerRunSummary } from '../../lib/api'
import type { OptimizerRunUpdate } from '../../store/appEventsStore'
import {
  buildQueueTimingByRunId,
  getAverageCompletedRunMs,
  isQueuedOptimizerStatus,
  isRunningOptimizerStatus,
} from './runStatus'
import {
  estimateRunSpeed,
  estimateRunningEtaMs,
} from './utils'

type UseGridOptimizerRunDerivedStateOptions = {
  activeRunId: string | null
  optimizerRuns: Record<string, OptimizerRunUpdate>
  runHistory: OptimizerRunSummary[]
  statusClock: number
}

export default function useGridOptimizerRunDerivedState({
  activeRunId,
  optimizerRuns,
  runHistory,
  statusClock,
}: UseGridOptimizerRunDerivedStateOptions) {
  const activeRunUpdate = useMemo(
    () => (activeRunId ? optimizerRuns[activeRunId] ?? null : null),
    [activeRunId, optimizerRuns]
  )
  const averageCompletedRunMs = useMemo(() => getAverageCompletedRunMs(runHistory), [runHistory])
  const queueTimingByRunId = useMemo(
    () => buildQueueTimingByRunId(runHistory, averageCompletedRunMs, statusClock),
    [averageCompletedRunMs, runHistory, statusClock]
  )
  const activeRunSummary = useMemo(
    () => runHistory.find((run) => run.id === activeRunId) ?? null,
    [activeRunId, runHistory]
  )
  const activeRunSpeed =
    activeRunSummary && isRunningOptimizerStatus(activeRunSummary.status)
      ? estimateRunSpeed(activeRunSummary, statusClock)
      : null
  const activeRunEtaMs = activeRunSummary
    ? isQueuedOptimizerStatus(activeRunSummary.status)
      ? activeRunSummary.eta_ms ?? queueTimingByRunId.get(activeRunSummary.id)?.etaMs ?? null
      : isRunningOptimizerStatus(activeRunSummary.status)
        ? activeRunSummary.eta_ms ?? estimateRunningEtaMs(activeRunSummary, statusClock)
        : null
    : null
  const activeRunQueuePosition =
    activeRunSummary && isQueuedOptimizerStatus(activeRunSummary.status)
      ? activeRunSummary.queue_position ?? queueTimingByRunId.get(activeRunSummary.id)?.position ?? null
      : null

  return {
    activeRunEtaMs,
    activeRunQueuePosition,
    activeRunSpeed,
    activeRunSummary,
    activeRunUpdate,
    queueTimingByRunId,
  }
}
