import {
  LineStyle,
  LineType,
  type BarData,
  type CandlestickData,
  type HistogramData,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
  type WhitespaceData,
} from 'lightweight-charts'
import { FALLBACK_PALETTE, TV_THEME } from '../../chart/theme'
import type { BarPlot, CandlePlot, PlotDef, PlotStyle, PlotType } from '../../lib/api'
import { clampShowLast, colorFromRgba, toTimestamp } from './helpers'

export type PlotMarkerShape = 'cross' | 'circle' | 'diamond'
export type PlotSeriesTypeOverride =
  | 'line'
  | 'line_breaks'
  | 'step_line'
  | 'step_line_breaks'
  | 'step_line_diamonds'
  | 'histogram'
  | 'cross'
  | 'area'
  | 'area_breaks'
  | 'columns'
  | 'circles'

export const plotTypeFromSeriesType = (
  seriesType?: PlotSeriesTypeOverride | null
): PlotType | null => {
  switch (seriesType) {
    case 'line':
      return 'Line'
    case 'line_breaks':
      return 'LineBr'
    case 'step_line':
      return 'Stepline'
    case 'step_line_breaks':
      return 'SteplineBr'
    case 'step_line_diamonds':
      return 'SteplineWithDiamonds'
    case 'histogram':
      return 'Histogram'
    case 'cross':
      return 'Cross'
    case 'area':
      return 'Area'
    case 'area_breaks':
      return 'AreaBr'
    case 'columns':
      return 'Columns'
    case 'circles':
      return 'Circle'
    default:
      return null
  }
}

export const seriesTypeFromPlotType = (plotType: PlotType): PlotSeriesTypeOverride => {
  switch (plotType) {
    case 'Line':
      return 'line'
    case 'LineBr':
      return 'line_breaks'
    case 'Stepline':
      return 'step_line'
    case 'SteplineBr':
      return 'step_line_breaks'
    case 'SteplineWithDiamonds':
      return 'step_line_diamonds'
    case 'Histogram':
      return 'histogram'
    case 'Cross':
      return 'cross'
    case 'Area':
      return 'area'
    case 'AreaBr':
      return 'area_breaks'
    case 'Columns':
      return 'columns'
    case 'Circle':
      return 'circles'
    default:
      return 'line'
  }
}

export const resolvePlotTypeOverride = (
  plotType: PlotType,
  seriesType?: PlotSeriesTypeOverride | null
): PlotType => plotTypeFromSeriesType(seriesType) ?? plotType

export const lineStyleFromPlotStyle = (
  style: PlotStyle
): 'solid' | 'dashed' | 'dotted' => {
  switch (style) {
    case 'Dashed':
      return 'dashed'
    case 'Dotted':
      return 'dotted'
    default:
      return 'solid'
  }
}

export const plotStyleFromLineStyle = (
  lineStyle: 'solid' | 'dashed' | 'dotted' | undefined,
  fallback: PlotStyle
): PlotStyle => {
  switch (lineStyle) {
    case 'dashed':
      return 'Dashed'
    case 'dotted':
      return 'Dotted'
    case 'solid':
      return 'Solid'
    default:
      return fallback
  }
}

export const resolveLineStyle = (style: PlotStyle): LineStyle => {
  switch (style) {
    case 'Dotted':
      return LineStyle.Dotted
    case 'Dashed':
      return LineStyle.Dashed
    default:
      return LineStyle.Solid
  }
}

export const resolveLineType = (plotType: PlotType): LineType => {
  switch (plotType) {
    case 'Stepline':
    case 'SteplineWithDiamonds':
    case 'SteplineBr':
      return LineType.WithSteps
    default:
      return LineType.Simple
  }
}

export const isHistogramPlot = (plotType: PlotType): boolean =>
  plotType === 'Histogram' || plotType === 'Columns'

export const isAreaPlot = (plotType: PlotType): boolean =>
  plotType === 'Area' || plotType === 'AreaBr'

export const markerShapeForPlot = (plotType: PlotType): PlotMarkerShape | null => {
  switch (plotType) {
    case 'Cross':
      return 'cross'
    case 'Circle':
      return 'circle'
    case 'SteplineWithDiamonds':
      return 'diamond'
    default:
      return null
  }
}

