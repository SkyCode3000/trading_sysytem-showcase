import type {
  GridOptimizeRequest,
  OptimizerAdaptiveQualityPolicy,
  OptimizerExecutionMode,
  OptimizerRelativeRange,
  OptimizerRunResponse,
  OptimizerRunSummary,
  ScriptCompileStatus,
} from '../../lib/api'
import type {
  GpuModeStatus,
  OptimizerPreparedOverrides,
  OptimizerSpaceEstimate,
} from './types'
import type { TranslationKey } from '../../i18n'
import {
  buildGpuModeStatus,
  formatPresetCount,
  parseDateInput,
} from './utils'

type ScriptSelection = {
  id: string
  name: string
}

type OptimizerTranslate = (key: TranslationKey, values?: Record<string, string | number>) => string

export const resolveControllerGpuModeStatus = ({
  selectedScript,
  isScriptCompileLoading,
  scriptCompileStatus,
  scriptCompileError,
  t,
}: {
  selectedScript: ScriptSelection | null
  isScriptCompileLoading: boolean
  scriptCompileStatus: ScriptCompileStatus | null
  scriptCompileError: string | null
  t: OptimizerTranslate
}): GpuModeStatus => {
  if (!selectedScript) {
    return {
      disabled: true,
      summary: t('scan.gpu.selectScriptSummary'),
      details: [t('scan.gpu.selectScriptDetails')],
    }
  }
  if (isScriptCompileLoading && !scriptCompileStatus) {
    return {
      disabled: true,
      summary: t('scan.gpu.loadingCompileSummary'),
      details: [t('scan.gpu.loadingCompileDetails')],
    }
  }
  if (scriptCompileError) {
    return {
      disabled: true,
      summary: t('scan.gpu.compileFailed'),
      details: [scriptCompileError],
    }
  }
  if (!scriptCompileStatus || scriptCompileStatus.status === 'not_started') {
    return {
      disabled: true,
      summary: t('scan.gpu.notPreparedSummary'),
      details: [t('scan.gpu.notPreparedDetails')],
    }
  }
  if (scriptCompileStatus.status === 'queued' || scriptCompileStatus.status === 'running') {
    return {
      disabled: true,
      summary: t('scan.gpu.prepInProgress', { stage: scriptCompileStatus.stage }),
      details: [
        scriptCompileStatus.message ?? t('scan.gpu.prepInProgressDetails'),
      ],
    }
  }
  if (scriptCompileStatus.cuda_ready) {
    return {
      disabled: false,
      summary: t('scan.gpu.readySummary'),
      details: [t('scan.gpu.readyDetails')],
    }
  }
  return buildGpuModeStatus(
    scriptCompileStatus.cuda_reason ??
      scriptCompileStatus.error ??
      t('scan.gpu.notReadyFallback'),
    t,
  )
}

export const buildOptimizerSizeError = (estimate: OptimizerSpaceEstimate, t: OptimizerTranslate) => {
  const topContributors = estimate.topDimensions
    .map((item) => `${item.id}=${formatPresetCount(item.count)}`)
    .join(', ')

  return t('scan.validation.tooLarge', {
    combinations: formatPresetCount(estimate.inputCombinations),
    slots: formatPresetCount(estimate.marketSlots),
    total: formatPresetCount(estimate.totalConfigs),
    contributors: topContributors,
  })
}

export const validateGridOptimizerRunStart = ({
  selectedScript,
  selectedSymbols,
  selectedTimeframes,
  preparedOptimizerOverrides,
  optimizerSpaceEstimate,
  t,
}: {
  selectedScript: ScriptSelection | null
  selectedSymbols: string[]
  selectedTimeframes: string[]
  preparedOptimizerOverrides: OptimizerPreparedOverrides
  optimizerSpaceEstimate: OptimizerSpaceEstimate
  t: OptimizerTranslate
}) => {
  if (!selectedScript) {
    return t('scan.validation.runSelectScript')
  }
  if (selectedSymbols.length === 0 || selectedTimeframes.length === 0) {
    return t('scan.validation.selectScope')
  }
  if (preparedOptimizerOverrides.invalidReasons.length > 0) {
    return preparedOptimizerOverrides.invalidReasons.join(' ')
  }
  if (preparedOptimizerOverrides.enabled.length === 0) {
    return t('scan.validation.enableParam')
  }
  if (optimizerSpaceEstimate.exceedsBackendLimit) {
    return buildOptimizerSizeError(optimizerSpaceEstimate, t)
  }
  return null
}

export const DEFAULT_INTERACTIVE_SCAN_LOOKBACK: OptimizerRelativeRange = {
  amount: 1,
  unit: 'week',
}

export const buildGridOptimizerRunRequest = ({
  selectedScript,
  code,
  selectedSymbols,
  selectedTimeframes,
  rangeFrom,
  rangeTo,
  preparedOptimizerOverrides,
  topK,
  sortBy,
  adaptiveQuality,
  execMode,
  execModes,
}: {
  selectedScript: ScriptSelection
  code: string
  selectedSymbols: string[]
  selectedTimeframes: string[]
  rangeFrom: string
  rangeTo: string
  preparedOptimizerOverrides: OptimizerPreparedOverrides
  topK: number
  sortBy: string
  adaptiveQuality: OptimizerAdaptiveQualityPolicy
  execMode: OptimizerExecutionMode
  execModes: Array<{ value: OptimizerExecutionMode; disabled?: boolean }>
}): GridOptimizeRequest => {
  const from = parseDateInput(rangeFrom)
  const to = parseDateInput(rangeTo)
  const range = from && to ? { from, to } : undefined
  const effectiveExecMode = execModes.find((mode) => mode.value === execMode)?.disabled ? 'cpu' : execMode
  const lookback = range ? undefined : DEFAULT_INTERACTIVE_SCAN_LOOKBACK

  const request: GridOptimizeRequest = {
    script_id: selectedScript.id,
    code,
    symbols: selectedSymbols,
    timeframes: selectedTimeframes,
    range,
    lookback,
    param_overrides: preparedOptimizerOverrides.overrides,
    top_k: topK,
    sort_by: sortBy,
    execution_mode: effectiveExecMode,
  }
  if (effectiveExecMode === 'cpu_adaptive' && adaptiveQuality !== 'off') {
    request.adaptive_quality = adaptiveQuality
  }
  return request
}

export const buildOptimizerRunHistorySummary = ({
  response,
  selectedScript,
  request,
  enabledParamCount,
}: {
  response: OptimizerRunResponse
  selectedScript: ScriptSelection
  request: GridOptimizeRequest
  enabledParamCount: number
}): OptimizerRunSummary => ({
  id: response.run_id,
  name: selectedScript.name,
  trigger_source: 'manual',
  schedule_id: null,
  status: response.status,
  request_summary: {
    symbols: request.symbols,
    timeframes: request.timeframes,
    range: request.range ?? null,
    lookback: request.lookback ?? null,
    execution_mode: request.execution_mode ?? 'cpu',
    sort_by: request.sort_by ?? '',
    top_k: request.top_k ?? 0,
    param_count: enabledParamCount,
  },
  result_summary: null,
  error: null,
  queue_position: null,
  eta_ms: null,
  created_at: Date.now(),
  queued_at: response.queued_at,
  total_configs: null,
  processed_configs: 0,
  progress: 0,
  execution_time_ms: null,
  started_at: null,
  finished_at: null,
})
