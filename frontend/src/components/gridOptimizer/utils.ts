import type {
  InputSchemaItem,
  OptimizerExecutionMode,
  OptimizerRelativeRange,
  OptimizerRunRequestSummary,
  OptimizerRunSummary,
  ParamRangeOverride,
} from '../../lib/api'
import type {
  GpuModeStatus,
  NumericParamOverride,
  OptimizerPreparedOverrides,
  OptimizerSelectOption,
  OptimizerSpaceEstimate,
  ParamOverride,
} from './types'
import { getInputSelectOptions, resolveInputParamType } from '../../lib/pineInputs'

export const DEFAULT_SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT']
export const DEFAULT_TIMEFRAMES = ['1m', '5m', '15m', '1h', '4h', '1d']
export const SORT_OPTIONS = [
  { value: 'total_return', label: 'Return %' },
  { value: 'sharpe', label: 'Sharpe Ratio' },
  { value: 'profit_factor', label: 'Profit Factor' },
  { value: 'win_rate', label: 'Win Rate' },
  { value: 'min_drawdown', label: 'Min Drawdown' },
]

export const BASE_EXEC_MODES = [
  {
    value: 'gpu_fast' as const satisfies OptimizerExecutionMode,
    label: 'GPU Fast',
    description: 'Lightweight GPU screening engine for maximum throughput',
    disabled: false,
  }, {
    value: 'gpu_full_parity' as const satisfies OptimizerExecutionMode,
    label: 'GPU Full Parity',
    description: 'Exact native GPU strategy runtime with full parity semantics',
    disabled: false,
  }, {
    value: 'cpu' as const satisfies OptimizerExecutionMode,
    label: 'CPU',
    description: 'Exact optimizer path on the CPU with rayon parallelism',
    disabled: false,
  },
]

const BOOLEAN_INPUT_TYPES = new Set(['bool', 'boolean'])
const NUMERIC_INPUT_TYPES = new Set(['int', 'integer', 'float', 'float64', 'number'])
const BACKEND_USIZE_MAX = 18_446_744_073_709_551_615n

export const buildGpuModeStatus = (reason?: string | null): GpuModeStatus => {
  const rawReason = reason?.trim()
  if (!rawReason) {
    return {
      disabled: true,
      summary: 'CUDA compatibility has not been checked yet',
      details: ['The optimizer has not received a GPU compatibility result from the backend yet.'],
    }
  }

  const normalized = rawReason.toLowerCase()
  if (normalized.includes('gpu adapter not available')) {
    return {
      disabled: true,
      summary: 'CUDA is unavailable on the backend host',
      details: [
        'The backend did not detect a usable NVIDIA CUDA device for GPU execution.',
        'This is an environment issue, not a problem in the strategy code.',
        `Backend reason: ${rawReason}`,
      ],
    }
  }

  if (
    normalized.includes('supports strategy backtests only') ||
    normalized.includes('strategy kernels only') ||
    normalized.includes('requires strategy() metadata')
  ) {
    return {
      disabled: true,
      summary: 'Only Pine strategies can run on CUDA',
      details: [
        'The current script is not recognized as a valid strategy for the CUDA optimizer path.',
        'GPU execution requires a script with `strategy(...)` metadata and actual strategy execution logic.',
        `Backend reason: ${rawReason}`,
      ],
    }
  }

  if (normalized.includes('strategy is not supported by the universal cuda vm runtime')) {
    return {
      disabled: true,
      summary: 'This strategy uses constructs not supported by the current CUDA runtime',
      details: [
        'The strategy compiles, but the universal CUDA VM cannot build a valid GPU kernel for it.',
        'In practice this usually means the code contains language features or runtime behavior that are still unsupported on the GPU path.',
        'The optimizer will continue to work on CPU, but this strategy cannot currently be calculated on CUDA.',
        `Backend reason: ${rawReason}`,
      ],
    }
  }

  if (normalized.includes('failed to build universal cuda vm kernel')) {
    return {
      disabled: true,
      summary: 'The backend failed to build a CUDA kernel for this strategy',
      details: [
        'The strategy reached the GPU compilation stage, but kernel generation failed.',
        'This usually means an unsupported operation or an internal limitation in the current CUDA backend.',
        `Backend reason: ${rawReason}`,
      ],
    }
  }

  if (normalized.includes('checking cuda compatibility')) {
    return {
      disabled: true,
      summary: 'Checking CUDA compatibility...',
      details: [
        'The frontend is compiling the strategy and asking the backend whether this code can run on the CUDA optimizer path.',
      ],
    }
  }

  return {
    disabled: true,
      summary: 'GPU execution is unavailable for this strategy',
      details: [
        'The backend rejected this strategy for the current GPU execution path.',
        `Backend reason: ${rawReason}`,
    ],
  }
}