export const lineVisibleForPlot = (plotType: PlotType): boolean =>
  plotType !== 'Cross' && plotType !== 'Circle'

export const buildPlotSeriesData = (
  values: (number | null)[],
  bars: { time: number }[],
  offset: number,
  barIndexOffset: number = 0,
  showLast?: number | null,
  plotColors?: (number | null)[]
): { time: UTCTimestamp; value?: number; color?: string }[] => {
  const { start, end } = clampShowLast(values, showLast)
  const data: { time: UTCTimestamp; value?: number; color?: string }[] = []

  for (let i = start; i < end; i += 1) {
    const shiftedIndex = i + offset + barIndexOffset
    if (shiftedIndex < 0 || shiftedIndex >= bars.length) {
      continue
    }
    const time = toTimestamp(bars[shiftedIndex].time)
    const value = values[i]
    if (value === null || value === undefined) {
      data.push({ time })
    } else {
      const color = plotColors ? colorFromRgba(plotColors[i]) : undefined
      data.push(color ? { time, value, color } : { time, value })
    }
  }

  return data
}

export const buildCandles = (
  bars: { time: number; open: number; high: number; low: number; close: number }[],
  barcolors: (number | null)[]
): CandlestickData<UTCTimestamp>[] =>
  bars.map((bar, index) => {
    const time = toTimestamp(bar.time)
    const colorOverride = colorFromRgba(barcolors[index])
    const candle: CandlestickData<UTCTimestamp> = {
      time,
      open: bar.open,
      high: bar.high,
      low: bar.low,
      close: bar.close,
    }
    if (colorOverride) {
      candle.color = colorOverride
      candle.borderColor = colorOverride
      candle.wickColor = colorOverride
    }
    return candle
  })

export const buildVolume = (
  bars: { time: number; open: number; close: number; volume: number }[]
): HistogramData<UTCTimestamp>[] =>
  bars.map((bar) => ({
    time: toTimestamp(bar.time),
    value: bar.volume,
    color: bar.close >= bar.open ? `${TV_THEME.up}55` : `${TV_THEME.down}55`,
  }))

export const findBarIndexByTime = (
  bars: { time: number }[],
  targetTime?: number | null
): number | null => {
  if (!targetTime || !Number.isFinite(targetTime) || bars.length === 0) return null
  let lo = 0
  let hi = bars.length - 1
  if (targetTime <= bars[0].time) return 0
  if (targetTime >= bars[hi].time) return hi

  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    const midTime = bars[mid].time
    if (midTime === targetTime) return mid
    if (midTime < targetTime) {
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }

  if (hi < 0) return 0
  if (hi >= bars.length) return bars.length - 1
  return hi
}

const resolveTradeIndex = (
  bars: { time: number }[],
  time?: number | null,
  fallback?: number,
  barIndexOffset: number = 0
): number | null => {
  if (Number.isFinite(time) && bars.length > 0) {
    const firstTime = bars[0].time
    const lastTime = bars[bars.length - 1].time
    if (time! < firstTime || time! > lastTime) {
      return null
    }
  }
  const timeIndex = findBarIndexByTime(bars, time)
  if (timeIndex !== null) return timeIndex
  if (fallback === undefined) return null
  const adjusted = Math.round(fallback + barIndexOffset)
  if (adjusted < 0 || adjusted >= bars.length) return null
  return adjusted
}

