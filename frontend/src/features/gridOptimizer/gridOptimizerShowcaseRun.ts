import type {
  GridOptimizeRequest,
  InputSchemaItem,
  OptimizerRunDetailResponse,
  OptimizerRunSummary,
} from '../../lib/api'
import {
  DEMO_RUN_PHASE_DELAYS_MS,
  DEMO_SCAN_TOTAL_CONFIGS,
  GRID_OPTIMIZER_SHOWCASE_GPU_ACTIVE_STORAGE_KEY,
  buildDemoRunDetail,
  saveGridOptimizerLocalRunDetail,
} from './demoMode'
import { normalizeRunSummaryForDisplay } from './runStatus'
import type { OptimizerPreparedOverrides } from './types'

type ShowcaseRunPatch = Partial<OptimizerRunSummary> & {
  fraction: number
}

type ShowcaseScope = {
  inputCombinationCount: number
  marketSlotCount: number
  preparedMarketSlotLabel: (value: number) => string
  symbolScopeLabel: string
  timeframeScopeLabel: string
}

type BuildShowcaseRunningSummaryOptions = {
  preparedOptimizerOverrides: OptimizerPreparedOverrides
  runId: string
  runName: string
  runRequest: GridOptimizeRequest
  startedAt: number
}

type RunShowcaseSequenceOptions = {
  applyRunDetail: (detail: OptimizerRunDetailResponse) => void
  inputSchema: InputSchemaItem[]
  request: GridOptimizeRequest
  runId: string
  runName: string
  setIsRunning: (isRunning: boolean) => void
  setRunStatus: (status: string) => void
  startedAt: number
  topK: number
  updateRun: (patch: Partial<OptimizerRunSummary>) => void
}

const delay = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))

const setShowcaseGpuActive = (active: boolean) => {
  if (typeof window === 'undefined') return
  if (active) {
    window.localStorage.setItem(GRID_OPTIMIZER_SHOWCASE_GPU_ACTIVE_STORAGE_KEY, '1')
  } else {
    window.localStorage.removeItem(GRID_OPTIMIZER_SHOWCASE_GPU_ACTIVE_STORAGE_KEY)
  }
}

const formatShowcaseCount = (value: number) =>
  new Intl.NumberFormat('en-US').format(Math.max(0, Math.floor(value)))

const formatShowcaseList = (items: string[]) => {
  if (items.length <= 3) return items.join(', ')
  return `${items.slice(0, 3).join(', ')} +${items.length - 3}`
}

const buildShowcaseScope = (request: GridOptimizeRequest): ShowcaseScope => {
  const marketSlotCount = Math.max(1, request.symbols.length * request.timeframes.length)
  return {
    inputCombinationCount: Math.round(DEMO_SCAN_TOTAL_CONFIGS / marketSlotCount),
    marketSlotCount,
    preparedMarketSlotLabel: (value) => formatShowcaseCount(Math.min(value, marketSlotCount)),
    symbolScopeLabel: formatShowcaseList(request.symbols),
    timeframeScopeLabel: formatShowcaseList(request.timeframes),
  }
}

const runShowcaseTicks = async (
  phaseDurationMs: number,
  ticks: ShowcaseRunPatch[],
  updateRun: (patch: Partial<OptimizerRunSummary>) => void,
) => {
  let consumedFraction = 0
  for (const tick of ticks) {
    consumedFraction += tick.fraction
    const { fraction, ...patch } = tick
    const isLast = tick === ticks[ticks.length - 1]
    const delayFraction = isLast ? Math.max(0, 1 - (consumedFraction - fraction)) : fraction
    await delay(Math.max(0, Math.round(phaseDurationMs * delayFraction)))
    updateRun(patch)
  }
}

