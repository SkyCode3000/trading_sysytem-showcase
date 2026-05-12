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
import {
  buildGpuModeStatus,
  formatPresetCount,
  parseDateInput,
} from './utils'

type ScriptSelection = {
  id: string
  name: string
}

export const resolveControllerGpuModeStatus = ({
  selectedScript,
  isScriptCompileLoading,
  scriptCompileStatus,
  scriptCompileError,
}: {
  selectedScript: ScriptSelection | null
  isScriptCompileLoading: boolean
  scriptCompileStatus: ScriptCompileStatus | null
  scriptCompileError: string | null
}): GpuModeStatus => {
  if (!selectedScript) {
    return {
      disabled: true,
      summary: 'Select a saved script to prepare CUDA',
      details: ['GPU optimization is available only for saved scripts with a completed background compile pipeline.'],
    }
  }
  if (isScriptCompileLoading && !scriptCompileStatus) {
    return {
      disabled: true,
      summary: 'Loading compile status...',
      details: ['The frontend is waiting for the backend compile pipeline state for the selected script.'],
    }
  }
  if (scriptCompileError) {
    return {
      disabled: true,
      summary: 'Compile status request failed',
      details: [scriptCompileError],
    }
  }
  if (!scriptCompileStatus || scriptCompileStatus.status === 'not_started') {
    return {
      disabled: true,
      summary: 'CUDA kernel has not been prepared yet',
      details: ['The saved script has not finished the background compile pipeline yet.'],
    }
  }
  if (scriptCompileStatus.status === 'queued' || scriptCompileStatus.status === 'running') {
    return {
      disabled: true,
      summary: `CUDA preparation in progress: ${scriptCompileStatus.stage}`,
      details: [
        scriptCompileStatus.message ?? 'The backend is still compiling IR and building CUDA kernels for this script.',
      ],
    }
  }
  if (scriptCompileStatus.cuda_ready) {
    return {
      disabled: false,
      summary: 'CUDA kernel is ready for optimizer runs',
      details: ['The backend finished the compile pipeline and exported CUDA kernels for this script version.'],
    }
  }
  return buildGpuModeStatus(
    scriptCompileStatus.cuda_reason ??
      scriptCompileStatus.error ??
      'CUDA kernel is not ready for this script version'
  )
}

export const buildOptimizerSizeError = (estimate: OptimizerSpaceEstimate) => {
  const topContributors = estimate.topDimensions
    .map((item) => `${item.id}=${formatPresetCount(item.count)}`)
    .join(', ')

  return `Optimizer request is too large before launch: estimated ${formatPresetCount(estimate.inputCombinations)} input combinations x ${formatPresetCount(estimate.marketSlots)} symbol/timeframe slots = ${formatPresetCount(estimate.totalConfigs)} total configs. Main contributors: ${topContributors}.`
}

export const validateGridOptimizerRunStart = ({
  selectedScript,
  selectedSymbols,
  selectedTimeframes,
  preparedOptimizerOverrides,
  optimizerSpaceEstimate,
}: {
  selectedScript: ScriptSelection | null
  selectedSymbols: string[]
  selectedTimeframes: string[]
  preparedOptimizerOverrides: OptimizerPreparedOverrides
  optimizerSpaceEstimate: OptimizerSpaceEstimate
}) => {
  if (!selectedScript) {
    return 'Select a saved script to run optimization'
  }
  if (selectedSymbols.length === 0 || selectedTimeframes.length === 0) {
    return 'Select at least one symbol and timeframe'
  }
  if (preparedOptimizerOverrides.invalidReasons.length > 0) {
    return preparedOptimizerOverrides.invalidReasons.join(' ')
  }
  if (preparedOptimizerOverrides.enabled.length === 0) {
    return 'Enable at least one parameter to optimize'
  }
  if (optimizerSpaceEstimate.exceedsBackendLimit) {
    return buildOptimizerSizeError(optimizerSpaceEstimate)
  }
  return null
}

export const DEFAULT_INTERACTIVE_SCAN_LOOKBACK: OptimizerRelativeRange = {
  amount: 14,
  unit: 'day',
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
