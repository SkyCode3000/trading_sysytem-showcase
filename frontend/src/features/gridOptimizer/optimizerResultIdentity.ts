import type { GridOptimizeRequest, GridResult } from '../../lib/api'

const stableValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(stableValue)
  if (!value || typeof value !== 'object') return value
  return Object.keys(value as Record<string, unknown>)
    .sort()
    .reduce<Record<string, unknown>>((acc, key) => {
      acc[key] = stableValue((value as Record<string, unknown>)[key])
      return acc
    }, {})
}

export const optimizerResultSignature = (result: GridResult) =>
  JSON.stringify({
    symbol: result.symbol,
    timeframe: result.timeframe,
    inputs: stableValue(result.inputs ?? {}),
  })

export const isNarrowExactVerificationRun = ({
  request,
  resultCount,
  totalConfigs,
}: {
  request: GridOptimizeRequest | null
  resultCount: number
  totalConfigs: number
}) =>
  request?.execution_mode === 'cpu' &&
  totalConfigs === 1 &&
  resultCount === 1
