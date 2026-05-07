import type { StrategyControlSnapshot } from '../../../lib/api'

export const ACTIVE_SCAN_STATUSES = new Set(['pending', 'queued', 'running', 'canceling'])
export const ACTIVE_RUN_PROGRESS_CAP = 0.96

export type OptimizerProgressLike = {
  id?: string
  run_id?: string
  status?: string | null
  stage?: string | null
  stage_progress?: number | null
  stage_current?: number | null
  stage_total?: number | null
  message?: string | null
  queue_position?: number | null
  eta_ms?: number | null
  total_configs?: number | null
  processed_configs?: number | null
  progress?: number | null
  request_summary?: {
    symbols?: string[]
    timeframes?: string[]
    execution_mode?: string
    param_count?: number
  } | null
  request?: {
    symbols?: string[]
    timeframes?: string[]
    execution_mode?: string
    param_count?: number
  } | null
}

export const normalizeProgress = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(1, value > 1 ? value / 100 : value))
    : null

export const progressPct = (value?: number | null) => {
  const normalized = normalizeProgress(value)
  return normalized === null ? null : Math.round(normalized * 100)
}

export const formatCount = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value)
    ? new Intl.NumberFormat('en-US').format(Math.floor(value))
    : null

const formatDurationMs = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null
  const totalSeconds = Math.max(1, Math.round(value / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) return `${hours}h ${minutes}m`
  if (minutes > 0) return `${minutes}m ${seconds}s`
  return `${seconds}s`
}

const titleCase = (value?: string | null) => {
  if (!value) return null
  return value
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (match) => match.toUpperCase())
}

export const runProgressValue = (run?: OptimizerProgressLike | null) => {
  const direct = normalizeProgress(run?.progress)
  if (direct !== null) return direct
  if (
    typeof run?.processed_configs === 'number' &&
    typeof run.total_configs === 'number' &&
    run.total_configs > 0
  ) {
    return Math.max(0, Math.min(1, run.processed_configs / run.total_configs))
  }
  return null
}

export const smartRunProgressFromOptimizer = (
  run?: OptimizerProgressLike | null,
  fallback = 0.58,
) => {
  const progress = runProgressValue(run)
  if (progress === null) return fallback
  return Math.min(ACTIVE_RUN_PROGRESS_CAP, 0.55 + progress * 0.38)
}

export const optimizerRunLabel = (run?: OptimizerProgressLike | null) => {
  const mode = run?.request_summary?.execution_mode ?? run?.request?.execution_mode
  if (mode === 'cpu_exact' || mode === 'gpu_exact') return 'Exact verify'
  if (mode === 'cpu_adaptive') return 'Adaptive scan'
  if (mode) return titleCase(mode) ?? 'Smart scan'
  return 'Smart scan'
}

export const optimizerRunMessage = (run: OptimizerProgressLike) => {
  if (run.message) return run.message
  if (run.status === 'queued') {
    return typeof run.queue_position === 'number'
      ? `Waiting in optimizer queue #${run.queue_position}...`
      : 'Waiting in optimizer queue...'
  }
  const stage = titleCase(run.stage)
  if (run.status === 'running' && stage) return `${stage}...`
  const pct = progressPct(runProgressValue(run))
  return `Optimizer ${run.status ?? 'running'}${pct === null ? '' : ` ${pct}%`}`
}

export const optimizerRunDetail = (run: OptimizerProgressLike) => {
  const configs =
    typeof run.processed_configs === 'number' && typeof run.total_configs === 'number'
      ? `configs ${formatCount(run.processed_configs)}/${formatCount(run.total_configs)}`
      : typeof run.total_configs === 'number'
        ? `configs ${formatCount(run.total_configs)}`
        : null
  const stageItems =
    typeof run.stage_current === 'number' &&
    typeof run.stage_total === 'number' &&
    run.stage_total > 0
      ? `stage ${formatCount(run.stage_current)}/${formatCount(run.stage_total)}`
      : titleCase(run.stage)
        ? `stage ${titleCase(run.stage)}`
        : null
  const request = run.request_summary ?? run.request
  const scope =
    request && request.symbols && request.timeframes
      ? `${request.symbols.join(', ')} / ${request.timeframes.join(', ')}`
      : null
  const grid =
    request && typeof request.param_count === 'number'
      ? `auto grid ${request.param_count} params`
      : null
  const eta = formatDurationMs(run.eta_ms)
  const queue = typeof run.queue_position === 'number' ? `queue #${run.queue_position}` : null
  const runId = run.id ?? run.run_id
  return [
    request?.execution_mode ?? null,
    scope,
    grid,
    configs,
    stageItems,
    eta ? `eta ${eta}` : null,
    queue,
    runId ? `run ${runId.slice(0, 8)}` : null,
  ]
    .filter(Boolean)
    .join(' / ')
}

export const optimizerProgressFromSnapshot = (
  run?: StrategyControlSnapshot['latest_optimizer_run'],
) => runProgressValue(run)

export const progressDetailParts = (
  smartRun?: {
    detail?: string
  },
  latestRun?: StrategyControlSnapshot['latest_optimizer_run'],
) => {
  const parts =
    smartRun?.detail
      ?.split('/')
      .map((part) => part.trim())
      .filter(Boolean) ?? []
  if (parts.length > 0) return parts.slice(0, 8)

  const request = latestRun?.request
  return [
    request?.execution_mode,
    request && request.symbols.length > 0 && request.timeframes.length > 0
      ? `${request.symbols.join(', ')} / ${request.timeframes.join(', ')}`
      : null,
    typeof request?.param_count === 'number' ? `auto grid ${request.param_count} params` : null,
    typeof latestRun?.processed_configs === 'number' &&
    typeof latestRun.total_configs === 'number'
      ? `configs ${formatCount(latestRun.processed_configs)}/${formatCount(latestRun.total_configs)}`
      : typeof latestRun?.total_configs === 'number'
        ? `configs ${formatCount(latestRun.total_configs)}`
        : null,
    latestRun?.id ? `run ${latestRun.id.slice(0, 8)}` : null,
  ].filter((part): part is string => Boolean(part))
}
