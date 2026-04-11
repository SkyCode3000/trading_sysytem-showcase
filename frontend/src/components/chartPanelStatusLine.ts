import type { InputSchema, PlotDef } from '../lib/api'
import type { SeriesPriceFormat } from './chartCanvas/priceFormat'

const latestNonNullValueCache = new WeakMap<(number | null)[], number | null>()

const getLatestNonNullValue = (values: (number | null)[]) => {
  if (latestNonNullValueCache.has(values)) {
    return latestNonNullValueCache.get(values) ?? null
  }
  let latest: number | null = null
  for (let i = values.length - 1; i >= 0; i -= 1) {
    const value = values[i]
    if (value !== null && value !== undefined) {
      latest = value
      break
    }
  }
  latestNonNullValueCache.set(values, latest)
  return latest
}

export const resolveStatusLineFormat = (
  mainPriceFormat: SeriesPriceFormat | null,
  precisionSetting: string | number | null | undefined
): SeriesPriceFormat | null => {
  if (precisionSetting === 'Default') return mainPriceFormat
  const precisionOverride = Number(precisionSetting)
  if (!Number.isFinite(precisionOverride)) return mainPriceFormat
  const precision = Math.max(0, Math.min(10, Math.round(precisionOverride)))
  return { minMove: Math.pow(10, -precision), precision }
}

export const buildStatusLineInputs = (
  enabled: boolean,
  inputsSchema: InputSchema[],
  values: Record<string, unknown>
) => {
  if (!enabled || !inputsSchema.length) return []
  return inputsSchema.map((input) => {
    const value = values[input.id] ?? input.default
    return {
      id: input.id,
      label: input.title || input.id,
      value: String(value),
    }
  })
}

export const buildStatusLineValues = (
  enabled: boolean,
  plots: PlotDef[] | undefined,
  plotValues: Record<string, (number | null)[]> | undefined,
  formatValue: (value: number) => string
) => {
  if (!enabled) return []
  const resolvedPlots = plots || []
  const resolvedPlotValues = plotValues || {}
  return resolvedPlots
    .map((plot) => {
      const values = resolvedPlotValues[plot.id]
      if (!values || values.length === 0) return null
      const latest = getLatestNonNullValue(values)
      if (latest === null || latest === undefined) return null
      return {
        id: plot.id,
        label: plot.title,
        value: formatValue(latest),
      }
    })
    .filter((item): item is { id: string; label: string; value: string } => Boolean(item))
}
