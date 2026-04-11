import type { PlotDef } from '../../lib/api'
import {
  MAX_DECIMALS,
  normalizePrecision,
  trimTrailingZeros,
} from './pricePrecision'
import type { SeriesPriceFormat } from './priceFormatTypes'

export const resolvePlotPriceFormat = (
  plot: PlotDef,
  paneIndex: number,
  mainFormat: SeriesPriceFormat | null,
  precisionOverride?: number | null
): SeriesPriceFormat | null => {
  if (precisionOverride !== null && precisionOverride !== undefined && Number.isFinite(precisionOverride)) {
    const precision = normalizePrecision(precisionOverride)
    const minMove = Math.pow(10, -precision)
    return { minMove, precision }
  }
  if (paneIndex === 0) return mainFormat
  if (plot.precision === null || plot.precision === undefined) return null
  const precision = normalizePrecision(plot.precision)
  const minMove = Math.pow(10, -precision)
  return { minMove, precision }
}

export const buildPriceFormatOptions = (format: SeriesPriceFormat | null) =>
  format
    ? {
        priceFormat: {
          type: 'price' as const,
          minMove: format.minMove,
          precision: format.precision,
        },
      }
    : {}

export const roundToStep = (value: number, step: number) => {
  if (!Number.isFinite(step) || step <= 0) return value
  const rounded = Math.round(value / step) * step
  return Math.abs(rounded) < 1e-12 ? 0 : rounded
}

export const formatPriceValue = (value: number, format: SeriesPriceFormat | null) => {
  if (!Number.isFinite(value)) return String(value)
  if (!format) return trimTrailingZeros(value.toFixed(MAX_DECIMALS))
  const rounded = roundToStep(value, format.minMove)
  return rounded.toFixed(format.precision)
}