export const toLocalDateInput = (timestamp: number) => {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ''
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(timestamp - offset).toISOString().slice(0, 16)
}

export const parseDateInput = (value: string) => {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.getTime()
}

export const normalizeTimeframeUnit = (unit?: string) => {
  if (!unit) return 'm'
  if (unit === 'M') return 'M'
  const lower = unit.toLowerCase()
  if (lower === 'mo' || lower === 'mon' || lower === 'month' || lower === 'months') return 'M'
  if (lower === 'm') return 'm'
  if (lower === 'h') return 'h'
  if (lower === 'd') return 'd'
  if (lower === 'w') return 'w'
  if (lower === 's') return 's'
  if (lower === 't') return 'T'
  if (lower === 'r') return 'R'
  return unit
}

export const formatTimeframeLabel = (value: string) => {
  const match = value.trim().match(/^(\d+)([a-zA-Z]+)?$/)
  if (!match) return value
  const amount = Number(match[1])
  if (!Number.isFinite(amount)) return value
  const unit = normalizeTimeframeUnit(match[2])
  const unitLabels: Record<string, string> = {
    s: 'second',
    m: 'minute',
    h: 'hour',
    d: 'day',
    w: 'week',
    M: 'month',
    T: 'tick',
    R: 'range',
  }
  const label = unitLabels[unit]
  if (!label) return value
  return `${amount} ${amount === 1 ? label : `${label}s`}`
}

export const parseLocalDateTimeValue = (value: string) => {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date
}

export const formatDateTimeDisplay = (value: string) => {
  const date = parseLocalDateTimeValue(value)
  if (!date) return ''
  const formatted = new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
  return formatted.replace(',', '')
}

export const formatDateInputValue = (date: Date) => toLocalDateInput(date.getTime())

export const isBooleanInputType = (value: string) => BOOLEAN_INPUT_TYPES.has((value || '').toLowerCase())
export const isNumericInputType = (value: string) => NUMERIC_INPUT_TYPES.has((value || '').toLowerCase())

export const optionLabel = (value: OptimizerSelectOption) =>
  typeof value === 'boolean' ? (value ? 'True' : 'False') : String(value)

export const optionValueKey = (value: OptimizerSelectOption) => {
  if (typeof value === 'boolean') return `bool:${value ? 1 : 0}`
  if (typeof value === 'number') return `number:${value}`
  return `string:${value}`
}

export const normalizeSelectOption = (value: unknown): OptimizerSelectOption => {
  if (typeof value === 'boolean' || typeof value === 'number') return value
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    if (normalized === 'true') return true
    if (normalized === 'false') return false
  }
  return String(value)
}

export const toNumberValue = (value: unknown, fallback = 0) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : fallback
  }
  return fallback
}

export const buildSelectOptions = (input: InputSchemaItem): OptimizerSelectOption[] => {
  const inputType = resolveInputParamType(input)
  const rawOptions = getInputSelectOptions(
    inputType,
    input.options as Array<string | number | boolean> | undefined
  )
  if (rawOptions.length > 0) {
    const deduped: OptimizerSelectOption[] = []
    const seen = new Set<string>()
    for (const raw of rawOptions) {
      const option = normalizeSelectOption(raw)
      const key = optionValueKey(option)
      if (seen.has(key)) continue
      seen.add(key)
      deduped.push(option)
    }
    return deduped
  }

  if (inputType === 'timeframe') {
    return [...DEFAULT_TIMEFRAMES]
  }

  if (isBooleanInputType(inputType)) return [true, false]
  return []
}

export const createDefaultOverride = (input: InputSchemaItem): ParamOverride => {
  const inputType = resolveInputParamType(input)

  if (isNumericInputType(inputType) || inputType === 'price') {
    const base = toNumberValue(input.default_value, 1)
    const fallbackMin = Number.isFinite(base) ? base * 0.5 : 1
    const min = toNumberValue(input.min, fallbackMin)
    const max = toNumberValue(input.max, Number.isFinite(base) ? base * 2 : fallbackMin)
    const step = toNumberValue(input.step, 1)
    return { kind: 'numeric', enabled: true, min, max, step: Math.max(step, Number.EPSILON) }
  }

  const selectOptions = buildSelectOptions(input)
  if (selectOptions.length > 0) {
    const defaultValue = normalizeSelectOption(input.default_value)
    const defaultKey = optionValueKey(defaultValue)
    const hasDefault = selectOptions.some((option) => optionValueKey(option) === defaultKey)
    return { kind: 'select', enabled: true, options: hasDefault ? [defaultValue] : [selectOptions[0]] }
  }

  return { kind: 'readonly', enabled: false }
}

