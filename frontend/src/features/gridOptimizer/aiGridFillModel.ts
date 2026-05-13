import type { AiChatRequestMessage, InputSchemaItem } from '../../lib/api'
import { resolveInputParamType } from '../../lib/pineInputs'
import {
  AI_GRID_MAX_NUMERIC_POINTS,
  buildAiGridFillTarget,
  countEnabledGridOverrides,
  countParamOverridesCombinations,
  tuneGridToTarget,
} from './aiGridFillDensity'
import type { AiGridFillTarget } from './aiGridFillDensity'
import type { OptimizerSelectOption, ParamOverride } from './types'
import {
  buildDefaultParamOverrides,
  buildSelectOptions,
  isNumericInputType,
  normalizeSelectOption,
  optionValueKey,
} from './utils'

export type { AiGridFillTarget } from './aiGridFillDensity'
export {
  buildAiGridFillTarget,
  countOverrideCombinations,
  countParamOverridesCombinations,
} from './aiGridFillDensity'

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
  scriptCode?: string
  inputSchema: InputSchemaItem[]
  scope: AiGridFillScope
  target?: AiGridFillTarget
}

type AiGridFillParamSuggestion = {
  id?: unknown
  input_id?: unknown
  param_id?: unknown
  name?: unknown
  title?: unknown
  label?: unknown
  parameter?: unknown
  enabled?: unknown
  min?: unknown
  max?: unknown
  step?: unknown
  options?: unknown
}

