import type { AiChatRequestMessage, InputSchemaItem } from '../../lib/api'
import { resolveInputParamType } from '../../lib/pineInputs'
import type { OptimizerSelectOption, ParamOverride } from './types'
import {
  buildDefaultParamOverrides,
  buildSelectOptions,
  isNumericInputType,
  normalizeSelectOption,
  optionValueKey,
} from './utils'

const MAX_AI_NUMERIC_POINTS = 9

type AiGridFillScope = {
  symbols: string[]
  timeframes: string[]
  rangeFrom: string
  rangeTo: string
  sortBy: string
  topK: number
}

type AiGridFillPromptOptions = {
  scriptName: string
  inputSchema: InputSchemaItem[]
  scope: AiGridFillScope
}

type AiGridFillParamSuggestion = {
  id?: unknown
  enabled?: unknown
  min?: unknown
  max?: unknown
  step?: unknown
  options?: unknown
}

type AiGridFillApplyResult = {
  enabledCount: number
  overrides: Record<string, ParamOverride>
  summary: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const toFiniteNumber = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

const asBoolean = (value: unknown, fallback = true) =>
  typeof value === 'boolean' ? value : fallback

const compactInputSchema = (inputSchema: InputSchemaItem[]) =>
  inputSchema.map((input) => ({
    id: input.id,
    title: input.title,
    type: resolveInputParamType(input),
    default: input.default_value,
    min: input.min,
    max: input.max,
    step: input.step,
    options: input.options,
  }))

export function buildAiGridFillMessages({
  scriptName,
  inputSchema,
  scope,
}: AiGridFillPromptOptions): AiChatRequestMessage[] {
  const payload = {
    task: 'Fill a safe optimizer parameter grid for a Pine strategy scan.',
    script_name: scriptName,
    scope,
    rules: [
      'Return JSON only. No markdown.',
      'Choose only important strategy parameters.',
      'Prefer 2 to 5 enabled parameters.',
      'Target a safe local/coarse grid under about 2000 input combinations.',
      'For numeric params return min, max, step.',
      'For enum/bool/timeframe params return options.',
      'Use only ids from inputs.',
      'Do not include readonly/color/source params unless they have explicit options.',
    ],
    response_schema: {
      summary: 'short explanation',
      params: [
        {
          id: 'input_id',
          enabled: true,
          min: 1,
          max: 10,
          step: 1,
          options: ['optional for select inputs'],
        },
      ],
    },
    inputs: compactInputSchema(inputSchema),
  }

  return [
    {
      role: 'system',
      content:
        'You are a cautious quant optimization assistant. Produce compact JSON for an optimizer grid. Never return prose outside JSON.',
    },
    {
      role: 'user',
      content: JSON.stringify(payload),
    },
  ]
}

export function parseAiGridFillJson(content: string): unknown {
  const trimmed = content.trim()
  try {
    return JSON.parse(trimmed)
  } catch {
    const start = trimmed.indexOf('{')
    const end = trimmed.lastIndexOf('}')
    if (start < 0 || end <= start) {
      throw new Error('AI did not return a JSON grid')
    }
    return JSON.parse(trimmed.slice(start, end + 1))
  }
}

const readParamSuggestions = (value: unknown): AiGridFillParamSuggestion[] => {
  if (!isRecord(value)) return []
  const rawParams =
    value.params ??
    value.parameters ??
    value.overrides ??
    (isRecord(value.grid) ? value.grid.params ?? value.grid.inputs : undefined)

  if (Array.isArray(rawParams)) {
    return rawParams.filter(isRecord)
  }

  if (isRecord(rawParams)) {
    return Object.entries(rawParams)
      .filter(([, suggestion]) => isRecord(suggestion))
      .map(([id, suggestion]) => ({ ...(suggestion as Record<string, unknown>), id }))
  }

  return []
}

const disabledDefaultOverrides = (inputSchema: InputSchemaItem[]) => {
  const defaults = buildDefaultParamOverrides(inputSchema)
  const next: Record<string, ParamOverride> = {}
  for (const input of inputSchema) {
    const fallback = defaults[input.id]
    next[input.id] =
      fallback.kind === 'readonly'
        ? fallback
        : {
            ...fallback,
            enabled: false,
          }
  }
  return next
}

const normalizeNumericSuggestion = (
  input: InputSchemaItem,
  fallback: ParamOverride,
  suggestion: AiGridFillParamSuggestion,
): ParamOverride | null => {
  if (fallback.kind !== 'numeric') return null
  const inputType = resolveInputParamType(input)
  const integerLike = /int|integer/i.test(inputType)
  let min = toFiniteNumber(suggestion.min) ?? fallback.min
  let max = toFiniteNumber(suggestion.max) ?? fallback.max
  let step = toFiniteNumber(suggestion.step) ?? fallback.step

  if (max < min) {
    const previousMin = min
    min = max
    max = previousMin
  }

  if (integerLike) {
    min = Math.round(min)
    max = Math.round(max)
    step = Math.max(1, Math.round(step))
  }

  if (!Number.isFinite(step) || step <= 0) {
    step = integerLike ? 1 : Math.max(Math.abs(max - min) / 4, Number.EPSILON)
  }

  const count = Math.floor((max - min) / step) + 1
  if (count > MAX_AI_NUMERIC_POINTS && max > min) {
    step = (max - min) / (MAX_AI_NUMERIC_POINTS - 1)
    if (integerLike) step = Math.max(1, Math.ceil(step))
  }

  return {
    kind: 'numeric',
    enabled: asBoolean(suggestion.enabled, true),
    min,
    max,
    step,
  }
}

const normalizeSelectSuggestion = (
  input: InputSchemaItem,
  fallback: ParamOverride,
  suggestion: AiGridFillParamSuggestion,
): ParamOverride | null => {
  if (fallback.kind !== 'select') return null
  const availableOptions = buildSelectOptions(input)
  const availableKeys = new Set(availableOptions.map(optionValueKey))
  const rawOptions = Array.isArray(suggestion.options) ? suggestion.options : []
  const options = rawOptions
    .map(normalizeSelectOption)
    .filter((option): option is OptimizerSelectOption => availableKeys.has(optionValueKey(option)))
    .filter((option, index, values) =>
      values.findIndex((candidate) => optionValueKey(candidate) === optionValueKey(option)) === index
    )

  return {
    kind: 'select',
    enabled: asBoolean(suggestion.enabled, true),
    options: options.length > 0 ? options : fallback.options,
  }
}

export function applyAiGridFillSuggestion(
  inputSchema: InputSchemaItem[],
  suggestion: unknown,
): AiGridFillApplyResult {
  const defaults = buildDefaultParamOverrides(inputSchema)
  const next = disabledDefaultOverrides(inputSchema)
  const inputById = new Map(inputSchema.map((input) => [input.id, input]))
  const suggestions = readParamSuggestions(suggestion)
  let enabledCount = 0

  for (const item of suggestions) {
    const id = typeof item.id === 'string' ? item.id : ''
    const input = inputById.get(id)
    const fallback = defaults[id]
    if (!input || !fallback) continue

    const inputType = resolveInputParamType(input)
    const normalized = isNumericInputType(inputType) || inputType === 'price'
      ? normalizeNumericSuggestion(input, fallback, item)
      : normalizeSelectSuggestion(input, fallback, item)
    if (!normalized) continue

    next[id] = normalized
    if (normalized.enabled && normalized.kind !== 'readonly') enabledCount += 1
  }

  if (enabledCount === 0) {
    throw new Error('AI did not produce any usable grid parameters')
  }

  const summary =
    isRecord(suggestion) && typeof suggestion.summary === 'string' && suggestion.summary.trim()
      ? suggestion.summary.trim()
      : `AI filled ${enabledCount} scan parameter${enabledCount === 1 ? '' : 's'}.`

  return {
    enabledCount,
    overrides: next,
    summary,
  }
}
