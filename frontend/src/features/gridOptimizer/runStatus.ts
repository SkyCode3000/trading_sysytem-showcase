import type {
  OptimizerRunDetailResponse,
  OptimizerRunSummary,
} from '../../lib/api'
import type { OptimizerRunUpdate } from '../../store/appEventsStore'
import type { QueueTiming } from './types'
import { estimateRunningEtaMs } from './utils'

export const isQueuedOptimizerStatus = (status?: string | null) => status === 'queued'
export const isRunningOptimizerStatus = (status?: string | null) => status === 'running'
export const isCancelingOptimizerStatus = (status?: string | null) => status === 'canceling'
export const isActiveOptimizerStatus = (status?: string | null) =>
  isQueuedOptimizerStatus(status) ||
  isRunningOptimizerStatus(status) ||
  isCancelingOptimizerStatus(status)

export const normalizeRunSummaryForDisplay = (run: OptimizerRunSummary): OptimizerRunSummary => {
  if (isQueuedOptimizerStatus(run.status)) {
    return run
  }
  if (isRunningOptimizerStatus(run.status)) {
    return {
      ...run,
      queue_position: null,
    }
  }
  if (isCancelingOptimizerStatus(run.status)) {
    return {
      ...run,
      queue_position: null,
      eta_ms: null,
    }
  }
  return {
    ...run,
    stage: null,
    stage_progress: null,
    stage_current: null,
    stage_total: null,
    message: null,
    queue_position: null,
    eta_ms: null,
  }
}

export const dedupeRunHistory = (runs: OptimizerRunSummary[]) => {
  const unique = new Map<string, OptimizerRunSummary>()
  for (const run of runs) {
    if (!unique.has(run.id)) unique.set(run.id, run)
  }
  return Array.from(unique.values())
}

const pickUpdatedField = <T,>(source: Record<string, unknown>, key: string, fallback: T) => {
  return Object.prototype.hasOwnProperty.call(source, key) ? (source[key] as T) : fallback
}

const pickUpdatedTimestamp = (
  source: Record<string, unknown>,
  key: string,
  fallback: number | null | undefined,
) => {
  if (!Object.prototype.hasOwnProperty.call(source, key)) return fallback
  const value = source[key]
  return typeof value === 'number' ? value : fallback
}

const buildRunSummaryFromUpdate = (update: OptimizerRunUpdate): OptimizerRunSummary =>
  normalizeRunSummaryForDisplay({
    id: update.run_id,
    trigger_source: update.trigger_source ?? 'manual',
    schedule_id: update.schedule_id ?? null,
    status: update.status,
    stage: update.stage ?? null,
    stage_progress: update.stage_progress ?? null,
    stage_current: update.stage_current ?? null,
    stage_total: update.stage_total ?? null,
    message: update.message ?? null,
    error: update.error ?? null,
    queue_position: update.queue_position ?? null,
    eta_ms: update.eta_ms ?? null,
    total_configs: update.total_configs ?? null,
    processed_configs: update.processed_configs ?? null,
    progress: update.progress ?? null,
    execution_time_ms: update.execution_time_ms ?? null,
    created_at: Date.now(),
    queued_at: update.queued_at ?? Date.now(),
    started_at: update.started_at ?? null,
    finished_at: update.finished_at ?? null,
  })

const mergeRunSummaryUpdate = (
  existing: OptimizerRunSummary,
  update: OptimizerRunUpdate,
): OptimizerRunSummary => {
  const updateRecord = update as Record<string, unknown>
  return normalizeRunSummaryForDisplay({
    ...existing,
    trigger_source: pickUpdatedField(updateRecord, 'trigger_source', existing.trigger_source),
    schedule_id: pickUpdatedField(updateRecord, 'schedule_id', existing.schedule_id ?? null),
    status: update.status,
    stage: pickUpdatedField(updateRecord, 'stage', existing.stage ?? null),
    stage_progress: pickUpdatedField(updateRecord, 'stage_progress', existing.stage_progress ?? null),
    stage_current: pickUpdatedField(updateRecord, 'stage_current', existing.stage_current ?? null),
    stage_total: pickUpdatedField(updateRecord, 'stage_total', existing.stage_total ?? null),
    message: pickUpdatedField(updateRecord, 'message', existing.message ?? null),
    error: pickUpdatedField(updateRecord, 'error', existing.error ?? null),
    queue_position: pickUpdatedField(updateRecord, 'queue_position', existing.queue_position ?? null),
    eta_ms: pickUpdatedField(updateRecord, 'eta_ms', existing.eta_ms ?? null),
    processed_configs: pickUpdatedField(updateRecord, 'processed_configs', existing.processed_configs),
    total_configs: pickUpdatedField(updateRecord, 'total_configs', existing.total_configs),
    progress: pickUpdatedField(updateRecord, 'progress', existing.progress),
    execution_time_ms: pickUpdatedField(updateRecord, 'execution_time_ms', existing.execution_time_ms),
    finished_at: pickUpdatedTimestamp(updateRecord, 'finished_at', existing.finished_at ?? null),
    started_at: pickUpdatedTimestamp(updateRecord, 'started_at', existing.started_at ?? null),
  })
}

