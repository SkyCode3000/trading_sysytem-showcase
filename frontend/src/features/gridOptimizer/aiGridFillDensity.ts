import type { InputSchemaItem } from '../../lib/api'
import { resolveInputParamType } from '../../lib/pineInputs'
import type { ParamOverride } from './types'
import { estimateNumericCount, isNumericInputType } from './utils'

export const AI_GRID_MAX_NUMERIC_POINTS = 41

const AI_GRID_TARGET_MIN_INPUT_COMBINATIONS = 500
const AI_GRID_TARGET_PREFERRED_INPUT_COMBINATIONS = 2_000
const AI_GRID_TARGET_MAX_INPUT_COMBINATIONS = 8_000
const AI_GRID_TARGET_MAX_TOTAL_CONFIGS = 50_000
const AI_GRID_TARGET_MAX_ENABLED_PARAMS = 6

export type AiGridFillTarget = {
  minInputCombinations: number
  preferredInputCombinations: number
  maxInputCombinations: number
  marketSlots: number
  maxTotalConfigs: number
}

const clampNumber = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max)

const integerLikeInput = (input: InputSchemaItem) => /int|integer/i.test(resolveInputParamType(input))

export function buildAiGridFillTarget(scope: { symbols: string[]; timeframes: string[] }): AiGridFillTarget {
  const marketSlots = Math.max(1, scope.symbols.length || 1) * Math.max(1, scope.timeframes.length || 1)
  const maxByTotalConfigs = Math.max(1, Math.floor(AI_GRID_TARGET_MAX_TOTAL_CONFIGS / marketSlots))
  const maxInputCombinations = Math.min(AI_GRID_TARGET_MAX_INPUT_COMBINATIONS, maxByTotalConfigs)
  const minInputCombinations = Math.min(
    AI_GRID_TARGET_MIN_INPUT_COMBINATIONS,
    Math.max(1, Math.floor(maxInputCombinations * 0.35))
  )
  const preferredInputCombinations = clampNumber(
    AI_GRID_TARGET_PREFERRED_INPUT_COMBINATIONS,
    minInputCombinations,
    maxInputCombinations
  )

  return {
    minInputCombinations,
    preferredInputCombinations,
    maxInputCombinations,
    marketSlots,
    maxTotalConfigs: AI_GRID_TARGET_MAX_TOTAL_CONFIGS,
  }
}

export const countOverrideCombinations = (override: ParamOverride) => {
  if (!override.enabled || override.kind === 'readonly') return 0
  if (override.kind === 'numeric') return estimateNumericCount(override)
  return override.options.length
}

export const countParamOverridesCombinations = (overrides: Record<string, ParamOverride>) => {
  let enabledCount = 0
  let total = 1

  for (const override of Object.values(overrides)) {
    const count = countOverrideCombinations(override)
    if (count <= 0) continue
    enabledCount += 1
    total = Math.min(Number.MAX_SAFE_INTEGER, total * count)
  }

  return enabledCount === 0 ? 0 : total
}

export const countEnabledGridOverrides = (overrides: Record<string, ParamOverride>) =>
  Object.values(overrides).filter((override) => override.enabled && override.kind !== 'readonly').length

const numericStepForPointCount = (
  override: Extract<ParamOverride, { kind: 'numeric' }>,
  pointCount: number,
  integerLike: boolean
) => {
  if (override.max <= override.min || pointCount <= 1) return override.step
  const rawStep = Math.max((override.max - override.min) / (pointCount - 1), Number.EPSILON)
  return integerLike ? Math.max(1, Math.ceil(rawStep)) : rawStep
}

const setNumericPointCount = (
  override: Extract<ParamOverride, { kind: 'numeric' }>,
  pointCount: number,
  integerLike: boolean
): Extract<ParamOverride, { kind: 'numeric' }> => ({
  ...override,
  step: numericStepForPointCount(override, pointCount, integerLike),
})

