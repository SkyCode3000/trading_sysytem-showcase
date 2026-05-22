import type { UTCTimestamp } from 'lightweight-charts'
import { FALLBACK_PALETTE } from '../../chart/theme'
import type { PlotDef, PlotType } from '../../lib/api'
import { clampShowLast, colorFromRgba, toTimestamp } from './helpers'

export type PlotPoint = {
  time: UTCTimestamp
  value?: number
  color?: string
  sourceValue?: number
}

export type PlotMarkerVerticalAnchor = 'price' | 'top' | 'bottom'

export type PlotMarkerVerticalPlacement = {
  anchor: PlotMarkerVerticalAnchor
  offsetPx: number
}

const LOCATION_ABOVEBAR = 0
const LOCATION_BELOWBAR = 1
const LOCATION_TOP = 2
const LOCATION_BOTTOM = 3
const LOCATION_ABSOLUTE = 4

const TEXT_MARKER_ABOVEBAR_OFFSET_MULTIPLIER = 2
const TEXT_MARKER_BELOWBAR_OFFSET_MULTIPLIER = 2.8
const FALLBACK_FUTURE_BAR_STEP_MS = 60_000

const isMarkerLocationPlot = (plot: PlotDef): boolean =>
  plot.plot_type === 'Circle' && plot.location !== null && plot.location !== undefined

export const isPlotArrowPlot = (plot: PlotDef): boolean =>
  plot.plot_type === 'Circle' && plot.shape === 'plot_arrow'

export const canUseCandleHostForMarkerPlot = (plot: PlotDef): boolean =>
  isPlotArrowPlot(plot) ||
  (isMarkerLocationPlot(plot) && plot.location !== LOCATION_ABSOLUTE)

export const bridgesNullPlotValues = (plotType: PlotType): boolean =>
  plotType === 'Line' ||
  plotType === 'Area' ||
  plotType === 'Stepline' ||
  plotType === 'SteplineWithDiamonds'

const resolveMarkerLocationValue = (
  plot: PlotDef,
  value: number,
  bar: { high?: number; low?: number }
): number | null => {
  if (isPlotArrowPlot(plot)) {
    if (value === 0) return null
    if (value > 0) {
      return Number.isFinite(bar.low) ? (bar.low as number) : value
    }
    return Number.isFinite(bar.high) ? (bar.high as number) : value
  }
  if (!isMarkerLocationPlot(plot)) return value
  if (value === 0) return null
  if (plot.location === LOCATION_ABSOLUTE) return value
  if (plot.location === LOCATION_BELOWBAR || plot.location === LOCATION_BOTTOM) {
    return Number.isFinite(bar.low) ? (bar.low as number) : value
  }
  return Number.isFinite(bar.high) ? (bar.high as number) : value
}

const inferFutureBarStepMs = (bars: { time: number }[]): number => {
  for (let i = bars.length - 1; i > 0; i -= 1) {
    const step = bars[i].time - bars[i - 1].time
    if (Number.isFinite(step) && step > 0) return step
  }
  return FALLBACK_FUTURE_BAR_STEP_MS
}

export const timeForPlotIndex = (
  bars: { time: number }[],
  index: number
): number | null => {
  if (index < 0 || !Number.isFinite(index) || bars.length === 0) return null
  if (index < bars.length) return bars[index].time
  const lastBar = bars[bars.length - 1]
  const step = inferFutureBarStepMs(bars)
  return lastBar.time + step * (index - bars.length + 1)
}

const markerReferenceBar = (
  bars: { high?: number; low?: number }[],
  index: number
): { high?: number; low?: number } => bars[Math.min(index, bars.length - 1)] ?? {}

export const markerVerticalPlacementForPlot = (
  plot: PlotDef,
  markerSize: number
): PlotMarkerVerticalPlacement => {
  if (isPlotArrowPlot(plot)) {
    return { anchor: 'price', offsetPx: 0 }
  }
  if (!isMarkerLocationPlot(plot) || plot.location === LOCATION_ABSOLUTE) {
    return { anchor: 'price', offsetPx: 0 }
  }

  const barPadding = Math.round(markerSize / 2 + 2)
  const hasMarkerText = Boolean(plot.text && plot.text.trim())
  switch (plot.location) {
    case LOCATION_ABOVEBAR:
      return {
        anchor: 'price',
        offsetPx: hasMarkerText
          ? -Math.round(markerSize * TEXT_MARKER_ABOVEBAR_OFFSET_MULTIPLIER)
          : -barPadding,
      }
    case LOCATION_BELOWBAR:
      return {
        anchor: 'price',
        offsetPx: hasMarkerText
          ? Math.round(markerSize * TEXT_MARKER_BELOWBAR_OFFSET_MULTIPLIER)
          : barPadding,
      }
    case LOCATION_TOP:
      return { anchor: 'top', offsetPx: Math.max(4, barPadding) }
    case LOCATION_BOTTOM:
      return { anchor: 'bottom', offsetPx: Math.max(4, barPadding) }
    default:
      return { anchor: 'price', offsetPx: 0 }
  }
}

