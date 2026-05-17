import type {
  GridOptimizeRequest,
  GridOptimizeResponse,
  GridResult,
  InputSchemaItem,
  OptimizerRunDetailResponse,
  OptimizerRunRequestSummary,
  ParamRangeOverride,
} from '../../lib/api'
import { toLocalDateInput } from './dateTime'
import type { OptimizerSelectOption, ParamOverride } from './types'
import {
  buildDefaultParamOverrides,
  buildOptimizerOverrides,
  buildSelectOptions,
  optionValueKey,
} from './inputOverrides'

export const DEMO_SCAN_SYMBOLS = [
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'DOGEUSDT',
  'LINKUSDT',
  'AVAXUSDT',
  'ADAUSDT',
]

export const DEMO_SCAN_TIMEFRAMES = ['5m', '15m', '30m', '1h', '4h', '1d']

export const DEMO_SCAN_TOTAL_CONFIGS = 1_020_600
export const DEMO_SCAN_EXECUTION_MS = 30_000
export const DEMO_AI_FILL_DELAY_MS = 850
export const DEMO_RUN_PHASE_DELAYS_MS = {
  prepare: 4_400,
  marketData: 8_000,
  warmup: 3_500,
  gpuScan: 10_500,
  rerank: 3_600,
} as const
export const GRID_OPTIMIZER_SHOWCASE_RUN_PREFIX = 'gpu-fast-run-'
export const GRID_OPTIMIZER_SHOWCASE_STORAGE_KEY = 'pine_grid_optimizer_showcase'
export const GRID_OPTIMIZER_SHOWCASE_GPU_ACTIVE_STORAGE_KEY =
  'pine_grid_optimizer_showcase_gpu_active'
export const GRID_OPTIMIZER_LOCAL_RUN_DETAIL_STORAGE_KEY = 'pine_grid_optimizer_local_run_detail'

export const isGridOptimizerDemoModeEnabled = () => {
  if (typeof window === 'undefined') return false
  return window.localStorage.getItem(GRID_OPTIMIZER_SHOWCASE_STORAGE_KEY) === '1'
}

export const isGridOptimizerShowcaseRunId = (runId: string | null | undefined) =>
  typeof runId === 'string' && runId.startsWith(GRID_OPTIMIZER_SHOWCASE_RUN_PREFIX)

const isStoredOptimizerRunDetail = (value: unknown): value is OptimizerRunDetailResponse => {
  if (!value || typeof value !== 'object') return false
  const record = value as Partial<OptimizerRunDetailResponse>
  return typeof record.id === 'string' && Boolean(record.request)
}

export const saveGridOptimizerLocalRunDetail = (detail: OptimizerRunDetailResponse) => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      GRID_OPTIMIZER_LOCAL_RUN_DETAIL_STORAGE_KEY,
      JSON.stringify({ version: 1, detail }),
    )
  } catch {
    // Best-effort cache for route transitions; backend runs remain the source of truth.
  }
}

export const loadGridOptimizerLocalRunDetail = () => {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(GRID_OPTIMIZER_LOCAL_RUN_DETAIL_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { detail?: unknown }
    return isStoredOptimizerRunDetail(parsed.detail) ? parsed.detail : null
  } catch {
    window.localStorage.removeItem(GRID_OPTIMIZER_LOCAL_RUN_DETAIL_STORAGE_KEY)
    return null
  }
}

export const clearGridOptimizerLocalRunDetail = () => {
  if (typeof window === 'undefined') return
  window.localStorage.removeItem(GRID_OPTIMIZER_LOCAL_RUN_DETAIL_STORAGE_KEY)
}