export const buildDefaultParamOverrides = (inputSchema: InputSchemaItem[]) => {
  const overrides: Record<string, ParamOverride> = {}
  for (const input of inputSchema) {
    overrides[input.id] = createDefaultOverride(input)
  }
  return overrides
}

export const buildParamOverridesFromRequest = (
  inputSchema: InputSchemaItem[],
  requestOverrides?: Record<string, ParamRangeOverride> | null
) => {
  const defaults = buildDefaultParamOverrides(inputSchema)
  if (!requestOverrides || Object.keys(requestOverrides).length === 0) {
    return defaults
  }

  const next: Record<string, ParamOverride> = {}

  for (const input of inputSchema) {
    const base = defaults[input.id]
    const requestOverride = requestOverrides[input.id]

    if (!requestOverride) {
      next[input.id] =
        base.kind === 'readonly'
          ? base
          : {
              ...base,
              enabled: false,
            }
      continue
    }

    if ('min' in requestOverride && base.kind === 'numeric') {
      next[input.id] = {
        kind: 'numeric',
        enabled: true,
        min: requestOverride.min,
        max: requestOverride.max,
        step: requestOverride.step,
      }
      continue
    }

    if ('options' in requestOverride && base.kind === 'select') {
      next[input.id] = {
        kind: 'select',
        enabled: true,
        options:
          requestOverride.options.length > 0
            ? requestOverride.options.map(normalizeSelectOption)
            : base.options,
      }
      continue
    }

    next[input.id] = base
  }

  return next
}

export const estimateNumericCount = (input: NumericParamOverride) => {
  if (!Number.isFinite(input.min) || !Number.isFinite(input.max) || !Number.isFinite(input.step)) return 0
  if (input.step <= 0 || input.max < input.min) return 0
  return Math.floor((input.max - input.min) / input.step) + 1
}

const formatLargeInteger = (value: bigint) => {
  if (value === 0n) return '0'
  const raw = value.toString()
  if (raw.length <= 15) return new Intl.NumberFormat('en-US').format(Number(raw))
  const exponent = raw.length - 1
  const mantissaDigits = raw.slice(0, 4)
  const decimal = mantissaDigits.slice(1).replace(/0+$/, '')
  const mantissa = decimal ? `${mantissaDigits[0]}.${decimal}` : mantissaDigits[0]
  return `${mantissa}e${exponent}`
}

export const formatPresetCount = (value: number | bigint) => {
  if (typeof value === 'bigint') return formatLargeInteger(value)
  if (!Number.isFinite(value)) return '--'
  if (value === 0) return '0'
  return new Intl.NumberFormat('en-US').format(Math.floor(value))
}

export const formatSignedMetric = (value: number | null | undefined, digits = 2, suffix = '') => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '--'
  return `${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)}${suffix}`
}

export const formatWinRate = (value: number | null | undefined) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '--'
  const normalized = value <= 1 ? value * 100 : value
  return `${normalized.toFixed(1)}%`
}

export const formatDurationMs = (value: number | null | undefined) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '--'
  const totalSeconds = Math.round(value / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) return `${hours}h ${minutes}m`
  if (minutes > 0) return `${minutes}m ${seconds}s`
  return `${seconds}s`
}

export const formatScheduleLookbackLabel = (lookback?: OptimizerRelativeRange | null) => {
  if (!lookback || !Number.isFinite(lookback.amount) || lookback.amount <= 0) return ''
  const suffix =
    lookback.unit === 'hour'
      ? 'h'
      : lookback.unit === 'day'
        ? 'd'
        : lookback.unit === 'week'
          ? 'w'
          : 'mo'
  return `Last ${lookback.amount}${suffix}`
}

export const formatDateRangeLabel = (
  range?: OptimizerRunRequestSummary['range'] | null,
  lookback?: OptimizerRunRequestSummary['lookback'] | null
) => {
  const lookbackLabel = formatScheduleLookbackLabel(lookback)
  if (lookbackLabel) return lookbackLabel
  if (!range?.from || !range?.to) return 'Open range'
  return `${formatDateTimeDisplay(toLocalDateInput(range.from))} - ${formatDateTimeDisplay(toLocalDateInput(range.to))}`
}