const selectedNumericEntries = (
  inputSchema: InputSchemaItem[],
  overrides: Record<string, ParamOverride>
) => {
  const inputById = new Map(inputSchema.map((input) => [input.id, input]))
  return Object.entries(overrides)
    .map(([id, override]) => {
      const input = inputById.get(id)
      if (!input || !override.enabled || override.kind !== 'numeric') return null
      return {
        id,
        input,
        override,
        count: estimateNumericCount(override),
      }
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
}

const reduceGridToTarget = (
  inputSchema: InputSchemaItem[],
  overrides: Record<string, ParamOverride>,
  target: AiGridFillTarget
) => {
  let total = countParamOverridesCombinations(overrides)

  while (total > target.maxInputCombinations) {
    const candidates = selectedNumericEntries(inputSchema, overrides)
      .filter((item) => item.count > 1)
      .map((item) => {
        const otherCombinations = total / item.count
        const minPoints = item.override.max > item.override.min ? 2 : 1
        const maxAllowedPoints = Math.floor(target.maxInputCombinations / otherCombinations)
        const nextPoints = Math.max(minPoints, Math.min(item.count - 1, maxAllowedPoints))
        const nextOverride = setNumericPointCount(item.override, nextPoints, integerLikeInput(item.input))
        const nextCount = estimateNumericCount(nextOverride)
        return { ...item, nextCount, nextOverride }
      })
      .filter((item) => item.nextCount < item.count)
      .sort((lhs, rhs) => rhs.count - lhs.count)

    const candidate = candidates[0]
    if (!candidate) break

    overrides[candidate.id] = candidate.nextOverride
    const nextTotal = countParamOverridesCombinations(overrides)
    if (nextTotal >= total) break
    total = nextTotal
  }
}

const createNumericExpansionOverride = (
  input: InputSchemaItem,
  fallback: ParamOverride,
  requestedPoints: number
) => {
  if (fallback.kind !== 'numeric' || fallback.max <= fallback.min) return null
  const pointCount = clampNumber(Math.round(requestedPoints), 2, AI_GRID_MAX_NUMERIC_POINTS)
  return setNumericPointCount(
    {
      ...fallback,
      enabled: true,
    },
    pointCount,
    integerLikeInput(input)
  )
}

const expandGridToTarget = (
  inputSchema: InputSchemaItem[],
  overrides: Record<string, ParamOverride>,
  defaults: Record<string, ParamOverride>,
  target: AiGridFillTarget
) => {
  let total = countParamOverridesCombinations(overrides)

  while (total > 0 && total < target.minInputCombinations) {
    const numericCandidates = selectedNumericEntries(inputSchema, overrides)
      .filter((item) => item.override.max > item.override.min && item.count < AI_GRID_MAX_NUMERIC_POINTS)
      .map((item) => {
        const otherCombinations = total / Math.max(1, item.count)
        const maxAllowedPoints = Math.floor(target.maxInputCombinations / otherCombinations)
        const neededPoints = Math.ceil(target.minInputCombinations / otherCombinations)
        const nextPoints = clampNumber(
          Math.max(item.count + 1, neededPoints),
          item.count + 1,
          Math.min(AI_GRID_MAX_NUMERIC_POINTS, Math.max(item.count + 1, maxAllowedPoints))
        )
        const nextOverride = setNumericPointCount(item.override, nextPoints, integerLikeInput(item.input))
        const nextCount = estimateNumericCount(nextOverride)
        return { ...item, nextCount, nextOverride }
      })
      .filter((item) => item.nextCount > item.count)
      .sort((lhs, rhs) => rhs.nextCount / rhs.count - lhs.nextCount / lhs.count)

    const candidate = numericCandidates[0]
    if (candidate) {
      overrides[candidate.id] = candidate.nextOverride
      const nextTotal = countParamOverridesCombinations(overrides)
      if (nextTotal <= total) break
      total = nextTotal
      continue
    }

    if (countEnabledGridOverrides(overrides) >= AI_GRID_TARGET_MAX_ENABLED_PARAMS) break

    const expansionInput = inputSchema.find((input) => {
      const existing = overrides[input.id]
      const fallback = defaults[input.id]
      const inputType = resolveInputParamType(input)
      return (
        (!existing || !existing.enabled) &&
        fallback?.kind === 'numeric' &&
        fallback.max > fallback.min &&
        (isNumericInputType(inputType) || inputType === 'price')
      )
    })
    if (!expansionInput) break

    const requestedPoints = clampNumber(
      Math.ceil(target.minInputCombinations / Math.max(1, total)),
      2,
      AI_GRID_MAX_NUMERIC_POINTS
    )
    const expansion = createNumericExpansionOverride(
      expansionInput,
      defaults[expansionInput.id],
      requestedPoints
    )
    if (!expansion) break

    overrides[expansionInput.id] = expansion
    const nextTotal = countParamOverridesCombinations(overrides)
    if (nextTotal <= total) break
    total = nextTotal
  }
}

export const tuneGridToTarget = (
  inputSchema: InputSchemaItem[],
  overrides: Record<string, ParamOverride>,
  defaults: Record<string, ParamOverride>,
  target: AiGridFillTarget
) => {
  reduceGridToTarget(inputSchema, overrides, target)
  expandGridToTarget(inputSchema, overrides, defaults, target)
  reduceGridToTarget(inputSchema, overrides, target)
}