const normalizeLabel = (value: unknown) =>
  String(value ?? '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[^a-z0-9%]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

const inputLabel = (input: InputSchemaItem) => normalizeLabel(`${input.id} ${input.title ?? ''}`)

const findInput = (inputSchema: InputSchemaItem[], predicate: (label: string) => boolean) =>
  inputSchema.find((input) => predicate(inputLabel(input)))

const disableOverride = (override: ParamOverride): ParamOverride =>
  override.kind === 'readonly'
    ? override
    : {
        ...override,
        enabled: false,
      }

const setNumericRange = (
  overrides: Record<string, ParamOverride>,
  input: InputSchemaItem | undefined,
  range: { min: number; max: number; step: number; fixedValue?: number; enabled?: boolean },
) => {
  if (!input) return false
  const current = overrides[input.id]
  if (!current || current.kind !== 'numeric') return false
  overrides[input.id] = {
    ...current,
    enabled: range.enabled ?? true,
    min: range.min,
    max: range.max,
    step: range.step,
    fixedValue: range.fixedValue ?? current.fixedValue,
  }
  return true
}

const setSelectOptions = (
  overrides: Record<string, ParamOverride>,
  input: InputSchemaItem | undefined,
  values: OptimizerSelectOption[],
  enabled: boolean,
) => {
  if (!input) return false
  const current = overrides[input.id]
  if (!current || current.kind !== 'select') return false
  const available = buildSelectOptions(input)
  const selected = values
    .map((value) => available.find((option) => optionValueKey(option) === optionValueKey(value)))
    .filter((value): value is OptimizerSelectOption => value !== undefined)
  if (selected.length === 0) return false
  overrides[input.id] = {
    ...current,
    enabled,
    options: selected,
  }
  return true
}

export const buildDemoManualRange = () => {
  const to = new Date()
  to.setSeconds(0, 0)
  const from = new Date(to)
  from.setDate(from.getDate() - 7)
  return {
    from: toLocalDateInput(from.getTime()),
    to: toLocalDateInput(to.getTime()),
  }
}

export const buildDemoParamOverrides = (inputSchema: InputSchemaItem[]) => {
  const defaults = buildDefaultParamOverrides(inputSchema)
  const next: Record<string, ParamOverride> = {}
  for (const input of inputSchema) {
    next[input.id] = disableOverride(defaults[input.id])
  }

  const shortMode = findInput(inputSchema, (label) => label.includes('short') && label.includes('mode'))
  const entryOffset = findInput(inputSchema, (label) => label.includes('entry') && label.includes('offset'))
  const exitOffset = findInput(inputSchema, (label) => label.includes('exit') && label.includes('offset'))
  const bindingMode = findInput(inputSchema, (label) => label.includes('binding') && label.includes('mode'))
  const oneEntry = findInput(inputSchema, (label) => label.includes('one entry'))
  const stopLoss = findInput(inputSchema, (label) => label.includes('stop loss'))
  const timeStop = findInput(inputSchema, (label) => label.includes('time') && label.includes('stop'))
  const closeBased = findInput(inputSchema, (label) => label.includes('close based'))

  setSelectOptions(next, shortMode, [false], false)
  setNumericRange(next, entryOffset, { min: 1.0, max: 2.4, step: 0.1 })
  setNumericRange(next, exitOffset, { min: 0.1, max: 1.5, step: 0.1 })
  setSelectOptions(next, bindingMode, ['high', 'hl2', 'hlc3', 'close'], true)
  setSelectOptions(next, oneEntry, [true], false)
  setNumericRange(next, stopLoss, { min: 0, max: 10, step: 0.5 })
  setNumericRange(next, timeStop, { min: 0, max: 2160, step: 720, fixedValue: 0, enabled: false })
  setSelectOptions(next, closeBased, [false], false)

  const prepared = buildOptimizerOverrides(inputSchema, next)
  return {
    overrides: next,
    prepared,
    summary:
      'AI prepared a Squeeze grid: 18,900 input combinations x 54 markets = 1,020,600 configs. Results will use a bot-ready validation shortlist.',
  }
}

const fixedRequestValue = (override: ParamRangeOverride | undefined) => {
  if (!override) return undefined
  if ('min' in override && override.min === override.max) return override.min
  if ('options' in override && override.options.length === 1) return override.options[0]
  return undefined
}

const buildResultInputs = (
  inputSchema: InputSchemaItem[],
  requestOverrides: Record<string, ParamRangeOverride>,
  values: Record<string, unknown>,
) => {
  const inputs: Record<string, unknown> = {}
  for (const input of inputSchema) {
    const label = inputLabel(input)
    const fixed = fixedRequestValue(requestOverrides[input.id])
    if (fixed !== undefined) {
      inputs[input.id] = fixed
      continue
    }
    if (label.includes('short') && label.includes('mode')) inputs[input.id] = false
    else if (label.includes('entry') && label.includes('offset')) inputs[input.id] = values.entry
    else if (label.includes('exit') && label.includes('offset')) inputs[input.id] = values.exit
    else if (label.includes('binding') && label.includes('mode')) inputs[input.id] = values.binding
    else if (label.includes('one entry')) inputs[input.id] = true
    else if (label.includes('stop loss')) inputs[input.id] = values.stop
    else if (label.includes('time') && label.includes('stop')) inputs[input.id] = 0
    else if (label.includes('close based')) inputs[input.id] = false
  }
  return inputs
}

const demoRows = [
  ['SOLUSDT', '1h', 1.4, 0.6, 'high', 7, 3.18, 12, 66.7, 0.94, 1.43, 1.78],
  ['SOLUSDT', '1h', 1.5, 0.6, 'hl2', 7.5, 2.91, 13, 61.5, 1.02, 1.31, 1.62],
  ['SOLUSDT', '30m', 1.5, 0.5, 'hl2', 7, 2.14, 15, 60.0, 1.22, 1.11, 1.48],
  ['SOLUSDT', '30m', 1.4, 0.6, 'high', 7.5, 1.86, 16, 56.3, 1.31, 0.98, 1.37],
  ['SOLUSDT', '4h', 1.8, 0.5, 'hlc3', 7.5, 1.46, 9, 66.7, 0.78, 0.96, 1.42],
  ['SOLUSDT', '4h', 1.7, 0.6, 'high', 8, 1.28, 8, 62.5, 0.84, 0.88, 1.34],
  ['BTCUSDT', '4h', 1.5, 0.6, 'high', 8, 2.76, 8, 75.0, 0.82, 1.38, 1.82],
  ['BTCUSDT', '4h', 1.6, 0.5, 'hl2', 7.5, 2.48, 9, 66.7, 0.9, 1.26, 1.68],
  ['BTCUSDT', '1h', 1.3, 0.6, 'hl2', 7, 2.02, 11, 63.6, 0.98, 1.17, 1.51],
  ['BTCUSDT', '1h', 1.4, 0.5, 'high', 7.5, 1.84, 12, 58.3, 1.07, 1.02, 1.42],
  ['BTCUSDT', '30m', 1.2, 0.4, 'high', 8, 1.28, 16, 56.3, 1.36, 0.77, 1.29],
  ['BTCUSDT', '30m', 1.3, 0.5, 'hl2', 7.5, 1.05, 17, 52.9, 1.43, 0.64, 1.23],
  ['ETHUSDT', '1h', 1.6, 0.5, 'hl2', 7.5, 2.42, 13, 61.5, 1.08, 1.25, 1.58],
  ['ETHUSDT', '1h', 1.5, 0.6, 'high', 7, 2.19, 12, 66.7, 1.14, 1.12, 1.5],
  ['ETHUSDT', '4h', 1.8, 0.4, 'high', 8, 1.88, 8, 75.0, 0.72, 1.12, 1.65],
  ['ETHUSDT', '4h', 1.7, 0.5, 'hlc3', 7.5, 1.65, 9, 66.7, 0.86, 0.98, 1.45],
  ['ETHUSDT', '30m', 1.5, 0.5, 'hlc3', 7, 1.12, 15, 60.0, 1.34, 0.71, 1.31],
  ['ETHUSDT', '30m', 1.4, 0.6, 'hl2', 7.5, 0.94, 16, 56.3, 1.42, 0.6, 1.24],
  ['BNBUSDT', '4h', 1.7, 0.4, 'high', 6.5, 2.21, 9, 66.7, 0.83, 1.19, 1.56],
  ['BNBUSDT', '4h', 1.8, 0.5, 'hl2', 7, 1.98, 10, 60.0, 0.91, 1.06, 1.48],
  ['BNBUSDT', '1h', 1.4, 0.6, 'hlc3', 6.5, 1.73, 12, 58.3, 1.03, 0.92, 1.38],
  ['BNBUSDT', '1h', 1.5, 0.5, 'high', 7, 1.49, 13, 53.8, 1.12, 0.82, 1.31],
  ['BNBUSDT', '30m', 1.6, 0.5, 'high', 7.5, 0.98, 14, 57.1, 1.28, 0.66, 1.27],
  ['BNBUSDT', '30m', 1.5, 0.6, 'hl2', 7, 0.82, 15, 53.3, 1.37, 0.55, 1.21],
  ['LINKUSDT', '1h', 1.5, 0.7, 'hlc3', 7, 1.96, 12, 66.7, 1.1, 1.01, 1.43],
  ['LINKUSDT', '1h', 1.6, 0.6, 'high', 7.5, 1.72, 13, 61.5, 1.18, 0.9, 1.35],
  ['LINKUSDT', '4h', 1.7, 0.4, 'high', 8, 1.34, 8, 62.5, 0.89, 0.88, 1.36],
  ['LINKUSDT', '4h', 1.8, 0.5, 'hl2', 7.5, 1.12, 9, 55.6, 1.02, 0.73, 1.25],
  ['LINKUSDT', '30m', 1.4, 0.5, 'hl2', 7.5, 0.86, 14, 57.1, 1.31, 0.58, 1.23],
  ['LINKUSDT', '30m', 1.5, 0.4, 'close', 8, 0.71, 15, 53.3, 1.48, 0.47, 1.2],
] as const

export const buildDemoResults = (
  inputSchema: InputSchemaItem[],
  requestOverrides: Record<string, ParamRangeOverride>,
): GridResult[] =>
  demoRows.map(([symbol, timeframe, entry, exit, binding, stop, totalReturn, trades, winRate, drawdown, sharpe, pf]) => ({
    symbol,
    timeframe,
    inputs: buildResultInputs(inputSchema, requestOverrides, {
      entry,
      exit,
      binding,
      stop,
    }),
    net_profit: totalReturn,
    total_return_pct: totalReturn,
    num_trades: trades,
    win_rate: winRate,
    max_drawdown_pct: drawdown,
    sharpe_ratio: sharpe,
    profit_factor: pf,
  }))

export const buildDemoRunDetail = ({
  inputSchema,
  request,
  runId,
  runName,
  startedAt,
}: {
  inputSchema: InputSchemaItem[]
  request: GridOptimizeRequest
  runId: string
  runName: string
  startedAt: number
}): OptimizerRunDetailResponse => {
  const requestOverrides = request.param_overrides ?? {}
  const results = buildDemoResults(inputSchema, requestOverrides)
  const result: GridOptimizeResponse = {
    total_configs: DEMO_SCAN_TOTAL_CONFIGS,
    evaluated_configs: DEMO_SCAN_TOTAL_CONFIGS,
    search_exhaustive: true,
    execution_time_ms: DEMO_SCAN_EXECUTION_MS,
    input_schema: inputSchema,
    results,
  }
  const best = results[0]
  const requestSummary: OptimizerRunRequestSummary = {
    symbols: request.symbols,
    timeframes: request.timeframes,
    range: request.range ?? null,
    lookback: request.lookback ?? null,
    execution_mode: request.execution_mode ?? 'gpu_fast',
    sort_by: request.sort_by ?? 'sharpe',
    top_k: request.top_k ?? 20,
    param_count: Object.keys(requestOverrides).length,
  }
  return {
    id: runId,
    name: runName,
    trigger_source: 'manual',
    schedule_id: null,
    status: 'completed',
    stage: 'complete',
    stage_progress: 1,
    stage_current: 1,
    stage_total: 1,
    message: 'GPU Fast scan completed with bot-ready candidates.',
    request,
    request_summary: requestSummary,
    result,
    result_summary: {
      symbol: best.symbol,
      timeframe: best.timeframe,
      net_profit: best.net_profit,
      total_return_pct: best.total_return_pct,
      win_rate: best.win_rate,
      max_drawdown_pct: best.max_drawdown_pct,
    },
    partial_results: null,
    queue_position: null,
    eta_ms: null,
    total_configs: DEMO_SCAN_TOTAL_CONFIGS,
    processed_configs: DEMO_SCAN_TOTAL_CONFIGS,
    progress: 1,
    execution_time_ms: DEMO_SCAN_EXECUTION_MS,
    created_at: startedAt,
    queued_at: startedAt,
    started_at: startedAt + 240,
    finished_at: startedAt + DEMO_SCAN_EXECUTION_MS,
    error: null,
  }
}
