import type { InputSchemaItem, ParamRangeOverride } from '../../../lib/api'
import { SMART_RUN_MAX_CONFIGS } from './strategySmartRunPlanning'

export { SMART_RUN_MAX_CONFIGS }
const SMART_RUN_GRID_PARAM_LIMIT = 3
const SMART_GRID_UTILITY_LABEL_PATTERN =
  /\b(back\s*test|backtest|from|to|start|end|month|day|year|date|config)\b/i
const SMART_GRID_EXACT_UTILITY_LABELS = new Set(['from', 'to', 'month', 'day', 'year', 'date', 'config'])

export const buildSmartParamOverrides = (
  inputs: InputSchemaItem[],
  inferredTitles?: Map<string, string>,
) => {
  const candidates = inputs
    .map((input, index) => {
      if (isSmartGridUtilityInput(input, inferredTitles)) return null
      const override = numericOverrideForInput(input) ?? optionOverrideForInput(input)
      if (!override) return null
      const count = configCountForOverride(override)
      if (count <= 0) return null
      return {
        input,
        override,
        count,
        detail: formatOverrideDetail(input, override, inferredTitles),
        priority: smartGridInputPriority(override),
        index,
      }
    })
    .filter((candidate): candidate is NonNullable<typeof candidate> => Boolean(candidate))
    .sort((left, right) => left.priority - right.priority || left.index - right.index)
  const overrides: Record<string, ParamRangeOverride> = {}
  const gridDetails: string[] = []
  let totalConfigs = 1

  for (const candidate of candidates) {
    if (Object.keys(overrides).length >= SMART_RUN_GRID_PARAM_LIMIT) break
    const { count, detail, input, override } = candidate
    if (count <= 0 || totalConfigs * count > SMART_RUN_MAX_CONFIGS) continue
    overrides[input.id] = override
    gridDetails.push(detail)
    totalConfigs *= count
  }

  return { gridDetails, overrides, totalConfigs: Object.keys(overrides).length > 0 ? totalConfigs : 0 }
}

export const optimizerInputsForAiGrid = (
  inputs: InputSchemaItem[],
  inferredTitles?: Map<string, string>,
): InputSchemaItem[] =>
  inputs
    .filter((input) => !isSmartGridUtilityInput(input, inferredTitles))
    .map((input) => ({
      ...input,
      title: inputLabel(input, inferredTitles),
    }))

const numericOverrideForInput = (input: InputSchemaItem): ParamRangeOverride | null => {
  const type = input.param_type.toLowerCase()
  if (!['int', 'integer', 'float', 'float64', 'number'].includes(type)) return null

  const base = toFiniteNumber(input.default_value, 1)
  const rawStep = toFiniteNumber(
    input.step,
    type === 'int' || type === 'integer' ? 1 : Math.max(Math.abs(base) * 0.1, 0.1),
  )
  const step = Math.max(Math.abs(rawStep), Number.EPSILON)
  const minLimit = typeof input.min === 'number' && Number.isFinite(input.min) ? input.min : null
  const maxLimit = typeof input.max === 'number' && Number.isFinite(input.max) ? input.max : null
  const min = roundForStep(Math.max(minLimit ?? Number.NEGATIVE_INFINITY, base - step), step)
  const max = roundForStep(Math.min(maxLimit ?? Number.POSITIVE_INFINITY, base + step), step)

  if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) return null
  return { min, max, step }
}

const optionOverrideForInput = (input: InputSchemaItem): ParamRangeOverride | null => {
  const type = input.param_type.toLowerCase()
  if (type === 'bool' || type === 'boolean') {
    const defaultValue = input.default_value === false ? false : true
    return { options: [defaultValue, !defaultValue] }
  }

  const options = input.options?.filter(
    (option): option is string | number | boolean =>
      typeof option === 'string' || typeof option === 'number' || typeof option === 'boolean',
  )
  if (!options || options.length === 0 || options.length > 4) return null
  return { options }
}

const configCountForOverride = (override: ParamRangeOverride) => {
  if ('options' in override) return Math.max(1, override.options.length)
  if (override.step <= 0 || override.max < override.min) return 0
  return Math.floor((override.max - override.min) / override.step + 1e-9) + 1
}

const formatOverrideDetail = (
  input: InputSchemaItem,
  override: ParamRangeOverride,
  inferredTitles?: Map<string, string>,
) => {
  const label = inputLabel(input, inferredTitles)
  if ('options' in override) {
    return `${label}: ${override.options.map(String).join(', ')}`
  }
  return `${label}: ${override.min}..${override.max} step ${override.step}`
}

const isSmartGridUtilityInput = (
  input: InputSchemaItem,
  inferredTitles?: Map<string, string>,
) => {
  const label = inputLabel(input, inferredTitles)
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!label) return false
  return SMART_GRID_EXACT_UTILITY_LABELS.has(label.toLowerCase()) ||
    SMART_GRID_UTILITY_LABEL_PATTERN.test(label)
}

const inputLabel = (input: InputSchemaItem, inferredTitles?: Map<string, string>) =>
  String(input.title ?? '').trim() || inferredTitles?.get(input.id)?.trim() || input.id

const smartGridInputPriority = (override: ParamRangeOverride) => {
  if (!('options' in override)) return 0
  return override.options.every((option) => typeof option === 'boolean') ? 2 : 1
}

const toFiniteNumber = (value: unknown, fallback: number) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return fallback
}

const numericPlaces = (value: number) => {
  const text = String(value)
  const [, decimals = ''] = text.split('.')
  return Math.min(decimals.length, 6)
}

const roundForStep = (value: number, step: number) => {
  const places = Math.max(numericPlaces(value), numericPlaces(step))
  return Number(value.toFixed(Math.min(places, 6)))
}