export const formatListLabel = (items: string[] | undefined, emptyLabel: string) => {
  if (!items || items.length === 0) return emptyLabel
  if (items.length <= 2) return items.join(', ')
  return `${items.slice(0, 2).join(', ')} +${items.length - 2}`
}

export const computeRunProgressValue = (run: Pick<OptimizerRunSummary, 'progress' | 'processed_configs' | 'total_configs'>) => {
  if (typeof run.progress === 'number' && Number.isFinite(run.progress)) return run.progress
  if (typeof run.processed_configs === 'number' && typeof run.total_configs === 'number' && run.total_configs > 0) {
    return run.processed_configs / run.total_configs
  }
  return null
}

export const estimateRunSpeed = (
  run: Pick<OptimizerRunSummary, 'started_at' | 'processed_configs' | 'total_configs' | 'eta_ms'>,
  now: number
) => {
  if (
    typeof run.eta_ms === 'number' &&
    run.eta_ms > 0 &&
    typeof run.total_configs === 'number' &&
    typeof run.processed_configs === 'number' &&
    run.total_configs > run.processed_configs
  ) {
    return (run.total_configs - run.processed_configs) / (run.eta_ms / 1000)
  }
  if (!run.started_at || typeof run.processed_configs !== 'number' || run.processed_configs <= 0) return null
  const elapsedSeconds = Math.max(0.001, (now - run.started_at) / 1000)
  return run.processed_configs / elapsedSeconds
}

export const estimateRunningEtaMs = (run: OptimizerRunSummary, now: number) => {
  const speed = estimateRunSpeed(run, now)
  if (speed == null || typeof run.total_configs !== 'number' || typeof run.processed_configs !== 'number' || run.total_configs <= run.processed_configs) {
    return null
  }
  return ((run.total_configs - run.processed_configs) / speed) * 1000
}

export const buildOptimizerOverrides = (
  inputSchema: InputSchemaItem[],
  paramOverrides: Record<string, ParamOverride>
): OptimizerPreparedOverrides => {
  const overrides: Record<string, ParamRangeOverride> = {}
  const enabled: Array<{ id: string; label: string; count: number }> = []
  const invalidReasons: string[] = []
  const inputById = new Map(inputSchema.map((input) => [input.id, input]))

  for (const [id, override] of Object.entries(paramOverrides)) {
    if (!override.enabled || override.kind === 'readonly') continue
    const input = inputById.get(id)
    const label = input?.title || id

    if (override.kind === 'numeric') {
      if (!Number.isFinite(override.min) || !Number.isFinite(override.max) || !Number.isFinite(override.step)) {
        invalidReasons.push(`${label}: enter finite min, max, and step values.`)
        continue
      }
      if (override.step <= 0) {
        invalidReasons.push(`${label}: step must be greater than 0.`)
        continue
      }
      if (override.max < override.min) {
        invalidReasons.push(`${label}: max must be greater than or equal to min.`)
        continue
      }
      const count = estimateNumericCount(override)
      if (count <= 0) {
        invalidReasons.push(`${label}: the selected numeric range produces 0 presets.`)
        continue
      }
      overrides[id] = { min: override.min, max: override.max, step: override.step }
      enabled.push({ id, label, count })
      continue
    }

    const inputType = input ? resolveInputParamType(input) : ''
    const selectedOptions =
      override.options.length > 0
        ? override.options
        : input && isBooleanInputType(inputType)
          ? [false]
          : []
    if (selectedOptions.length === 0) continue
    overrides[id] = { options: selectedOptions }
    enabled.push({ id, label, count: selectedOptions.length })
  }

  return { overrides, enabled, invalidReasons }
}

export const buildOptimizerSpaceEstimate = (
  enabled: Array<{ id: string; label: string; count: number }>,
  symbolCount: number,
  timeframeCount: number
): OptimizerSpaceEstimate => {
  const inputCombinations = enabled.length === 0 ? 0n : enabled.reduce((total, item) => total * BigInt(item.count), 1n)
  const marketSlots = BigInt(Math.max(0, symbolCount)) * BigInt(Math.max(0, timeframeCount))
  const totalConfigs = inputCombinations * marketSlots
  return {
    inputCombinations,
    marketSlots,
    totalConfigs,
    exceedsBackendLimit: totalConfigs > BACKEND_USIZE_MAX,
    isLarge: totalConfigs >= 1_000_000n,
    topDimensions: [...enabled].sort((lhs, rhs) => rhs.count - lhs.count || lhs.label.localeCompare(rhs.label)).slice(0, 8),
  }
}