export const upsertRunHistoryUpdate = (
  runs: OptimizerRunSummary[],
  update: OptimizerRunUpdate,
) => {
  const index = runs.findIndex((run) => run.id === update.run_id)
  if (index === -1) {
    return dedupeRunHistory([buildRunSummaryFromUpdate(update), ...runs])
  }
  const next = runs.slice()
  next[index] = mergeRunSummaryUpdate(next[index], update)
  return dedupeRunHistory(next)
}

const buildRunSummaryFromDetail = (
  detail: OptimizerRunDetailResponse,
): OptimizerRunSummary =>
  normalizeRunSummaryForDisplay({
    id: detail.id,
    name: detail.name ?? null,
    trigger_source: detail.trigger_source,
    schedule_id: detail.schedule_id ?? null,
    status: detail.status,
    request_summary: detail.request_summary ?? null,
    result_summary: detail.result_summary ?? null,
    error: detail.error ?? null,
    queue_position: detail.queue_position ?? null,
    eta_ms: detail.eta_ms ?? null,
    total_configs: detail.total_configs ?? null,
    processed_configs: detail.processed_configs ?? null,
    progress: detail.progress ?? null,
    execution_time_ms: detail.execution_time_ms ?? null,
    created_at: detail.created_at,
    queued_at: detail.queued_at,
    started_at: detail.started_at ?? null,
    finished_at: detail.finished_at ?? null,
  })

const mergeRunSummaryDetail = (
  run: OptimizerRunSummary,
  detail: OptimizerRunDetailResponse,
): OptimizerRunSummary =>
  normalizeRunSummaryForDisplay({
    ...run,
    name: detail.name ?? run.name,
    trigger_source: detail.trigger_source ?? run.trigger_source,
    schedule_id: detail.schedule_id ?? run.schedule_id ?? null,
    status: detail.status,
    request_summary: detail.request_summary ?? run.request_summary,
    result_summary: detail.result_summary ?? run.result_summary,
    error: detail.error ?? run.error ?? null,
    queue_position: detail.queue_position ?? run.queue_position ?? null,
    eta_ms: detail.eta_ms ?? run.eta_ms ?? null,
    total_configs: detail.total_configs ?? run.total_configs ?? null,
    processed_configs: detail.processed_configs ?? run.processed_configs ?? null,
    progress: detail.progress ?? run.progress ?? null,
    execution_time_ms: detail.execution_time_ms ?? run.execution_time_ms ?? null,
    started_at: detail.started_at ?? run.started_at ?? null,
    finished_at: detail.finished_at ?? run.finished_at ?? null,
  })

export const upsertRunHistoryDetail = (
  runs: OptimizerRunSummary[],
  detail: OptimizerRunDetailResponse,
) => {
  const index = runs.findIndex((run) => run.id === detail.id)
  if (index === -1) {
    return dedupeRunHistory([buildRunSummaryFromDetail(detail), ...runs])
  }
  return dedupeRunHistory(
    runs.map((run) => (run.id === detail.id ? mergeRunSummaryDetail(run, detail) : run)),
  )
}

export const getAverageCompletedRunMs = (runHistory: OptimizerRunSummary[]) => {
  const durations = runHistory
    .map((run) => run.execution_time_ms)
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0)
  if (durations.length === 0) return null
  return durations.reduce((total, value) => total + value, 0) / durations.length
}

export const buildQueueTimingByRunId = (
  runHistory: OptimizerRunSummary[],
  averageCompletedRunMs: number | null,
  statusClock: number,
) => {
  const ordered = [...runHistory].sort((lhs, rhs) => lhs.created_at - rhs.created_at)
  const running = ordered.find((run) => isRunningOptimizerStatus(run.status))
  const runningRemainingMs =
    (running && estimateRunningEtaMs(running, statusClock)) ?? (running ? averageCompletedRunMs : null)
  const timing = new Map<string, QueueTiming>()
  let queuedBefore = 0
  for (const run of ordered) {
    if (run.status !== 'queued') continue
    const baseMs = (runningRemainingMs ?? 0) + (averageCompletedRunMs ?? 0) * queuedBefore
    timing.set(run.id, {
      position: queuedBefore + (running ? 2 : 1),
      etaMs: runningRemainingMs != null || averageCompletedRunMs != null ? Math.max(0, baseMs) : null,
    })
    queuedBefore += 1
  }
  return timing
}
