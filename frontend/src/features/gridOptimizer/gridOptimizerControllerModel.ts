import type {
  GridOptimizeRequest,
  OptimizerExecutionMode,
  OptimizerRunResponse,
  OptimizerRunSummary,
  StrategyCompileStatus,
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

type StrategySelection = {
  id: string
  name: string
}

export const resolveControllerGpuModeStatus = ({
  selectedStrategy,
  isStrategyCompileLoading,
  strategyCompileStatus,
  strategyCompileError,
}: {
  selectedStrategy: StrategySelection | null
  isStrategyCompileLoading: boolean
  strategyCompileStatus: StrategyCompileStatus | null
  strategyCompileError: string | null
}): GpuModeStatus => {
  if (!selectedStrategy) {
    return {
      disabled: true,
      summary: 'Select a saved script to prepare CUDA',
      details: ['GPU optimization is available only for saved scripts with a completed background compile pipeline.'],
    }
  }
  if (isStrategyCompileLoading && !strategyCompileStatus) {
    return {
      disabled: true,
      summary: 'Loading compile status...',
      details: ['The frontend is waiting for the backend compile pipeline state for the selected strategy.'],
    }
  }
  if (strategyCompileError) {
    return {
      disabled: true,
      summary: 'Compile status request failed',
      details: [strategyCompileError],
    }
  }
  if (!strategyCompileStatus || strategyCompileStatus.status === 'not_started') {
    return {
      disabled: true,
      summary: 'CUDA kernel has not been prepared yet',
      details: ['The saved script has not finished the background compile pipeline yet.'],
    }
  }
  if (strategyCompileStatus.status === 'queued' || strategyCompileStatus.status === 'running') {
    return {
      disabled: true,
      summary: `CUDA preparation in progress: ${strategyCompileStatus.stage}`,
      details: [
        strategyCompileStatus.message ?? 'The backend is still compiling IR and building CUDA kernels for this strategy.',
      ],
    }
  }
  if (strategyCompileStatus.cuda_ready) {
    return {
      disabled: false,
      summary: 'CUDA kernel is ready for optimizer runs',
      details: ['The backend finished the compile pipeline and exported CUDA kernels for this strategy version.'],
    }
  }
  return buildGpuModeStatus(
    strategyCompileStatus.cuda_reason ??
      strategyCompileStatus.error ??
      'CUDA kernel is not ready for this strategy version'
  )
}

export const buildOptimizerSizeError = (estimate: OptimizerSpaceEstimate) => {
  const topContributors = estimate.topDimensions
    .map((item) => `${item.id}=${formatPresetCount(item.count)}`)
    .join(', ')

  return `Optimizer request is too large before launch: estimated ${formatPresetCount(estimate.inputCombinations)} input combinations x ${formatPresetCount(estimate.marketSlots)} symbol/timeframe slots = ${formatPresetCount(estimate.totalConfigs)} total configs. Main contributors: ${topContributors}.`
}

export const validateGridOptimizerRunStart = ({
  selectedStrategy,
  selectedSymbols,
  selectedTimeframes,
  preparedOptimizerOverrides,
  optimizerSpaceEstimate,
}: {
  selectedStrategy: StrategySelection | null
  selectedSymbols: string[]
  selectedTimeframes: string[]
  preparedOptimizerOverrides: OptimizerPreparedOverrides
  optimizerSpaceEstimate: OptimizerSpaceEstimate
}) => {
  if (!selectedStrategy) {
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

export const buildGridOptimizerRunRequest = ({
  selectedStrategy,
  code,
  selectedSymbols,
  selectedTimeframes,
  rangeFrom,
  rangeTo,
  preparedOptimizerOverrides,
  topK,
  sortBy,
  execMode,
  execModes,
}: {
  selectedStrategy: StrategySelection
  code: string
  selectedSymbols: string[]
  selectedTimeframes: string[]
  rangeFrom: string
  rangeTo: string
  preparedOptimizerOverrides: OptimizerPreparedOverrides
  topK: number
  sortBy: string
  execMode: OptimizerExecutionMode
  execModes: Array<{ value: OptimizerExecutionMode; disabled?: boolean }>
}): GridOptimizeRequest => {
  const from = parseDateInput(rangeFrom)
  const to = parseDateInput(rangeTo)
  const range = from && to ? { from, to } : undefined
  const effectiveExecMode = execModes.find((mode) => mode.value === execMode)?.disabled ? 'cpu' : execMode

  return {
    script_id: selectedStrategy.id,
    code,
    symbols: selectedSymbols,
    timeframes: selectedTimeframes,
    range,
    param_overrides: preparedOptimizerOverrides.overrides,
    top_k: topK,
    sort_by: sortBy,
    execution_mode: effectiveExecMode,
  }
}

export const buildOptimizerRunHistorySummary = ({
  response,
  selectedStrategy,
  request,
  enabledParamCount,
}: {
  response: OptimizerRunResponse
  selectedStrategy: StrategySelection
  request: GridOptimizeRequest
  enabledParamCount: number
}): OptimizerRunSummary => ({
  id: response.run_id,
  name: selectedStrategy.name,
  trigger_source: 'manual',
  schedule_id: null,
  status: response.status,
  request_summary: {
    symbols: request.symbols,
    timeframes: request.timeframes,
    range: request.range ?? null,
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
