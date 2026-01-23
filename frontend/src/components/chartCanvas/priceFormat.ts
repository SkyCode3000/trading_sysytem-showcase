import type { PlotDef, Syminfo } from '../../lib/api'
import type { OhlcvBar } from '../../store/appStore'

export type SeriesPriceFormat = {
  minMove: number
  precision: number
}

const SAMPLE_LIMIT = 300
const MAX_DECIMALS = 8

const normalizePrecision = (precision: number) => {
  if (!Number.isFinite(precision)) return 0
  const rounded = Math.round(precision)
  if (rounded < 0) return 0
  return Math.min(rounded, 10)
}

const precisionFromPricescale = (pricescale: number) => {
  if (!Number.isFinite(pricescale) || pricescale <= 0) return null
  const log10 = Math.log10(pricescale)
  if (!Number.isFinite(log10)) return null
  const rounded = Math.round(log10)
  const pow = Math.pow(10, rounded)
  if (!Number.isFinite(pow) || Math.abs(pow - pricescale) > 1e-6) return null
  return normalizePrecision(rounded)
}

const precisionFromMinMove = (minMove: number) => {
  if (!Number.isFinite(minMove) || minMove <= 0) return null
  const fixed = minMove.toFixed(12)
  const trimmed = fixed.replace(/0+$/, '').replace(/\.$/, '')
  const dot = trimmed.indexOf('.')
  if (dot === -1) return 0
  return normalizePrecision(trimmed.length - dot - 1)
}

const decimalsFromValue = (value: number) => {
  if (!Number.isFinite(value)) return 0
  const fixed = value.toFixed(MAX_DECIMALS)
  const trimmed = fixed.replace(/0+$/, '').replace(/\.$/, '')
  const dot = trimmed.indexOf('.')
  if (dot === -1) return 0
  return trimmed.length - dot - 1
}

const trimTrailingZeros = (value: string) => value.replace(/0+$/, '').replace(/\.$/, '')

const collectSampleValues = (bars: OhlcvBar[]) => {
  if (!bars.length) return []
  const sample = bars.length > SAMPLE_LIMIT ? bars.slice(-SAMPLE_LIMIT) : bars
  const values: number[] = []
  for (const bar of sample) {
    const candidates = [bar.open, bar.high, bar.low, bar.close]
    for (const value of candidates) {
      if (!Number.isFinite(value)) continue
      values.push(value)
    }
  }
  return values
}

const alignmentScore = (values: number[], step: number) => {
  if (!values.length || !Number.isFinite(step) || step <= 0) return 0
  const tolerance = Math.max(step * 1e-6, 1e-9)
  let aligned = 0
  for (const value of values) {
    const rounded = Math.round(value / step) * step
    if (Math.abs(value - rounded) <= tolerance) {
      aligned += 1
    }
  }
  return aligned / values.length
}

const inferMinMoveFromBars = (bars: OhlcvBar[]) => {
  if (!bars.length) return null
  const sample = bars.length > SAMPLE_LIMIT ? bars.slice(-SAMPLE_LIMIT) : bars
  const values: number[] = []
  let maxDecimals = 0
  for (const bar of sample) {
    const candidates = [bar.open, bar.high, bar.low, bar.close]
    for (const value of candidates) {
      if (!Number.isFinite(value)) continue
      values.push(value)
      const decimals = decimalsFromValue(value)
      if (decimals > maxDecimals) maxDecimals = decimals
    }
  }
  if (!values.length) return null
  const scale = Math.pow(10, Math.min(MAX_DECIMALS, maxDecimals))
  const scaled = Array.from(new Set(values.map((value) => Math.round(value * scale)))).sort(
    (a, b) => a - b
  )
  if (scaled.length < 2) {
    if (!Number.isFinite(scale) || scale <= 0) return null
    return 1 / scale
  }
  let minDiff = Infinity
  for (let i = 1; i < scaled.length; i += 1) {
    const diff = scaled[i] - scaled[i - 1]
    if (diff > 0 && diff < minDiff) minDiff = diff
  }
  if (!Number.isFinite(minDiff) || minDiff <= 0) {
    if (!Number.isFinite(scale) || scale <= 0) return null
    return 1 / scale
  }
  return minDiff / scale
}

export const resolveSyminfoPriceFormat = (
  syminfo?: Syminfo | null
): SeriesPriceFormat | null => {
  if (!syminfo) return null
  const mintick = syminfo.mintick ?? null
  if (Number.isFinite(mintick) && mintick && mintick > 0) {
    const precision = precisionFromMinMove(mintick) ?? 2
    return { minMove: mintick, precision }
  }
  const pricescale = syminfo.pricescale ?? null
  const minmove = syminfo.minmove ?? null
  if (Number.isFinite(pricescale) && Number.isFinite(minmove) && pricescale && minmove) {
    const minMove = minmove / pricescale
    if (Number.isFinite(minMove) && minMove > 0) {
      const precision =
        precisionFromPricescale(pricescale) ?? precisionFromMinMove(minMove) ?? 2
      return { minMove, precision }
    }
  }
  return null
}

export const resolveMainPriceFormat = (
  syminfo: Syminfo | null | undefined,
  bars: OhlcvBar[]
): SeriesPriceFormat | null => {
  const fromSyminfo = resolveSyminfoPriceFormat(syminfo)
  const minMoveFromBars = inferMinMoveFromBars(bars)
  const fromBars =
    minMoveFromBars && minMoveFromBars > 0
      ? { minMove: minMoveFromBars, precision: precisionFromMinMove(minMoveFromBars) ?? 2 }
      : null

  if (!fromSyminfo) return fromBars
  if (!fromBars) return fromSyminfo

  const values = collectSampleValues(bars)
  if (!values.length) return fromSyminfo

  const syminfoScore = alignmentScore(values, fromSyminfo.minMove)
  const barsScore = alignmentScore(values, fromBars.minMove)

  if (syminfoScore >= 0.98 && syminfoScore >= barsScore - 0.01) {
    return fromSyminfo
  }
  if (barsScore >= 0.98) {
    return fromBars
  }
  return syminfoScore >= barsScore ? fromSyminfo : fromBars
}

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
