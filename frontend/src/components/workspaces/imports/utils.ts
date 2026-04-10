import { AlertTriangle, CheckCircle2, Wrench } from 'lucide-react'
import {
  TV_COLLECTOR_API_BASE_URL,
  type StrategyCompileStatus,
  type TradingViewCollectorServiceSnapshot,
  type TradingViewCollectorSnapshot,
  type TradingViewIgnoredAttempt,
  type TradingViewImportedStrategy,
  type TradingViewRunSnapshot,
} from '../../../lib/api'

export type ImportsWorkspaceTab = 'debug' | 'collector'
export type HealthFilter = 'all' | 'needs-debug' | 'healthy' | 'pending'
export type DebugFocusFilter =
  | 'all'
  | 'parser-gap'
  | 'ir-gap'
  | 'gpu-exact-gap'
  | 'gpu-fast-gap'
  | 'golden-gap'
  | 'cpu-gpu-exact-gap'
  | 'cpu-fast-gap'
  | 'perf-gap'
  | 'ready'
export type CorpusView = 'imported' | 'ignored' | 'all'
export type CollectorScope =
  | 'everything'
  | 'strategies'
  | 'indicators'
  | 'libraries'
  | 'all-results'
export type CollectorSortMode = 'both' | 'recent' | 'default'
export type CollectorRunMode = 'continuous' | 'single'
export type CollectorServiceStatus = 'unknown' | 'connected' | 'disconnected'
export type VisibleCorpusRow =
  | { kind: 'imported'; key: string; sortTime: number; item: TradingViewImportedStrategy }
  | { kind: 'ignored'; key: string; sortTime: number; item: TradingViewIgnoredAttempt }

export type PipelineStepTone = 'pass' | 'fail' | 'pending' | 'not_run' | 'warn'

export type PipelineStepSummary = {
  tone: PipelineStepTone
  label: string
  detail?: string | null
}

export type ImportedDebugMatrix = {
  parser: PipelineStepSummary
  ir: PipelineStepSummary
  exact: PipelineStepSummary
  fast: PipelineStepSummary
  goldenCpuStatus: string
  cpuGpuExactStatus: string
  cpuGpuFastStatus: string
  perfStatus: string
}

export const IMPORT_ROW_HEIGHT = 80
export const VIRTUAL_OVERSCAN = 8

