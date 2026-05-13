import type {
  InputSchemaItem,
  OptimizerGridPreset,
  OptimizerGridPresetScope,
  OptimizerGridPresetParamOverride,
  OptimizerRelativeRange,
} from '../../lib/api'
import type { OptimizerSelectOption, ParamOverride } from './types'
import {
  buildDefaultParamOverrides,
  buildSelectOptions,
  normalizeSelectOption,
  optionValueKey,
  parseDateInput,
  toLocalDateInput,
} from './utils'

const cloneParamOverride = (override: ParamOverride): ParamOverride => {
  if (override.kind === 'numeric') {
    return { ...override }
  }
  if (override.kind === 'select') {
    return { ...override, options: [...override.options] }
  }
  return { ...override }
}

export const cloneParamOverrides = (
  overrides: Record<string, ParamOverride>
): Record<string, ParamOverride> =>
  Object.fromEntries(
    Object.entries(overrides).map(([id, override]) => [id, cloneParamOverride(override)])
  )

export const serializeParamOverrides = (
  overrides: Record<string, ParamOverride>
): Record<string, OptimizerGridPresetParamOverride> =>
  Object.fromEntries(
    Object.entries(overrides).map(([id, override]) => {
      if (override.kind === 'numeric') {
        return [id, { ...override }]
      }
      if (override.kind === 'select') {
        return [id, { ...override, options: [...override.options] }]
      }
      return [id, { ...override }]
    })
  )

export const applyOptimizerGridPresetScope = (
  preset: OptimizerGridPreset | null | undefined,
  apply: (scope: OptimizerGridPresetScope) => void
) => {
  if (!preset?.scope) return
  if ((preset.scope.symbols?.length ?? 0) === 0 || (preset.scope.timeframes?.length ?? 0) === 0) {
    return
  }
  apply(preset.scope)
}

export const buildOptimizerPresetScopePayload = ({
  symbols,
  timeframes,
  rangeFrom,
  rangeTo,
  lookback,
  executionMode,
  sortBy,
  topK,
}: {
  symbols: string[]
  timeframes: string[]
  rangeFrom: string
  rangeTo: string
  lookback?: OptimizerRelativeRange | null
  executionMode: string
  sortBy: string
  topK: number
}): OptimizerGridPresetScope => {
  const from = parseDateInput(rangeFrom)
  const to = parseDateInput(rangeTo)
  return {
    symbols,
    timeframes,
    range: lookback ? null : from && to ? { from, to } : null,
    lookback: lookback ?? null,
    execution_mode: executionMode,
    sort_by: sortBy,
    top_k: topK,
  }
}

export const scopeToSelectionDraft = (scope: OptimizerGridPresetScope) => ({
  symbols: scope.symbols ?? [],
  timeframes: scope.timeframes ?? [],
  rangeFrom: scope.range?.from ? toLocalDateInput(scope.range.from) : '',
  rangeTo: scope.range?.to ? toLocalDateInput(scope.range.to) : '',
  lookback: scope.lookback ?? null,
  execMode: scope.execution_mode,
  sortBy: scope.sort_by,
  topK: scope.top_k,
})

const toBooleanNumberOrString = (value: unknown): OptimizerSelectOption | null => {
  if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
    return normalizeSelectOption(value)
  }
  return null
}

const applyPresetOverride = (
  input: InputSchemaItem,
  fallback: ParamOverride,
  preset: OptimizerGridPresetParamOverride | undefined
): ParamOverride => {
  if (!preset) return cloneParamOverride(fallback)

  if (fallback.kind === 'numeric' && preset.kind === 'numeric') {
    const min = Number.isFinite(preset.min) ? preset.min : fallback.min
    const max = Number.isFinite(preset.max) ? preset.max : fallback.max
    const step = Number.isFinite(preset.step) && preset.step > 0 ? preset.step : fallback.step
    return {
      kind: 'numeric',
      enabled: preset.enabled,
      min,
      max,
      step,
      fixedValue: Number.isFinite((preset as { fixedValue?: number }).fixedValue)
        ? (preset as { fixedValue: number }).fixedValue
        : min === max
          ? min
          : fallback.fixedValue,
    }
  }

  if (fallback.kind === 'select' && preset.kind === 'select') {
    const availableOptions = buildSelectOptions(input)
    const availableKeys = new Set(availableOptions.map((option) => optionValueKey(option)))
    const nextOptions = (preset.options ?? [])
      .map(toBooleanNumberOrString)
      .filter((value): value is OptimizerSelectOption => value !== null)
      .filter((value, index, values) => {
        const key = optionValueKey(value)
        return availableKeys.has(key) && values.findIndex((item) => optionValueKey(item) === key) === index
      })

    return {
      kind: 'select',
      enabled: preset.enabled,
      options: nextOptions.length > 0 ? nextOptions : [...fallback.options],
    }
  }

  if (fallback.kind === 'readonly') {
    return { kind: 'readonly', enabled: false }
  }

  return cloneParamOverride(fallback)
}

export const applyOptimizerGridPreset = (
  inputSchema: InputSchemaItem[],
  preset: OptimizerGridPreset | null | undefined
) => {
  const defaults = buildDefaultParamOverrides(inputSchema)
  if (!preset) return defaults

  const nextOverrides: Record<string, ParamOverride> = {}
  for (const input of inputSchema) {
    nextOverrides[input.id] = applyPresetOverride(
      input,
      defaults[input.id],
      preset.param_overrides[input.id]
    )
  }
  return nextOverrides
}

export const buildNextPresetName = (
  existingPresets: Array<{ name: string }>,
  baseLabel = 'Grid'
) => {
  const occupied = new Set(
    existingPresets
      .map((preset) => preset.name.trim().toLowerCase())
      .filter((name) => name.length > 0)
  )
  let index = 1
  while (occupied.has(`${baseLabel.toLowerCase()} ${index}`)) {
    index += 1
  }
  return `${baseLabel} ${index}`
}
