import type { TradingViewImportedScript } from '../../../lib/api'
import {
  normalizeDebugCheckStatus,
  normalizeProviderMessage,
} from './formatters'
import type {
  DebugFocusFilter,
  HealthFilter,
  ImportedDebugMatrix,
  PipelineStepSummary,
  PipelineStepTone,
} from './types'

export const isHealthy = (item: TradingViewImportedScript) =>
  item.engine_last_status === 'completed' && !item.engine_debug_required

export const isMissingLibrarySource = (item: TradingViewImportedScript) =>
  item.engine_last_status === 'failed' &&
  /Library source not found/i.test(
    normalizeProviderMessage(item.engine_last_error ?? item.engine_last_message ?? ''),
  )

export const isPending = (item: TradingViewImportedScript) =>
  !isMissingLibrarySource(item) &&
  (!item.engine_last_status || (!item.engine_debug_required && item.engine_last_status !== 'completed'))

export const getHealthFilterMatch = (item: TradingViewImportedScript, filter: HealthFilter) => {
  if (filter === 'all') return true
  if (filter === 'needs-debug') return item.engine_debug_required
  if (filter === 'healthy') return isHealthy(item)
  return isPending(item)
}

export const getDebugFocusMatch = (
  item: TradingViewImportedScript,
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
    case 'xlsx-gap':
      return isActualDebugGap(matrix.xlsxStatus)
    case 'logs-gap':
      return isActualDebugGap(matrix.logsStatus)
    case 'table-gap':
      return isActualDebugGap(matrix.tableStatus)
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
  item: TradingViewImportedScript,
  kernel: 'exact' | 'fast',
): string | null => {
  const combined = normalizeProviderMessage(
    item.engine_last_error ?? item.engine_last_message ?? '',
  )
  const match = combined.match(new RegExp(`${kernel}:\\s*([^|]+?)(?:\\s*\\||$)`, 'i'))
  return match?.[1]?.trim() ?? null
}

const isKernelReady = (value?: string | null) => /^ready\b/i.test(value?.trim() ?? '')