type AiGridFillApplyResult = {
  enabledCount: number
  inputCombinations: number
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

const formatCount = (value: number) =>
  Number.isFinite(value) ? new Intl.NumberFormat('en-US').format(Math.max(0, Math.round(value))) : 'many'

const DEFAULT_AI_GRID_FILL_TARGET = buildAiGridFillTarget({ symbols: [], timeframes: [] })

const normalizeAliasKey = (value: unknown) =>
  String(value ?? '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[^a-z0-9%]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

const normalizedInputLabel = (input: InputSchemaItem) =>
  normalizeAliasKey(input.title ?? input.id)

const buildInputAliasMap = (inputSchema: InputSchemaItem[]) => {
  const aliases = new Map<string, string>()
  for (const input of inputSchema) {
    const keys = [
      input.id,
      input.title,
      normalizeAliasKey(input.id).replace(/\s+/g, ''),
      normalizeAliasKey(input.title),
      normalizeAliasKey(`${input.id} ${input.title ?? ''}`),
    ]
    for (const key of keys) {
      const normalized = normalizeAliasKey(key)
      if (normalized) aliases.set(normalized, input.id)
      const compact = normalized.replace(/\s+/g, '')
      if (compact) aliases.set(compact, input.id)
    }
  }
  return aliases
}

const suggestionInputAlias = (suggestion: AiGridFillParamSuggestion) => {
  const raw =
    suggestion.id ??
    suggestion.input_id ??
    suggestion.param_id ??
    suggestion.name ??
    suggestion.title ??
    suggestion.label ??
    suggestion.parameter
  return typeof raw === 'string' || typeof raw === 'number' ? String(raw) : ''
}

const resolveSuggestionInputId = (
  suggestion: AiGridFillParamSuggestion,
  inputById: Map<string, InputSchemaItem>,
  aliases: Map<string, string>,
) => {
  const raw = suggestionInputAlias(suggestion)
  if (!raw) return ''
  if (inputById.has(raw)) return raw
  const normalized = normalizeAliasKey(raw)
  return aliases.get(normalized) ?? aliases.get(normalized.replace(/\s+/g, '')) ?? ''
}

const numericInputLimit = (value: unknown): number | null => {
  const parsed = toFiniteNumber(value)
  return parsed !== null && Number.isFinite(parsed) ? parsed : null
}

const clampToInputLimits = (value: number, minLimit: number | null, maxLimit: number | null) =>
  Math.min(Math.max(value, minLimit ?? Number.NEGATIVE_INFINITY), maxLimit ?? Number.POSITIVE_INFINITY)

const expandQuantSafetyBand = (
  input: InputSchemaItem,
  min: number,
  max: number,
): { min: number; max: number } => {
  const label = normalizedInputLabel(input)
  const defaultValue = toFiniteNumber(input.default_value)
  const minLimit = numericInputLimit(input.min)
  const maxLimit = numericInputLimit(input.max)
  let nextMin = min
  let nextMax = max

  if (label.includes('offset') && label.includes('%')) {
    const lowAnchor = minLimit !== null && minLimit <= 0 ? 0 : Math.min(minLimit ?? min, 0.1)
    nextMin = Math.min(nextMin, lowAnchor)
  }

  if (label.includes('stop loss') && label.includes('%')) {
    const wideStop = Math.max(8, (defaultValue ?? 0.8) * 10)
    nextMin = Math.min(nextMin, minLimit ?? 0)
    nextMax = Math.max(nextMax, wideStop)
  }

  if (label.includes('time') && label.includes('stop') && label.includes('minute')) {
    nextMin = Math.min(nextMin, 0)
    nextMax = Math.max(nextMax, 1440)
  }

  return {
    min: clampToInputLimits(nextMin, minLimit, maxLimit),
    max: clampToInputLimits(nextMax, minLimit, maxLimit),
  }
}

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

const MAX_STRATEGY_SOURCE_CHARS = 12_000

export const compactStrategySourceForGridFill = (code?: string) => {
  const normalized = String(code ?? '')
    .replace(/\r\n/g, '\n')
    .trim()
  if (!normalized) {
    return {
      source: null,
      chars: 0,
      truncated: false,
    }
  }
  if (normalized.length <= MAX_STRATEGY_SOURCE_CHARS) {
    return {
      source: normalized,
      chars: normalized.length,
      truncated: false,
    }
  }

  const half = Math.floor((MAX_STRATEGY_SOURCE_CHARS - 96) / 2)
  return {
    source: `${normalized.slice(0, half).trimEnd()}\n\n/* source truncated for token budget */\n\n${normalized
      .slice(-half)
      .trimStart()}`,
    chars: normalized.length,
    truncated: true,
  }
}

export function buildAiGridFillMessages({
  scriptName,
  scriptCode,
  inputSchema,
  scope,
  target = buildAiGridFillTarget(scope),
}: AiGridFillPromptOptions): AiChatRequestMessage[] {
  const strategySource = compactStrategySourceForGridFill(scriptCode)
  const payload = {
    task: 'Fill a safe optimizer parameter grid for a Pine strategy scan.',
    script_name: scriptName,
    strategy_source: strategySource.source,
    strategy_source_meta: {
      included: Boolean(strategySource.source),
      chars: strategySource.chars,
      truncated: strategySource.truncated,
    },
    scope,
    target_grid_density: {
      min_input_combinations: target.minInputCombinations,
      preferred_input_combinations: target.preferredInputCombinations,
      max_input_combinations: target.maxInputCombinations,
      market_slots: target.marketSlots,
      max_total_configs: target.maxTotalConfigs,
    },
    allowed_input_ids: inputSchema.map((input) => input.id),
    rules: [
      'Return JSON only. No markdown.',
      'Use strategy_source to understand the actual entry, exit, risk, filter, and position-management logic before choosing parameters.',
      'Prefer inputs that directly affect strategy.entry, strategy.order, strategy.exit, strategy.close, risk controls, filters, or regime detection.',
      'CRITICAL: params[].id must be copied exactly from allowed_input_ids / inputs[].id.',
      'Never put input title, Pine variable name, display label, or translated label in params[].id.',
      'If unsure, choose fewer parameters but keep every params[].id exact.',
      'Choose only important strategy parameters.',
      'Prefer 2 to 6 enabled parameters.',
      'Final enabled grid must land between min_input_combinations and max_input_combinations whenever possible.',
      'Aim near preferred_input_combinations without exceeding max_input_combinations.',
      'If the grid would be below min_input_combinations, widen min/max ranges or reduce numeric step.',
      'Avoid single-value numeric params unless the parameter must be intentionally fixed.',
      'For numeric params return min, max, step.',
      'For enum/bool/timeframe params return options.',
      'For percent offset inputs include low values near 0.1%-0.5%; many valid limit strategies stop trading if the lower edge starts too high.',
      'For stop loss percent inputs include a wider tail up to roughly 8%-12% when allowed.',
      'For time stop minute inputs include 0 (disabled) and daily-scale values such as 1440 when allowed.',
      'Do not include readonly/color/source params unless they have explicit options.',
    ],
    response_schema: {
      summary: 'short explanation',
      estimated_input_combinations: target.preferredInputCombinations,
      params: [
        {
          id: inputSchema[0]?.id ?? 'copy_exact_id_from_allowed_input_ids',
          enabled: true,
          min: 1,
          max: 10,
          step: 1,
          options: ['optional for select inputs'],
        },
      ],
    },
    bad_examples: [
      { id: 'Entry Offset %', reason: 'title was used instead of exact id' },
      { id: 'percentEnter variable', reason: 'Pine variable/label was used instead of exact id' },
    ],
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

  const safetyBand = expandQuantSafetyBand(input, min, max)
  min = safetyBand.min
  max = safetyBand.max

  if (integerLike) {
    min = Math.round(min)
    max = Math.round(max)
    step = Math.max(1, Math.round(step))
  }

  if (!Number.isFinite(step) || step <= 0) {
    step = integerLike ? 1 : Math.max(Math.abs(max - min) / 4, Number.EPSILON)
  }

  const count = Math.floor((max - min) / step) + 1
  if (count > AI_GRID_MAX_NUMERIC_POINTS && max > min) {
    step = (max - min) / (AI_GRID_MAX_NUMERIC_POINTS - 1)
    if (integerLike) step = Math.max(1, Math.ceil(step))
  }

  return {
    kind: 'numeric',
    enabled: asBoolean(suggestion.enabled, true),
    min,
    max,
    step,
    fixedValue: fallback.fixedValue,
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

const gridPriorityScore = (input: InputSchemaItem) => {
  const label = normalizedInputLabel(input)
  let score = 0
  if (label.includes('entry')) score += 12
  if (label.includes('exit')) score += 11
  if (label.includes('stop')) score += 10
  if (label.includes('risk')) score += 9
  if (label.includes('offset')) score += 8
  if (label.includes('binding')) score += 13
  if (label.includes('price')) score += 10
  if (label.includes('source')) score += 4
  if (label.includes('length') || label.includes('period')) score += 7
  if (label.includes('filter') || label.includes('trend') || label.includes('regime')) score += 7
  if (label.includes('mode')) score += 5
  if (label.includes('color') || label.includes('display')) score -= 20
  return score
}

const isBooleanSelectOverride = (override: ParamOverride) =>
  override.kind === 'select' && override.options.every((option) => typeof option === 'boolean')

const fallbackCandidateScore = (input: InputSchemaItem, override: ParamOverride) => {
  const label = normalizedInputLabel(input)
  let score = gridPriorityScore(input)
  if (isBooleanSelectOverride(override)) score -= 12
  if (label.includes('short') && label.includes('mode')) score -= 8
  if (label.includes('one entry')) score -= 8
  if (label.includes('close based')) score -= 8
  return score
}

const numericStepFromInput = (input: InputSchemaItem, fallback = 1) =>
  Math.max(Math.abs(toFiniteNumber(input.step) ?? fallback), Number.EPSILON)

const quantFallbackNumericSuggestion = (input: InputSchemaItem) => {
  const label = normalizedInputLabel(input)
  const inputType = resolveInputParamType(input)
  const integerLike = /int|integer/i.test(inputType)
  const defaultValue = toFiniteNumber(input.default_value) ?? (integerLike ? 10 : 1)
  const minLimit = numericInputLimit(input.min)
  const maxLimit = numericInputLimit(input.max)
  const baseStep = numericStepFromInput(input, integerLike ? 1 : 0.1)

  const bounded = (value: number) => clampToInputLimits(value, minLimit, maxLimit)
  const withOrder = (min: number, max: number, step: number) => ({
    id: input.id,
    min: Math.min(bounded(min), bounded(max)),
    max: Math.max(bounded(min), bounded(max)),
    step: integerLike ? Math.max(1, Math.round(step)) : Math.max(step, Number.EPSILON),
  })

  if (label.includes('time') && label.includes('stop') && label.includes('minute')) {
    return withOrder(0, 2160, 720)
  }

  if (label.includes('stop loss') && label.includes('%')) {
    return withOrder(0, Math.max(8, defaultValue * 10), 1)
  }

  if (label.includes('entry') && label.includes('offset') && label.includes('%')) {
    return withOrder(0.1, Math.max(1.1, defaultValue * 0.9), 0.2)
  }

  if (label.includes('exit') && label.includes('offset') && label.includes('%')) {
    return withOrder(Math.max(0.1, defaultValue * 0.5), Math.max(2.8, defaultValue * 1.75), 0.4)
  }

  if (label.includes('offset') && label.includes('%')) {
    return withOrder(0.1, Math.max(3, defaultValue * 2), 0.1)
  }

  if (label.includes('%')) {
    return withOrder(Math.max(0, defaultValue * 0.5), Math.max(defaultValue * 1.75, defaultValue + baseStep), baseStep)
  }

  if (integerLike) {
    return withOrder(defaultValue - baseStep * 2, defaultValue + baseStep * 2, baseStep)
  }

  return withOrder(defaultValue - baseStep * 3, defaultValue + baseStep * 3, baseStep)
}

const quantFallbackSelectSuggestion = (input: InputSchemaItem, fallback: ParamOverride) => {
  if (fallback.kind !== 'select') return { id: input.id }
  const label = normalizedInputLabel(input)
  const availableOptions = buildSelectOptions(input)
  if (availableOptions.length === 0) return { id: input.id }

  if (label.includes('binding') || label.includes('source') || label.includes('price')) {
    const preferred = ['high', 'hl2', 'hlc3']
    const selected = preferred
      .map((value) => availableOptions.find((option) => optionValueKey(option) === optionValueKey(value)))
      .filter((option): option is OptimizerSelectOption => option !== undefined)
    if (selected.length > 0) return { id: input.id, options: selected }
  }

  return { id: input.id, options: fallback.options }
}

const quantFallbackSuggestionForInput = (input: InputSchemaItem, fallback: ParamOverride) =>
  fallback.kind === 'numeric'
    ? quantFallbackNumericSuggestion(input)
    : quantFallbackSelectSuggestion(input, fallback)

const buildFallbackGridSuggestion = (
  inputSchema: InputSchemaItem[],
  defaults: Record<string, ParamOverride>,
) => {
  const candidates = inputSchema
    .map((input, index) => ({
      input,
      index,
      override: defaults[input.id],
      score: fallbackCandidateScore(input, defaults[input.id]),
    }))
    .filter((item) => item.override && item.override.kind !== 'readonly')
    .sort((lhs, rhs) => rhs.score - lhs.score || lhs.index - rhs.index)
  const priorityCandidates = candidates.filter((item) => item.score > 0)
  const selected = (priorityCandidates.length > 0 ? priorityCandidates : candidates).slice(0, 6)

  return {
    summary: 'AI response could not be matched to exact input ids, so a safe local grid was generated from strategy inputs.',
    params: selected.map(({ input, override }) => quantFallbackSuggestionForInput(input, override)),
  }
}

export function applyAiGridFillSuggestion(
  inputSchema: InputSchemaItem[],
  suggestion: unknown,
  target: AiGridFillTarget = DEFAULT_AI_GRID_FILL_TARGET,
): AiGridFillApplyResult {
  const defaults = buildDefaultParamOverrides(inputSchema)
  const next = disabledDefaultOverrides(inputSchema)
  const inputById = new Map(inputSchema.map((input) => [input.id, input]))
  const aliases = buildInputAliasMap(inputSchema)
  const suggestions = readParamSuggestions(suggestion)
  let enabledCount = 0

  for (const item of suggestions) {
    const id = resolveSuggestionInputId(item, inputById, aliases)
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
    const fallbackSuggestion = buildFallbackGridSuggestion(inputSchema, defaults)
    if (fallbackSuggestion.params.length === 0) {
      throw new Error('AI did not produce any usable grid parameters')
    }
    return applyAiGridFillSuggestion(inputSchema, fallbackSuggestion, target)
  }

  tuneGridToTarget(inputSchema, next, defaults, target)
  enabledCount = countEnabledGridOverrides(next)
  const inputCombinations = countParamOverridesCombinations(next)

  const summary =
    isRecord(suggestion) && typeof suggestion.summary === 'string' && suggestion.summary.trim()
      ? suggestion.summary.trim()
      : `AI filled ${enabledCount} scan parameter${enabledCount === 1 ? '' : 's'}.`
  const densitySummary = `Grid: ${formatCount(inputCombinations)} input combinations (target ${formatCount(
    target.minInputCombinations
  )}-${formatCount(target.maxInputCombinations)}).`

  return {
    enabledCount,
    inputCombinations,
    overrides: next,
    summary: `${summary} ${densitySummary}`,
  }
}