export const formatCount = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '0'
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}K`
  return String(Math.round(value))
}

export const formatDateTime = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 'n/a'
  return new Date(value).toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export const formatStageLabel = (value?: string | null) => {
  if (!value) return 'No stage'
  return value.replace(/_/g, ' ')
}

export const formatShortStatus = (value?: string | null) => {
  if (!value) return 'n/a'
  return value.replace(/_/g, ' ')
}

export const normalizeDebugCheckStatus = (value?: string | null) => {
  const normalized = value?.trim().toLowerCase()
  if (!normalized) return 'not_run'
  if (normalized === 'completed') return 'pass'
  if (normalized === 'healthy') return 'pass'
  if (normalized === 'correct') return 'pass'
  if (normalized === 'ready') return 'pass'
  if (normalized === 'success') return 'pass'
  if (normalized === 'matched') return 'pass'
  if (normalized === 'ok') return 'pass'
  if (normalized === 'failed') return 'fail'
  if (normalized === 'incorrect') return 'fail'
  if (normalized === 'mismatch') return 'fail'
  if (normalized === 'diverged') return 'fail'
  if (normalized === 'warn') return 'warn'
  if (normalized === 'warning') return 'warn'
  if (normalized === 'queued') return 'pending'
  if (normalized === 'running') return 'pending'
  if (normalized === 'pending') return 'pending'
  if (normalized === 'not_run') return 'not_run'
  return normalized
}

export const normalizeProviderMessage = (value?: string | null) => {
  if (!value) return 'n/a'
  const htmlIndex = value.search(/<!doctype|<html/i)
  const trimmed = htmlIndex >= 0 ? value.slice(0, htmlIndex) : value
  return trimmed.replace(/\s+$/g, '')
}

export const buildCollectorServiceMessage = (error?: unknown) =>
  error instanceof Error
    ? error.message
    : `Collector API unreachable at ${TV_COLLECTOR_API_BASE_URL}. Check that the service is running.`

export const isCollectorConnectivityError = (error: unknown) => {
  if (!(error instanceof Error)) return false
  const errorWithCode = error as Error & { code?: string }
  return (
    errorWithCode.code === 'COLLECTOR_API_UNREACHABLE' ||
    error.message.includes('Collector API') ||
    error.message.includes(TV_COLLECTOR_API_BASE_URL)
  )
}

export const deriveCollectorServiceStatus = (
  snapshot: TradingViewCollectorServiceSnapshot,
): CollectorServiceStatus => {
  if (snapshot.reachable) return 'connected'
  if (snapshot.state === 'starting') return 'unknown'
  return 'disconnected'
}

export const formatCollectorMode = (value: boolean) => (value ? 'continuous' : 'single sweep')

export const formatCollectorVerificationMode = (value?: boolean) =>
  value ? 'collect + verify' : 'collect only'

export const formatCollectorScope = (snapshot: TradingViewCollectorSnapshot) => {
  const enabled: string[] = []
  if (snapshot.config.include_all_results) enabled.push('all')
  if (snapshot.config.include_strategies) enabled.push('strategies')
  if (snapshot.config.include_indicators) enabled.push('indicators')
  if (snapshot.config.include_libraries) enabled.push('libraries')
  return enabled.length > 0 ? enabled.join(' + ') : 'none'
}

export const formatCollectorSort = (snapshot: TradingViewCollectorSnapshot) => {
  if (snapshot.config.include_recent_sort && snapshot.config.include_default_sort) return 'recent + default'
  if (snapshot.config.include_recent_sort) return 'recent only'
  return 'default only'
}

export const isHealthy = (item: TradingViewImportedStrategy) =>
  item.engine_last_status === 'completed' && !item.engine_debug_required

export const isPending = (item: TradingViewImportedStrategy) =>
  !item.engine_last_status || (!item.engine_debug_required && item.engine_last_status !== 'completed')

export const isActiveCompileStatus = (value?: string | null) => value === 'queued' || value === 'running'

export const isCollectorActive = (snapshot: TradingViewCollectorSnapshot | null) =>
  snapshot?.status === 'running' || snapshot?.status === 'stopping'

export const isTradingViewRunActive = (snapshot: TradingViewRunSnapshot | null) =>
  snapshot?.status === 'running' || snapshot?.status === 'stopping'

export const getHealthFilterMatch = (item: TradingViewImportedStrategy, filter: HealthFilter) => {
  if (filter === 'all') return true
  if (filter === 'needs-debug') return item.engine_debug_required
  if (filter === 'healthy') return isHealthy(item)
  return isPending(item)
}

export const getDebugFocusMatch = (
  item: TradingViewImportedStrategy,
  filter: DebugFocusFilter,
) => {
  const matrix = getImportedDebugMatrix(item)

  if (filter === 'all') return true
  switch (filter) {
    case 'parser-gap':
      return matrix.parser.tone !== 'pass'
    case 'ir-gap':
      return matrix.ir.tone !== 'pass'
    case 'gpu-exact-gap':
      return matrix.exact.tone !== 'pass'
    case 'gpu-fast-gap':
      return matrix.fast.tone !== 'pass'
    case 'golden-gap':
      return isActualDebugGap(matrix.goldenCpuStatus)
    case 'cpu-gpu-exact-gap':
      return isActualDebugGap(matrix.cpuGpuExactStatus)
    case 'cpu-fast-gap':
      return isActualDebugGap(matrix.cpuGpuFastStatus)
    case 'perf-gap':
      return isActualDebugGap(matrix.perfStatus)
    case 'ready':
      return isReadyForOneToOne(item)
    default:
      return true
  }
}

export const formatDebugCheckLabel = (value?: string | null) => {
  const status = normalizeDebugCheckStatus(value)
  if (status === 'pass') return 'aligned'
  if (status === 'fail') return 'mismatch'
  if (status === 'warn') return 'warning'
  if (status === 'pending') return 'pending'
  if (status === 'not_run') return 'not run'
  return formatShortStatus(status)
}

export const formatRuntimeMs = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 'n/a'
  if (value >= 1000) return `${(value / 1000).toFixed(2)}s`
  return `${value.toFixed(value >= 100 ? 0 : 1)}ms`
}

const compileStageRank = (value?: string | null) => {
  const stage = value?.trim().toLowerCase()
  switch (stage) {
    case 'compiling_ir':
      return 1
    case 'persisting_ir':
      return 2
    case 'checking_cuda_support':
      return 3
    case 'native_codegen':
      return 4
    case 'finalizing_artifacts':
      return 5
    case 'completed':
      return 6
    case 'queued':
    case 'pending_verification':
    case 'idle':
    default:
      return 0
  }
}

const pipelineToneLabel = (tone: PipelineStepTone) => {
  switch (tone) {
    case 'pass':
      return 'pass'
    case 'fail':
      return 'fail'
    case 'pending':
      return 'pending'
    case 'warn':
      return 'warn'
    default:
      return 'not run'
  }
}

const buildPipelineStep = (
  tone: PipelineStepTone,
  detail?: string | null,
): PipelineStepSummary => ({
  tone,
  label: pipelineToneLabel(tone),
  detail: detail ?? null,
})

const extractKernelOutcome = (
  item: TradingViewImportedStrategy,
  kernel: 'exact' | 'fast',
): string | null => {
  const combined = normalizeProviderMessage(
    item.engine_last_error ?? item.engine_last_message ?? '',
  )
  const match = combined.match(new RegExp(`${kernel}:\\s*([^|]+?)(?:\\s*\\||$)`, 'i'))
  return match?.[1]?.trim() ?? null
}

const isKernelReady = (value?: string | null) => /^ready\b/i.test(value?.trim() ?? '')

export const getPipelineSteps = (item: TradingViewImportedStrategy) => {
  const status = item.engine_last_status?.trim().toLowerCase() ?? ''
  const stage = item.engine_last_stage?.trim().toLowerCase() ?? ''
  const stageRank = compileStageRank(stage)
  const detail = normalizeProviderMessage(
    item.engine_last_error ?? item.engine_last_message ?? '',
  )
  const exactOutcome = extractKernelOutcome(item, 'exact')
  const fastOutcome = extractKernelOutcome(item, 'fast')
  const queuedOrPending =
    !status || status === 'queued' || status === 'pending' || stage === 'pending_verification'
  const running = status === 'running'
  const failed = status === 'failed'
  const completed = status === 'completed'

  const parser = (() => {
    if (queuedOrPending) return buildPipelineStep(stage === 'pending_verification' ? 'not_run' : 'pending')
    if (running) {
      if (stageRank >= 2) return buildPipelineStep('pass')
      return buildPipelineStep('pending')
    }
    if (failed) {
      if (stageRank <= 1 || /lexer error|parse error|unexpected token|unexpected character|expected /i.test(detail)) {
        return buildPipelineStep('fail', detail)
      }
      return buildPipelineStep('pass')
    }
    if (completed || stageRank >= 2) return buildPipelineStep('pass')
    return buildPipelineStep('not_run')
  })()

  const ir = (() => {
    if (queuedOrPending) return buildPipelineStep('not_run')
    if (running) {
      if (stageRank >= 3) return buildPipelineStep('pass')
      if (stage === 'persisting_ir') return buildPipelineStep('pending')
      return buildPipelineStep('not_run')
    }
    if (failed) {
      if (stage === 'persisting_ir') return buildPipelineStep('fail', detail)
      if (stageRank >= 3) return buildPipelineStep('pass')
      return buildPipelineStep('not_run')
    }
    if (completed || stageRank >= 3) return buildPipelineStep('pass')
    return buildPipelineStep('not_run')
  })()

  const exact = (() => {
    if (exactOutcome) {
      return isKernelReady(exactOutcome)
        ? buildPipelineStep('pass', exactOutcome)
        : buildPipelineStep('fail', exactOutcome)
    }
    if (queuedOrPending) return buildPipelineStep('not_run')
    if (running && stageRank >= 3) return buildPipelineStep('pending')
    if (failed && stageRank >= 4) return buildPipelineStep('fail', detail || 'native codegen failed')
    if (failed) return buildPipelineStep('not_run')
    if (completed && !item.engine_debug_required) return buildPipelineStep('pass')
    return buildPipelineStep('not_run')
  })()

  const fast = (() => {
    if (fastOutcome) {
      return isKernelReady(fastOutcome)
        ? buildPipelineStep('pass', fastOutcome)
        : buildPipelineStep('fail', fastOutcome)
    }
    if (queuedOrPending) return buildPipelineStep('not_run')
    if (running && stageRank >= 3) return buildPipelineStep('pending')
    if (failed && stageRank >= 4) return buildPipelineStep('fail', detail || 'native codegen failed')
    if (failed) return buildPipelineStep('not_run')
    if (completed && !item.engine_debug_required) return buildPipelineStep('pass')
    return buildPipelineStep('not_run')
  })()

  return { parser, ir, exact, fast }
}

export const getImportedDebugMatrix = (item: TradingViewImportedStrategy): ImportedDebugMatrix => ({
  ...getPipelineSteps(item),
  goldenCpuStatus: normalizeDebugCheckStatus(getGoldenCpuParityStatus(item)),
  cpuGpuExactStatus: normalizeDebugCheckStatus(getCpuGpuExactParityStatus(item)),
  cpuGpuFastStatus: normalizeDebugCheckStatus(getCpuGpuFastParityStatus(item)),
  perfStatus: normalizeDebugCheckStatus(item.performance_status),
})

export const isActualDebugGap = (value?: string | null) => {
  const normalized = normalizeDebugCheckStatus(value)
  return normalized !== 'pass' && normalized !== 'not_run'
}

export const isReadyForOneToOne = (item: TradingViewImportedStrategy) => {
  const matrix = getImportedDebugMatrix(item)
  return (
    !item.engine_debug_required &&
    matrix.parser.tone === 'pass' &&
    matrix.ir.tone === 'pass' &&
    (matrix.exact.tone === 'pass' || matrix.exact.tone === 'not_run') &&
    (matrix.fast.tone === 'pass' || matrix.fast.tone === 'not_run') &&
    (matrix.goldenCpuStatus === 'pass' || matrix.goldenCpuStatus === 'not_run') &&
    (matrix.cpuGpuExactStatus === 'pass' || matrix.cpuGpuExactStatus === 'not_run') &&
    (matrix.cpuGpuFastStatus === 'pass' || matrix.cpuGpuFastStatus === 'not_run') &&
    (matrix.perfStatus === 'pass' || matrix.perfStatus === 'not_run')
  )
}

export const getPipelineToneClassName = (tone: PipelineStepTone) => {
  switch (tone) {
    case 'pass':
      return 'border-[hsl(var(--tv-green)/0.24)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]'
    case 'fail':
      return 'border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.1)] text-destructive'
    case 'pending':
      return 'border-[hsl(var(--tv-amber)/0.28)] bg-[hsl(var(--tv-amber)/0.1)] text-[hsl(var(--tv-amber))]'
    case 'warn':
      return 'border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--primary)/0.1)] text-[hsl(var(--primary))]'
    default:
      return 'border-border/70 bg-[hsl(var(--surface-soft)/0.45)] text-muted-foreground'
  }
}

export const getRowToneClassName = (item: TradingViewImportedStrategy) => {
  const matrix = getImportedDebugMatrix(item)
  if (matrix.parser.tone === 'fail' || matrix.ir.tone === 'fail') {
    return 'border-[hsl(var(--tv-red)/0.28)] bg-[linear-gradient(90deg,hsl(var(--tv-red)/0.08),hsl(var(--surface-soft)/0.28)_24%)]'
  }
  if (
    matrix.exact.tone === 'fail' ||
    matrix.fast.tone === 'fail' ||
    isActualDebugGap(matrix.goldenCpuStatus) ||
    isActualDebugGap(matrix.cpuGpuExactStatus) ||
    isActualDebugGap(matrix.cpuGpuFastStatus)
  ) {
    return 'border-[hsl(var(--tv-amber)/0.26)] bg-[linear-gradient(90deg,hsl(var(--tv-amber)/0.08),hsl(var(--surface-soft)/0.28)_24%)]'
  }
  if (isActualDebugGap(matrix.perfStatus) || item.engine_debug_required) {
    return 'border-[hsl(var(--primary)/0.24)] bg-[linear-gradient(90deg,hsl(var(--primary)/0.08),hsl(var(--surface-soft)/0.28)_24%)]'
  }
  if (isPending(item)) {
    return 'border-border/70 bg-[hsl(var(--surface-soft)/0.28)]'
  }
  return 'border-[hsl(var(--tv-green)/0.22)] bg-[linear-gradient(90deg,hsl(var(--tv-green)/0.08),hsl(var(--surface-soft)/0.28)_24%)]'
}

export const getImportedDebugNote = (item: TradingViewImportedStrategy) =>
  normalizeProviderMessage(
    item.engine_last_error ??
      item.engine_last_message ??
      item.cpu_gpu_fast_parity_message ??
      item.cpu_gpu_exact_parity_message ??
      item.cpu_gpu_parity_message ??
      item.tv_parity_message ??
      item.performance_message ??
      item.description ??
      'No debug notes yet.',
  )

export const getGoldenCpuParityStatus = (item: TradingViewImportedStrategy) =>
  item.tv_parity_status

export const getGoldenCpuParityDetail = (item: TradingViewImportedStrategy) =>
  item.tv_parity_message ?? item.tv_parity_summary ?? item.tv_parity_target ?? null

export const getCpuGpuExactParityStatus = (item: TradingViewImportedStrategy) =>
  item.cpu_gpu_exact_parity_status ?? item.cpu_gpu_parity_status

export const getCpuGpuExactParityDetail = (item: TradingViewImportedStrategy) =>
  item.cpu_gpu_exact_parity_message ??
  item.cpu_gpu_exact_parity_summary ??
  item.cpu_gpu_parity_message ??
  item.cpu_gpu_parity_summary ??
  null

export const getCpuGpuFastParityStatus = (item: TradingViewImportedStrategy) =>
  item.cpu_gpu_fast_parity_status

export const getCpuGpuFastParityDetail = (item: TradingViewImportedStrategy) =>
  item.cpu_gpu_fast_parity_message ?? item.cpu_gpu_fast_parity_summary ?? null

export const statusBadge = (item: TradingViewImportedStrategy) => {
  if (item.engine_debug_required) {
    return {
      label: 'Incorrect',
      className:
        'border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] text-destructive',
      icon: Wrench,
    }
  }
  if (isHealthy(item)) {
    return {
      label: 'Correct',
      className:
        'border-[hsl(var(--tv-green)/0.26)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]',
      icon: CheckCircle2,
    }
  }
  return {
    label: 'Pending',
    className:
      'border-[hsl(var(--tv-amber)/0.28)] bg-[hsl(var(--tv-amber)/0.1)] text-[hsl(var(--tv-amber))]',
    icon: AlertTriangle,
  }
}

export const collectorBadge = (snapshot: TradingViewCollectorSnapshot | null) => {
  switch (snapshot?.status) {
    case 'running':
      return {
        label: 'Running',
        className:
          'border-[hsl(var(--primary)/0.3)] bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]',
      }
    case 'stopping':
      return {
        label: 'Stopping',
        className:
          'border-[hsl(var(--tv-amber)/0.3)] bg-[hsl(var(--tv-amber)/0.1)] text-[hsl(var(--tv-amber))]',
      }
    case 'failed':
      return {
        label: 'Failed',
        className:
          'border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] text-destructive',
      }
    case 'completed':
      return {
        label: 'Completed',
        className:
          'border-[hsl(var(--tv-green)/0.26)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]',
      }
    case 'stopped':
      return {
        label: 'Paused',
        className:
          'border-border/70 bg-[hsl(var(--surface-soft)/0.42)] text-muted-foreground',
      }
    default:
      return {
        label: 'Idle',
        className:
          'border-border/70 bg-[hsl(var(--surface-soft)/0.42)] text-muted-foreground',
      }
  }
}

export const collectorServiceBadge = (status: CollectorServiceStatus, pinging: boolean) => {
  if (pinging) {
    return {
      label: 'Checking daemon',
      className:
        'border-[hsl(var(--primary)/0.3)] bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]',
    }
  }
  if (status === 'connected') {
    return {
      label: 'Daemon online',
      className:
        'border-[hsl(var(--tv-green)/0.26)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]',
    }
  }
  if (status === 'disconnected') {
    return {
      label: 'Daemon offline',
      className:
        'border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] text-destructive',
    }
  }
  return {
    label: 'Daemon unknown',
    className: 'border-border/70 bg-[hsl(var(--surface-soft)/0.42)] text-muted-foreground',
  }
}

export const tradingViewRunBadge = (snapshot: TradingViewRunSnapshot | null) => {
  switch (snapshot?.status) {
    case 'running':
      return {
        label: 'Running',
        className:
          'border-[hsl(var(--primary)/0.3)] bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]',
      }
    case 'stopping':
      return {
        label: 'Stopping',
        className:
          'border-[hsl(var(--tv-amber)/0.3)] bg-[hsl(var(--tv-amber)/0.1)] text-[hsl(var(--tv-amber))]',
      }
    case 'failed':
      return {
        label: 'Failed',
        className:
          'border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] text-destructive',
      }
    case 'completed':
      return {
        label: 'Completed',
        className:
          'border-[hsl(var(--tv-green)/0.26)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]',
      }
    case 'stopped':
      return {
        label: 'Stopped',
        className:
          'border-border/70 bg-[hsl(var(--surface-soft)/0.42)] text-muted-foreground',
      }
    default:
      return {
        label: 'Idle',
        className:
          'border-border/70 bg-[hsl(var(--surface-soft)/0.42)] text-muted-foreground',
      }
  }
}

const itemSortRank = (item: TradingViewImportedStrategy) => {
  const matrix = getImportedDebugMatrix(item)
  if (matrix.parser.tone === 'fail') return 0
  if (matrix.ir.tone === 'fail') return 1
  if (matrix.exact.tone === 'fail') return 2
  if (matrix.fast.tone === 'fail') return 3
  if (isActualDebugGap(matrix.goldenCpuStatus)) return 4
  if (isActualDebugGap(matrix.cpuGpuExactStatus)) return 5
  if (isActualDebugGap(matrix.cpuGpuFastStatus)) return 6
  if (isActualDebugGap(matrix.perfStatus)) return 7
  if (item.engine_debug_required) return 8
  if (isPending(item)) return 9
  return 10
}

export const compareImports = (left: TradingViewImportedStrategy, right: TradingViewImportedStrategy) => {
  const rankDelta = itemSortRank(left) - itemSortRank(right)
  if (rankDelta !== 0) return rankDelta

  const leftTime =
    left.engine_last_failure_at ??
    left.metadata_updated_at ??
    left.source_updated_at ??
    left.source_created_at ??
    0
  const rightTime =
    right.engine_last_failure_at ??
    right.metadata_updated_at ??
    right.source_updated_at ??
    right.source_created_at ??
    0

  return rightTime - leftTime
}

export const mergeCompileStatusIntoImport = (
  item: TradingViewImportedStrategy,
  status: StrategyCompileStatus,
): TradingViewImportedStrategy => {
  if (item.strategy_id !== status.strategy_id) return item
  const failed = status.status === 'failed'
  return {
    ...item,
    engine_last_status: status.status,
    engine_last_stage: status.stage,
    engine_last_message: status.message ?? item.engine_last_message,
    engine_last_error: failed ? status.error ?? status.message ?? null : null,
    engine_last_failure_at: failed ? status.updated_at : null,
    engine_debug_required: failed,
  }
}

export const upsertImportedStrategy = (
  current: TradingViewImportedStrategy[],
  incoming: TradingViewImportedStrategy,
) => {
  const index = current.findIndex((item) => item.strategy_id === incoming.strategy_id)
  if (index === -1) {
    return [incoming, ...current]
  }
  const next = [...current]
  next[index] = incoming
  return next
}

export const upsertIgnoredAttempt = (
  current: TradingViewIgnoredAttempt[],
  incoming: TradingViewIgnoredAttempt,
) => {
  const index = current.findIndex((item) => item.external_id === incoming.external_id)
  if (index === -1) {
    return [incoming, ...current]
  }
  const next = [...current]
  next[index] = incoming
  return next
}

export const compareIgnoredAttempts = (
  left: TradingViewIgnoredAttempt,
  right: TradingViewIgnoredAttempt,
) => right.last_seen_at - left.last_seen_at
