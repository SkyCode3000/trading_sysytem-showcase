import type { OptimizerRunSummary } from '../../lib/api'

export const ACTIVE_RUN_PIPELINE_STAGES = [
  {
    keys: ['compiling_script', 'building_parameter_grid'],
    label: 'Preparation',
    detail: 'Script pipeline, input schema, and grid plan.',
    weight: 10,
  },
  {
    keys: ['loading_market_data'],
    label: 'Market data',
    detail: 'Symbol/timeframe windows and candles.',
    weight: 16,
  },
  {
    keys: ['warming_up_gpu'],
    label: 'Engine warmup',
    detail: 'Buffers, kernels, and execution layout.',
    weight: 8,
  },
  {
    keys: ['gpu_scanning', 'cpu_scanning', 'cpu_adaptive_scanning'],
    label: 'Parameter search',
    detail: 'Batch evaluation and shortlist collection.',
    weight: 54,
  },
  {
    keys: ['reranking_shortlist', 'finalizing_results'],
    label: 'Verification',
    detail: 'Replay, ranking, and bot-readiness checks.',
    weight: 12,
  },
] as const

export const ACTIVE_RUN_SCAN_STAGES = new Set(['gpu_scanning', 'cpu_scanning', 'cpu_adaptive_scanning'])

export const clampRunPercent = (value: number | null | undefined) => {
  if (value == null || !Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, value * 100))
}

export const formatActiveRunExecutionMode = (mode?: string | null) => {
  switch (mode) {
    case 'gpu_fast':
      return 'GPU Fast'
    case 'gpu_exact':
      return 'GPU Exact'
    case 'cpu_adaptive':
      return 'CPU Adaptive'
    case 'cpu':
      return 'CPU Exact'
    default:
      return mode ?? '--'
  }
}

export const resolveActiveRunStageIndex = (run: OptimizerRunSummary) => {
  if (
    typeof run.stage_current === 'number' &&
    Number.isFinite(run.stage_current) &&
    run.stage_current > 0
  ) {
    return Math.max(0, Math.min(ACTIVE_RUN_PIPELINE_STAGES.length - 1, Math.floor(run.stage_current) - 1))
  }
  const stage = run.stage ?? ''
  const index = ACTIVE_RUN_PIPELINE_STAGES.findIndex((item) =>
    (item.keys as readonly string[]).includes(stage),
  )
  return index >= 0 ? index : 0
}

export const formatActiveRunStageOrdinal = (run: OptimizerRunSummary) => {
  if (
    typeof run.stage_current !== 'number' ||
    typeof run.stage_total !== 'number' ||
    !Number.isFinite(run.stage_current) ||
    !Number.isFinite(run.stage_total)
  ) {
    return ''
  }
  return ` / ${Math.floor(run.stage_current)}/${Math.floor(run.stage_total)}`
}

export const resolveActiveRunRuntimeMs = (run: OptimizerRunSummary, statusClock: number) => {
  if (run.execution_time_ms != null) return run.execution_time_ms
  if (run.started_at) return Math.max(0, statusClock - run.started_at)
  if (run.queued_at) return Math.max(0, statusClock - run.queued_at)
  return null
}