export const buildPlotSeriesData = (
  plot: PlotDef,
  values: (number | null)[],
  bars: { time: number; high?: number; low?: number }[],
  offset: number,
  barIndexOffset: number = 0,
  showLast?: number | null,
  plotColors?: (number | null)[]
): PlotPoint[] => {
  const { start, end } = clampShowLast(values, showLast)
  const data: PlotPoint[] = []
  const hasExplicitSeriesColor =
    plotColors?.some((color) => color !== null && color !== undefined) ?? false

  for (let i = start; i < end; i += 1) {
    const shiftedIndex = i + offset + barIndexOffset
    const rawTime = timeForPlotIndex(bars, shiftedIndex)
    if (rawTime === null) {
      continue
    }
    const time = toTimestamp(rawTime)
    const value = values[i]
    if (value === null || value === undefined) {
      if (bridgesNullPlotValues(plot.plot_type)) continue
      data.push({ time })
    } else {
      const colorIndex = bridgesNullPlotValues(plot.plot_type) ? Math.max(0, i - 1) : i
      if (
        hasExplicitSeriesColor &&
        (plotColors?.[colorIndex] === null || plotColors?.[colorIndex] === undefined)
      ) {
        data.push({ time })
        continue
      }
      const markerValue = resolveMarkerLocationValue(
        plot,
        value,
        markerReferenceBar(bars, shiftedIndex)
      )
      if (markerValue === null) {
        data.push({ time })
        continue
      }
      const color = plotColors ? colorFromRgba(plotColors[colorIndex]) : undefined
      data.push(
        color
          ? { time, value: markerValue, color, sourceValue: value }
          : { time, value: markerValue, sourceValue: value }
      )
    }
  }

  return data
}

export const latestTrackPriceValue = (
  values: (number | null)[],
  showLast?: number | null
): number | null => {
  const { start, end } = clampShowLast(values, showLast)
  for (let i = end - 1; i >= start; i -= 1) {
    const value = values[i]
    if (value !== null && value !== undefined && Number.isFinite(value)) return value
  }
  return null
}

export const resolvePlotColor = (plot: PlotDef, index: number): string =>
  colorFromRgba(plot.color) ?? FALLBACK_PALETTE[index % FALLBACK_PALETTE.length]

export const resolveHistogramBarWidth = (
  plotType: PlotType,
  lineWidth: number,
  barSpacing: number
): number => {
  if (plotType === 'Columns') {
    if (!Number.isFinite(barSpacing) || barSpacing <= 0) {
      return Math.max(2, Math.round(lineWidth * 2 + 2))
    }
    return Math.max(1, Math.floor(barSpacing * 0.8))
  }
  const base = Math.round(lineWidth * 2 + 1)
  if (!Number.isFinite(barSpacing) || barSpacing <= 0) {
    return Math.max(1, base)
  }
  const maxWidth = Math.max(1, Math.floor(barSpacing))
  return Math.max(1, Math.min(base, maxWidth))
}

export const normalizePlotSeries = (
  plot: PlotDef,
  values: (number | null)[],
  bars: { time: number }[],
  paletteIndex: number,
  barIndexOffset: number = 0,
  plotColors?: (number | null)[]
): {
  data: PlotPoint[]
  color: string
} => {
  const baseColor = resolvePlotColor(plot, paletteIndex)
  const rawData = buildPlotSeriesData(
    plot,
    values,
    bars,
    0,
    barIndexOffset,
    plot.show_last ?? undefined,
    plotColors
  )

  return { data: rawData, color: baseColor }
}

export const alignPlotValues = (
  plot: PlotDef,
  values: (number | null)[],
  barsLength: number,
  barIndexOffset: number = 0
): (number | null)[] => {
  const aligned = new Array<number | null>(barsLength).fill(null)
  const { start, end } = clampShowLast(values, plot.show_last ?? undefined)

  for (let i = start; i < end; i += 1) {
    const shiftedIndex = i + barIndexOffset
    if (shiftedIndex < 0 || shiftedIndex >= barsLength) continue
    const value = values[i]
    if (value === null || value === undefined) continue
    aligned[shiftedIndex] = value
  }

  return aligned
}