export const buildTradeMarkers = (
  bars: { time: number }[],
  trades: {
    entryBar: number
    exitBar: number
    entryTime?: number
    exitTime?: number
    entryPrice: number
    exitPrice: number
    qty?: number
  }[],
  barIndexOffset: number = 0,
  formatPrice?: (value: number) => string,
  options?: { includeQuantity?: boolean }
): SeriesMarker<Time>[] => {
  const markers: SeriesMarker<Time>[] = []
  const includeQuantity = Boolean(options?.includeQuantity)
  const format =
    formatPrice ??
    ((value: number) => {
      if (!Number.isFinite(value)) return String(value)
      const fixed = value.toFixed(8)
      return fixed.replace(/0+$/, '').replace(/\.$/, '')
    })

  for (const trade of trades) {
    const entryIndex = resolveTradeIndex(bars, trade.entryTime, trade.entryBar, barIndexOffset)
    if (entryIndex !== null) {
      const qtySuffix =
        includeQuantity && Number.isFinite(trade.qty) ? ` (${trade.qty})` : ''
      markers.push({
        time: toTimestamp(bars[entryIndex].time),
        position: 'belowBar',
        color: TV_THEME.up,
        shape: 'arrowUp',
        text: `BUY ${format(trade.entryPrice)}${qtySuffix}`,
      })
    }
    const exitIndex = resolveTradeIndex(bars, trade.exitTime, trade.exitBar, barIndexOffset)
    if (exitIndex !== null) {
      const qtySuffix =
        includeQuantity && Number.isFinite(trade.qty) ? ` (${trade.qty})` : ''
      markers.push({
        time: toTimestamp(bars[exitIndex].time),
        position: 'aboveBar',
        color: TV_THEME.down,
        shape: 'arrowDown',
        text: `SELL ${format(trade.exitPrice)}${qtySuffix}`,
      })
    }
  }

  return markers
}

export const resolvePlotColor = (plot: PlotDef, index: number): string =>
  colorFromRgba(plot.color) ?? FALLBACK_PALETTE[index % FALLBACK_PALETTE.length]

export const resolveHistogramBarWidth = (
  plotType: PlotType,
  lineWidth: number,
  barSpacing: number
): number => {
  const base = Math.round(lineWidth * 2 + (plotType === 'Columns' ? 2 : 1))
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
  data: { time: UTCTimestamp; value?: number; color?: string }[]
  color: string
} => {
  const baseColor = resolvePlotColor(plot, paletteIndex)
  const rawData = buildPlotSeriesData(
    values,
    bars,
    plot.offset,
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
    const shiftedIndex = i + plot.offset + barIndexOffset
    if (shiftedIndex < 0 || shiftedIndex >= barsLength) continue
    const value = values[i]
    if (value === null || value === undefined) continue
    aligned[shiftedIndex] = value
  }

  return aligned
}

export const buildBarPlotData = (
  bars: { time: number }[],
  plot: BarPlot,
  barIndexOffset: number = 0
): Array<BarData<UTCTimestamp> | WhitespaceData<UTCTimestamp>> => {
  const data: Array<BarData<UTCTimestamp> | WhitespaceData<UTCTimestamp>> = []
  plot.open.forEach((_, i) => {
    const shiftedIndex = i + barIndexOffset
    if (shiftedIndex < 0 || shiftedIndex >= bars.length) {
      return
    }
    if (
      plot.open[i] === null ||
      plot.high[i] === null ||
      plot.low[i] === null ||
      plot.close[i] === null
    ) {
      data.push({ time: toTimestamp(bars[shiftedIndex].time) })
      return
    }
    data.push({
      time: toTimestamp(bars[shiftedIndex].time),
      open: plot.open[i] as number,
      high: plot.high[i] as number,
      low: plot.low[i] as number,
      close: plot.close[i] as number,
      color: colorFromRgba(plot.color[i]) ?? undefined,
    })
  })
  return data
}

export const buildCandlePlotData = (
  bars: { time: number }[],
  plot: CandlePlot,
  barIndexOffset: number = 0
): Array<CandlestickData<UTCTimestamp> | WhitespaceData<UTCTimestamp>> => {
  const data: Array<CandlestickData<UTCTimestamp> | WhitespaceData<UTCTimestamp>> = []
  plot.open.forEach((_, i) => {
    const shiftedIndex = i + barIndexOffset
    if (shiftedIndex < 0 || shiftedIndex >= bars.length) {
      return
    }
    if (
      plot.open[i] === null ||
      plot.high[i] === null ||
      plot.low[i] === null ||
      plot.close[i] === null
    ) {
      data.push({ time: toTimestamp(bars[shiftedIndex].time) })
      return
    }
    data.push({
      time: toTimestamp(bars[shiftedIndex].time),
      open: plot.open[i] as number,
      high: plot.high[i] as number,
      low: plot.low[i] as number,
      close: plot.close[i] as number,
      color: colorFromRgba(plot.color[i]) ?? undefined,
      wickColor: colorFromRgba(plot.wickcolor[i]) ?? undefined,
      borderColor: colorFromRgba(plot.bordercolor[i]) ?? undefined,
    })
  })
  return data
}