export const buildShowcaseRunningSummary = ({
  preparedOptimizerOverrides,
  runId,
  runName,
  runRequest,
  startedAt,
}: BuildShowcaseRunningSummaryOptions): OptimizerRunSummary => {
  const { inputCombinationCount } = buildShowcaseScope(runRequest)

  return normalizeRunSummaryForDisplay({
    id: runId,
    name: runName,
    trigger_source: 'manual',
    schedule_id: null,
    status: 'running',
    stage: 'compiling_script',
    stage_progress: 0.03,
    stage_current: 1,
    stage_total: 5,
    message: `Preparing ${preparedOptimizerOverrides.enabled.length} optimized parameters for ${formatShowcaseCount(inputCombinationCount)} grid combinations.`,
    request_summary: {
      symbols: runRequest.symbols,
      timeframes: runRequest.timeframes,
      range: runRequest.range ?? null,
      lookback: runRequest.lookback ?? null,
      execution_mode: runRequest.execution_mode ?? 'gpu_fast',
      sort_by: runRequest.sort_by ?? 'sharpe',
      top_k: runRequest.top_k ?? 20,
      param_count: preparedOptimizerOverrides.enabled.length,
    },
    result_summary: null,
    error: null,
    queue_position: null,
    eta_ms: null,
    total_configs: DEMO_SCAN_TOTAL_CONFIGS,
    processed_configs: 0,
    progress: 0.005,
    execution_time_ms: null,
    created_at: startedAt,
    queued_at: startedAt,
    started_at: startedAt,
    finished_at: null,
  })
}

