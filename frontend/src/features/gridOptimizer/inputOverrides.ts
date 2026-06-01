import type { InputSchemaItem, ParamRangeOverride } from '../../lib/api'
import { getInputSelectOptions, resolveInputLabel, resolveInputParamType } from '../../lib/pineInputs'
import type {
  NumericParamOverride,
  OptimizerPreparedOverrides,
  OptimizerSelectOption,
  OptimizerSpaceEstimate,
  ParamOverride,
} from './types'
import { DEFAULT_TIMEFRAMES } from './optimizerConstants'

const BOOLEAN_INPUT_TYPES = new Set(['bool', 'boolean'])
const NUMERIC_INPUT_TYPES = new Set(['int', 'integer', 'float', 'float64', 'number'])
const BACKEND_USIZE_MAX = 18_446_744_073_709_551_615n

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
    return { kind: 'numeric', enabled: true, min, max, step: Math.max(step, Number.EPSILON), fixedValue: base }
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
      const isFixedValue = requestOverride.min === requestOverride.max
      next[input.id] = {
        kind: 'numeric',
        enabled: !isFixedValue,
        min: requestOverride.min,
        max: requestOverride.max,
        step: requestOverride.step,
        fixedValue:
          isFixedValue
            ? requestOverride.min
            : base.fixedValue,
      }
      continue
    }

    if ('options' in requestOverride && base.kind === 'select') {
      const nextOptions =
        requestOverride.options.length > 0
          ? requestOverride.options.map(normalizeSelectOption)
          : base.options
      next[input.id] = {
        kind: 'select',
        enabled: nextOptions.length > 1,
        options: nextOptions,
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
  return Math.floor((input.max - input.min) / input.step + 1e-9) + 1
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
    if (override.kind === 'readonly') continue
    const input = inputById.get(id)
    const label = input ? resolveInputLabel(input) : id

    if (override.kind === 'numeric') {
      if (!override.enabled) {
        if (!Number.isFinite(override.fixedValue)) {
          invalidReasons.push(`${label}: enter a finite fixed value.`)
          continue
        }
        const defaultValue = input ? toNumberValue(input.default_value, override.fixedValue) : override.fixedValue
        if (Math.abs(override.fixedValue - defaultValue) <= Number.EPSILON) continue
        overrides[id] = { min: override.fixedValue, max: override.fixedValue, step: 1 }
        continue
      }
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
    const effectiveOptions = override.enabled ? selectedOptions : selectedOptions.slice(0, 1)
    if (!override.enabled && input) {
      const defaultKey = optionValueKey(normalizeSelectOption(input.default_value))
      if (effectiveOptions.length === 1 && optionValueKey(effectiveOptions[0]) === defaultKey) continue
    }
    overrides[id] = { options: effectiveOptions }
    if (override.enabled) {
      enabled.push({ id, label, count: selectedOptions.length })
    }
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