export const getPipelineSteps = (item: TradingViewImportedScript) => {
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
      if (isMissingLibrarySource(item)) return buildPipelineStep('warn', detail)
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

export const getImportedDebugMatrix = (item: TradingViewImportedScript): ImportedDebugMatrix => ({
  ...getPipelineSteps(item),
  goldenCpuStatus: normalizeDebugCheckStatus(getGoldenCpuParityStatus(item)),
  xlsxStatus: normalizeDebugCheckStatus(getXlsxParityStatus(item)),
  logsStatus: normalizeDebugCheckStatus(getLogsParityStatus(item)),
  tableStatus: normalizeDebugCheckStatus(getTableParityStatus(item)),
  cpuGpuExactStatus: normalizeDebugCheckStatus(getCpuGpuExactParityStatus(item)),
  cpuGpuFastStatus: normalizeDebugCheckStatus(getCpuGpuFastParityStatus(item)),
  perfStatus: normalizeDebugCheckStatus(item.performance_status),
})

export const isActualDebugGap = (value?: string | null) => {
  const normalized = normalizeDebugCheckStatus(value)
  return normalized !== 'pass' && normalized !== 'not_run' && normalized !== 'not_comparable'
}

export const isReadyForOneToOne = (item: TradingViewImportedScript) => {
  const matrix = getImportedDebugMatrix(item)
  return (
    !item.engine_debug_required &&
    matrix.parser.tone === 'pass' &&
    matrix.ir.tone === 'pass' &&
    (matrix.exact.tone === 'pass' || matrix.exact.tone === 'not_run') &&
    (matrix.fast.tone === 'pass' || matrix.fast.tone === 'not_run') &&
    (matrix.goldenCpuStatus === 'pass' || matrix.goldenCpuStatus === 'not_run') &&
    (matrix.xlsxStatus === 'pass' || matrix.xlsxStatus === 'not_run') &&
    (matrix.logsStatus === 'pass' || matrix.logsStatus === 'not_run') &&
    (matrix.tableStatus === 'pass' || matrix.tableStatus === 'not_run') &&
    (matrix.cpuGpuExactStatus === 'pass' || matrix.cpuGpuExactStatus === 'not_run') &&
    (matrix.cpuGpuFastStatus === 'pass' ||
      matrix.cpuGpuFastStatus === 'not_run' ||
      matrix.cpuGpuFastStatus === 'not_comparable') &&
    (matrix.perfStatus === 'pass' ||
      matrix.perfStatus === 'warn' ||
      matrix.perfStatus === 'not_run' ||
      matrix.perfStatus === 'not_comparable')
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

export const getRowToneClassName = (item: TradingViewImportedScript) => {
  const matrix = getImportedDebugMatrix(item)
  if (matrix.parser.tone === 'fail' || matrix.ir.tone === 'fail') {
    return 'border-[hsl(var(--tv-red)/0.28)] bg-[linear-gradient(90deg,hsl(var(--tv-red)/0.08),hsl(var(--surface-soft)/0.28)_24%)]'
  }
  if (isMissingLibrarySource(item)) {
    return 'border-[hsl(var(--primary)/0.24)] bg-[linear-gradient(90deg,hsl(var(--primary)/0.08),hsl(var(--surface-soft)/0.28)_24%)]'
  }
  if (
    matrix.exact.tone === 'fail' ||
    matrix.fast.tone === 'fail' ||
    isActualDebugGap(matrix.goldenCpuStatus) ||
    isActualDebugGap(matrix.xlsxStatus) ||
    isActualDebugGap(matrix.logsStatus) ||
    isActualDebugGap(matrix.tableStatus) ||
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

export const getImportedDebugNote = (item: TradingViewImportedScript) =>
  normalizeProviderMessage(
    item.engine_last_error ??
      item.engine_last_message ??
      item.cpu_gpu_fast_parity_message ??
      item.cpu_gpu_exact_parity_message ??
      item.cpu_gpu_parity_message ??
      item.logs_parity_message ??
      item.table_parity_message ??
      item.xlsx_parity_message ??
      item.tv_parity_message ??
      item.tv_golden_reason ??
      item.tv_golden_runtime_message ??
      item.tv_golden_runtime_message_code ??
      item.performance_message ??
      item.description ??
      'No debug notes yet.',
  )

export const getGoldenCpuParityStatus = (item: TradingViewImportedScript) =>
  item.tv_parity_status

export const getGoldenCpuParityDetail = (item: TradingViewImportedScript) =>
  item.tv_parity_message ?? item.tv_parity_summary ?? item.tv_parity_target ?? null

export const getXlsxParityStatus = (item: TradingViewImportedScript) =>
  item.xlsx_parity_status

export const getXlsxParityDetail = (item: TradingViewImportedScript) =>
  item.xlsx_parity_message ?? item.xlsx_parity_summary ?? item.xlsx_parity_target ?? null

export const getLogsParityStatus = (item: TradingViewImportedScript) =>
  item.logs_parity_status

export const getLogsParityDetail = (item: TradingViewImportedScript) =>
  item.logs_parity_message ?? item.logs_parity_summary ?? item.logs_parity_target ?? null

export const getTableParityStatus = (item: TradingViewImportedScript) =>
  item.table_parity_status

export const getTableParityDetail = (item: TradingViewImportedScript) =>
  item.table_parity_message ?? item.table_parity_summary ?? item.table_parity_target ?? null

export const getCpuGpuExactParityStatus = (item: TradingViewImportedScript) =>
  item.cpu_gpu_exact_parity_status ?? item.cpu_gpu_parity_status

export const getCpuGpuExactParityDetail = (item: TradingViewImportedScript) =>
  item.cpu_gpu_exact_parity_message ??
  item.cpu_gpu_exact_parity_summary ??
  item.cpu_gpu_parity_message ??
  item.cpu_gpu_parity_summary ??
  null

export const getCpuGpuFastParityStatus = (item: TradingViewImportedScript) =>
  item.cpu_gpu_fast_parity_status

export const getCpuGpuFastParityDetail = (item: TradingViewImportedScript) =>
  item.cpu_gpu_fast_parity_message ?? item.cpu_gpu_fast_parity_summary ?? null

const itemSortRank = (item: TradingViewImportedScript) => {
  const matrix = getImportedDebugMatrix(item)
  if (matrix.parser.tone === 'fail') return 0
  if (matrix.ir.tone === 'fail') return 1
  if (matrix.exact.tone === 'fail') return 2
  if (matrix.fast.tone === 'fail') return 3
  if (isActualDebugGap(matrix.goldenCpuStatus)) return 4
  if (isActualDebugGap(matrix.xlsxStatus)) return 5
  if (isActualDebugGap(matrix.logsStatus)) return 6
  if (isActualDebugGap(matrix.tableStatus)) return 7
  if (isActualDebugGap(matrix.cpuGpuExactStatus)) return 8
  if (isActualDebugGap(matrix.cpuGpuFastStatus)) return 9
  if (isActualDebugGap(matrix.perfStatus)) return 10
  if (item.engine_debug_required) return 11
  if (isMissingLibrarySource(item)) return 12
  if (isPending(item)) return 13
  return 14
}

export const compareImports = (left: TradingViewImportedScript, right: TradingViewImportedScript) => {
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