export const runGridOptimizerShowcaseSequence = async ({
  applyRunDetail,
  inputSchema,
  request,
  runId,
  runName,
  setIsRunning,
  setRunStatus,
  startedAt,
  topK,
  updateRun,
}: RunShowcaseSequenceOptions) => {
  const {
    inputCombinationCount,
    marketSlotCount,
    preparedMarketSlotLabel,
    symbolScopeLabel,
    timeframeScopeLabel,
  } = buildShowcaseScope(request)
  try {
    await runShowcaseTicks(
      DEMO_RUN_PHASE_DELAYS_MS.prepare,
      [
        {
          fraction: 0.12,
          stage: 'compiling_script',
          stage_progress: 0.11,
          stage_current: 1,
          message: 'Parsing Pine inputs and preserving fixed user values.',
          processed_configs: 0,
          progress: 0.012,
        },
        {
          fraction: 0.24,
          stage: 'building_parameter_grid',
          stage_progress: 0.32,
          stage_current: 1,
          message: `Building ${formatShowcaseCount(inputCombinationCount)} input combinations from active ranges.`,
          processed_configs: 0,
          progress: 0.026,
        },
        {
          fraction: 0.28,
          stage: 'building_parameter_grid',
          stage_progress: 0.61,
          stage_current: 1,
          message: `Combining grid with ${request.symbols.length} pairs x ${request.timeframes.length} timeframes.`,
          processed_configs: 0,
          progress: 0.043,
        },
        {
          fraction: 0.36,
          stage: 'building_parameter_grid',
          stage_progress: 0.92,
          stage_current: 1,
          message: `Execution plan ready: ${formatShowcaseCount(marketSlotCount)} market windows, top ${topK} candidates per scope.`,
          processed_configs: 0,
          progress: 0.061,
        },
      ],
      updateRun,
    )
    await runShowcaseTicks(
      DEMO_RUN_PHASE_DELAYS_MS.marketData,
      [
        {
          fraction: 0.09,
          stage: 'loading_market_data',
          stage_progress: 0.08,
          stage_current: 2,
          message: `Resolving market scope: ${symbolScopeLabel} across ${timeframeScopeLabel}.`,
          processed_configs: 0,
          progress: 0.073,
        },
        {
          fraction: 0.16,
          stage: 'loading_market_data',
          stage_progress: 0.22,
          stage_current: 2,
          message: `Loading recent candles for ${request.symbols.length} pairs x ${request.timeframes.length} frames = ${formatShowcaseCount(marketSlotCount)} windows.`,
          processed_configs: 0,
          progress: 0.091,
        },
        {
          fraction: 0.18,
          stage: 'loading_market_data',
          stage_progress: 0.41,
          stage_current: 2,
          message: `Prepared ${preparedMarketSlotLabel(14)} / ${formatShowcaseCount(marketSlotCount)} market windows; normalizing OHLCV ranges.`,
          processed_configs: 0,
          progress: 0.112,
        },
        {
          fraction: 0.14,
          stage: 'loading_market_data',
          stage_progress: 0.57,
          stage_current: 2,
          message: `Prepared ${preparedMarketSlotLabel(29)} / ${formatShowcaseCount(marketSlotCount)} market windows; aligning timestamps.`,
          processed_configs: 0,
          progress: 0.132,
        },
        {
          fraction: 0.21,
          stage: 'loading_market_data',
          stage_progress: 0.78,
          stage_current: 2,
          message: `Prepared ${preparedMarketSlotLabel(44)} / ${formatShowcaseCount(marketSlotCount)} market windows; caching tensors for GPU transfer.`,
          processed_configs: 0,
          progress: 0.154,
        },
        {
          fraction: 0.22,
          stage: 'loading_market_data',
          stage_progress: 0.97,
          stage_current: 2,
          message: `Prepared ${formatShowcaseCount(marketSlotCount)} / ${formatShowcaseCount(marketSlotCount)} market windows; market data is ready.`,
          processed_configs: 0,
          progress: 0.174,
        },
      ],
      updateRun,
    )
    setShowcaseGpuActive(true)
    await runShowcaseTicks(
      DEMO_RUN_PHASE_DELAYS_MS.warmup,
      [
        {
          fraction: 0.18,
          stage: 'warming_up_gpu',
          stage_progress: 0.18,
          stage_current: 3,
          message: `Allocating GPU buffers for ${formatShowcaseCount(DEMO_SCAN_TOTAL_CONFIGS)} configs.`,
          processed_configs: 0,
          progress: 0.194,
        },
        {
          fraction: 0.27,
          stage: 'warming_up_gpu',
          stage_progress: 0.46,
          stage_current: 3,
          message: `Packing ${formatShowcaseCount(marketSlotCount)} market windows into execution tensors.`,
          processed_configs: 0,
          progress: 0.214,
        },
        {
          fraction: 0.23,
          stage: 'warming_up_gpu',
          stage_progress: 0.72,
          stage_current: 3,
          message: 'Priming kernels and validating memory transfer budget.',
          processed_configs: 0,
          progress: 0.234,
        },
        {
          fraction: 0.32,
          stage: 'warming_up_gpu',
          stage_progress: 0.94,
          stage_current: 3,
          message: 'Warmup complete; GPU batches are queued.',
          processed_configs: 0,
          progress: 0.252,
        },
      ],
      updateRun,
    )
    await runShowcaseTicks(
      DEMO_RUN_PHASE_DELAYS_MS.gpuScan,
      [
        {
          fraction: 0.08,
          stage: 'gpu_scanning',
          stage_progress: 0.07,
          stage_current: 4,
          message: `GPU batch 1 / 9: opening ${formatShowcaseCount(marketSlotCount)} market windows.`,
          processed_configs: 72_000,
          progress: 72_000 / DEMO_SCAN_TOTAL_CONFIGS,
        },
        {
          fraction: 0.13,
          stage: 'gpu_scanning',
          stage_progress: 0.16,
          stage_current: 4,
          message: 'GPU batch 2 / 9: BTCUSDT and ETHUSDT short-interval grids.',
          processed_configs: 168_000,
          progress: 168_000 / DEMO_SCAN_TOTAL_CONFIGS,
        },
        {
          fraction: 0.1,
          stage: 'gpu_scanning',
          stage_progress: 0.29,
          stage_current: 4,
          message: 'GPU batch 3 / 9: SOLUSDT, BNBUSDT, and XRPUSDT candidate lanes.',
          processed_configs: 286_000,
          progress: 286_000 / DEMO_SCAN_TOTAL_CONFIGS,
        },
        {
          fraction: 0.14,
          stage: 'gpu_scanning',
          stage_progress: 0.4,
          stage_current: 4,
          message: 'GPU batch 4 / 9: filtering low-trade and high-drawdown paths.',
          processed_configs: 404_000,
          progress: 404_000 / DEMO_SCAN_TOTAL_CONFIGS,
        },
        {
          fraction: 0.08,
          stage: 'gpu_scanning',
          stage_progress: 0.52,
          stage_current: 4,
          message: 'GPU batch 5 / 9: mid-timeframe search across 15m, 30m, and 1h.',
          processed_configs: 531_000,
          progress: 531_000 / DEMO_SCAN_TOTAL_CONFIGS,
        },
        {
          fraction: 0.15,
          stage: 'gpu_scanning',
          stage_progress: 0.67,
          stage_current: 4,
          message: 'GPU batch 6 / 9: collecting top return and Sharpe candidates.',
          processed_configs: 684_000,
          progress: 684_000 / DEMO_SCAN_TOTAL_CONFIGS,
        },
        {
          fraction: 0.11,
          stage: 'gpu_scanning',
          stage_progress: 0.79,
          stage_current: 4,
          message: 'GPU batch 7 / 9: validating 4h and 1d market windows.',
          processed_configs: 805_000,
          progress: 805_000 / DEMO_SCAN_TOTAL_CONFIGS,
        },
        {
          fraction: 0.09,
          stage: 'gpu_scanning',
          stage_progress: 0.9,
          stage_current: 4,
          message: 'GPU batch 8 / 9: merging per-market shortlists.',
          processed_configs: 913_000,
          progress: 913_000 / DEMO_SCAN_TOTAL_CONFIGS,
        },
        {
          fraction: 0.12,
          stage: 'gpu_scanning',
          stage_progress: 0.96,
          stage_current: 4,
          message: 'GPU batch 9 / 9: final pass over bot-ready candidates.',
          processed_configs: 982_000,
          progress: 982_000 / DEMO_SCAN_TOTAL_CONFIGS,
        },
      ],
      updateRun,
    )
    await runShowcaseTicks(
      DEMO_RUN_PHASE_DELAYS_MS.rerank,
      [
        {
          fraction: 0.18,
          stage: 'reranking_shortlist',
          stage_progress: 0.18,
          stage_current: 5,
          message: `Collecting top ${topK} candidates per symbol/timeframe scope.`,
          processed_configs: DEMO_SCAN_TOTAL_CONFIGS,
          progress: 0.965,
        },
        {
          fraction: 0.26,
          stage: 'reranking_shortlist',
          stage_progress: 0.43,
          stage_current: 5,
          message: 'Exact-replaying shortlisted candidates for metric stability.',
          processed_configs: DEMO_SCAN_TOTAL_CONFIGS,
          progress: 0.977,
        },
        {
          fraction: 0.19,
          stage: 'reranking_shortlist',
          stage_progress: 0.66,
          stage_current: 5,
          message: 'Applying trade count, drawdown, and profit factor readiness filters.',
          processed_configs: DEMO_SCAN_TOTAL_CONFIGS,
          progress: 0.986,
        },
        {
          fraction: 0.17,
          stage: 'finalizing_results',
          stage_progress: 0.86,
          stage_current: 5,
          message: 'Grouping candidates by pair and timeframe for the results table.',
          processed_configs: DEMO_SCAN_TOTAL_CONFIGS,
          progress: 0.994,
        },
        {
          fraction: 0.2,
          stage: 'finalizing_results',
          stage_progress: 0.98,
          stage_current: 5,
          message: 'Preparing Studio and Bot actions with selected parameters.',
          processed_configs: DEMO_SCAN_TOTAL_CONFIGS,
          progress: 0.998,
        },
      ],
      updateRun,
    )
    const detail = buildDemoRunDetail({
      inputSchema,
      request,
      runId,
      runName,
      startedAt,
    })
    saveGridOptimizerLocalRunDetail(detail)
    applyRunDetail(detail)
    setRunStatus('completed')
    setIsRunning(false)
  } finally {
    setShowcaseGpuActive(false)
  }
}
