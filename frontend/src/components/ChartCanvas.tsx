import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  BarSeries,
  LineStyle,
  LineType,
  ColorType,
  createSeriesMarkers,
  customSeriesDefaultOptions,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
  type CandlestickData,
  type HistogramData,
  type LineData,
  type BarData,
  type SeriesMarker,
  type Time,
  type WhitespaceData,
  type CustomSeriesOptions,
  type CustomSeriesPricePlotValues,
  type ICustomSeriesPaneView,
  type ICustomSeriesPaneRenderer,
  type PaneRendererCustomData,
  type PriceToCoordinateConverter,
  type CustomBarItemData,
  type LineWidth,
  type ISeriesMarkersPluginApi,
  type ISeriesPrimitiveBase,
  type SeriesAttachedParameter,
  type IPrimitivePaneView,
  type IPrimitivePaneRenderer,
  type DrawingUtils,
  type Logical,
} from 'lightweight-charts'

type CanvasRenderingTarget2D = {
  useMediaCoordinateSpace: (callback: (scope: { context: CanvasRenderingContext2D; mediaSize: { width: number; height: number } }) => void) => void
  useBitmapCoordinateSpace: (callback: (scope: { context: CanvasRenderingContext2D; bitmapSize: { width: number; height: number }; horizontalPixelRatio: number; verticalPixelRatio: number }) => void) => void
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { FALLBACK_PALETTE, TV_THEME, TV_THEME_FONT } from '../chart/theme'
import type { BacktestResult, OhlcvBar } from '../store/appStore'
import type {
  PlotDef,
  PlotStyle,
  PlotType,
  CandlePlot,
  BarPlot,
  LineObject,
  LabelObject,
  BoxObject,
  TableObject,
  PolylineObject,
  LineFillObject,
  ScriptMetadata,
} from '../lib/api'


const toTimestamp = (timeMs: number): UTCTimestamp =>
  Math.floor(timeMs / 1000) as UTCTimestamp

const colorFromRgba = (value?: number | null, alphaOverride?: number): string | undefined => {
  if (value === null || value === undefined) return undefined
  const r = (value >>> 24) & 0xff
  const g = (value >>> 16) & 0xff
  const b = (value >>> 8) & 0xff
  const a = alphaOverride ?? (value & 0xff) / 255
  const clamped = Math.min(Math.max(a, 0), 1)
  return `rgba(${r}, ${g}, ${b}, ${clamped})`
}

const withAlpha = (color: string, alpha: number): string => {
  const clamped = Math.min(Math.max(alpha, 0), 1)
  const trimmed = color.trim()
  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1)
    if (hex.length === 6 || hex.length === 8) {
      const r = Number.parseInt(hex.slice(0, 2), 16)
      const g = Number.parseInt(hex.slice(2, 4), 16)
      const b = Number.parseInt(hex.slice(4, 6), 16)
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        return `rgba(${r}, ${g}, ${b}, ${clamped})`
      }
    }
    return trimmed
  }
  const match = trimmed.match(/^rgba?\(([^)]+)\)$/i)
  if (!match) return trimmed
  const parts = match[1].split(',').map((part) => Number(part.trim()))
  if (parts.length < 3 || parts.some((value) => !Number.isFinite(value))) return trimmed
  return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${clamped})`
}

const toLineWidth = (width: number): LineWidth => {
  const rounded = Math.round(width)
  if (rounded <= 1) return 1
  if (rounded === 2) return 2
  if (rounded === 3) return 3
  return 4
}

const normalizeOffsetToBars = (offset: number | null | undefined, barSpacing: number): number => {
  if (offset === null || offset === undefined || !Number.isFinite(offset)) return 0
  if (barSpacing > 0 && offset > barSpacing * 2) return offset / barSpacing
  return offset
}

const normalizeScaleMargins = (
  margins?: { top: number; bottom: number } | null
): { top: number; bottom: number } | undefined => {
  if (!margins) return undefined
  const top = Number(margins.top)
  const bottom = Number(margins.bottom)
  if (!Number.isFinite(top) || !Number.isFinite(bottom)) return undefined
  const clampedTop = Math.min(Math.max(top, 0), 0.95)
  const clampedBottom = Math.min(Math.max(bottom, 0), 0.95)
  if (clampedTop + clampedBottom >= 1) return undefined
  return { top: clampedTop, bottom: clampedBottom }
}

const resolveLineStyle = (style: PlotStyle): LineStyle => {
  switch (style) {
    case 'Dotted':
      return LineStyle.Dotted
    case 'Dashed':
      return LineStyle.Dashed
    default:
      return LineStyle.Solid
  }
}

const resolveLineType = (plotType: PlotType): LineType => {
  switch (plotType) {
    case 'Stepline':
    case 'SteplineWithDiamonds':
    case 'SteplineBr':
      return LineType.WithSteps
    default:
      return LineType.Simple
  }
}

const isHistogramPlot = (plotType: PlotType): boolean =>
  plotType === 'Histogram' || plotType === 'Columns'

const isAreaPlot = (plotType: PlotType): boolean =>
  plotType === 'Area' || plotType === 'AreaBr'

const markerShapeForPlot = (plotType: PlotType): PlotMarkerShape | null => {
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

const lineVisibleForPlot = (plotType: PlotType): boolean =>
  plotType !== 'Cross' && plotType !== 'Circle'

const NA_I64_THRESHOLD = -9e18
const NA_F64_THRESHOLD = -1e308

const isNaI64 = (value?: number | null): boolean =>
  value === null || value === undefined || value <= NA_I64_THRESHOLD

const isNaF64 = (value?: number | null): boolean =>
  value === null || value === undefined || !Number.isFinite(value) || value <= NA_F64_THRESHOLD

const resolveXloc = (xloc?: string | null) => (xloc === 'bar_time' ? 'bar_time' : 'bar_index')

const resolveYloc = (yloc?: string | null) =>
  yloc === 'abovebar' || yloc === 'belowbar' ? yloc : 'price'

const sizeToPx = (size?: number | null): number => {
  switch (size) {
    case 0:
      return 9
    case 1:
      return 11
    case 2:
      return 12
    case 3:
      return 14
    case 4:
      return 18
    case 5:
      return 12
    default:
      return 12
  }
}

const textAlignFromCode = (align?: number | null): CanvasTextAlign => {
  switch (align) {
    case 0:
      return 'left'
    case 2:
      return 'right'
    default:
      return 'center'
  }
}

const textValignFromCode = (align?: number | null): CanvasTextBaseline => {
  switch (align) {
    case 0:
      return 'top'
    case 2:
      return 'bottom'
    default:
      return 'middle'
  }
}

const textFormatStyle = (format?: number | null): string => {
  switch (format) {
    case 0:
      return 'bold'
    case 1:
      return 'italic'
    default:
      return 'normal'
  }
}

const resolveLineStyleCode = (style?: number | null): LineStyle => {
  switch (style) {
    case 3:
      return LineStyle.Dashed
    case 4:
      return LineStyle.Dotted
    default:
      return LineStyle.Solid
  }
}

const resolveArrowStyle = (style?: number | null) => ({
  start: style === 1 || style === 0,
  end: style === 2 || style === 0,
})

const resolveLabelPointer = (style?: number | null): 'up' | 'down' | 'left' | 'right' | null => {
  switch (style) {
    case 3:
    case 7:
    case 9:
      return 'up'
    case 4:
    case 8:
    case 10:
      return 'down'
    case 11:
    case 13:
    case 15:
      return 'left'
    case 12:
    case 14:
    case 16:
      return 'right'
    default:
      return null
  }
}

const clampShowLast = (values: (number | null)[], showLast?: number | null) => {
  if (!showLast || showLast <= 0) return { start: 0, end: values.length }
  const start = Math.max(values.length - showLast, 0)
  return { start, end: values.length }
}

const buildPlotSeriesData = (
  values: (number | null)[],
  bars: { time: number }[],
  offset: number,
  showLast?: number | null,
  plotColors?: (number | null)[]
): { time: UTCTimestamp; value?: number; color?: string }[] => {
  const { start, end } = clampShowLast(values, showLast)
  const data: { time: UTCTimestamp; value?: number; color?: string }[] = []

  for (let i = start; i < end; i += 1) {
    const shiftedIndex = i + offset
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

const buildCandles = (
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

const buildVolume = (
  bars: { time: number; open: number; close: number; volume: number }[]
): HistogramData<UTCTimestamp>[] =>
  bars.map((bar) => ({
    time: toTimestamp(bar.time),
    value: bar.volume,
    color: bar.close >= bar.open ? `${TV_THEME.up}55` : `${TV_THEME.down}55`,
  }))

const findBarIndexByTime = (bars: { time: number }[], targetTime?: number | null): number | null => {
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
  const timeIndex = findBarIndexByTime(bars, time)
  if (timeIndex !== null) return timeIndex
  if (fallback === undefined) return null
  const adjusted = Math.round(fallback - barIndexOffset)
  if (adjusted < 0 || adjusted >= bars.length) return null
  return adjusted
}

const buildTradeMarkers = (
  bars: { time: number }[],
  trades: {
    entryBar: number
    exitBar: number
    entryTime?: number
    exitTime?: number
    entryPrice: number
    exitPrice: number
  }[],
  barIndexOffset: number = 0
): SeriesMarker<Time>[] => {
  const markers: SeriesMarker<Time>[] = []

  for (const trade of trades) {
    const entryIndex = resolveTradeIndex(bars, trade.entryTime, trade.entryBar, barIndexOffset)
    if (entryIndex !== null) {
      markers.push({
        time: toTimestamp(bars[entryIndex].time),
        position: 'belowBar',
        color: TV_THEME.up,
        shape: 'arrowUp',
        text: `BUY ${trade.entryPrice.toFixed(2)}`,
      })
    }
    const exitIndex = resolveTradeIndex(bars, trade.exitTime, trade.exitBar, barIndexOffset)
    if (exitIndex !== null) {
      markers.push({
        time: toTimestamp(bars[exitIndex].time),
        position: 'aboveBar',
        color: TV_THEME.down,
        shape: 'arrowDown',
        text: `SELL ${trade.exitPrice.toFixed(2)}`,
      })
    }
  }

  return markers
}

const resolvePlotColor = (plot: PlotDef, index: number): string =>
  colorFromRgba(plot.color) ?? FALLBACK_PALETTE[index % FALLBACK_PALETTE.length]

const resolveHistogramBarWidth = (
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

const normalizePlotSeries = (
  plot: PlotDef,
  values: (number | null)[],
  bars: { time: number }[],
  paletteIndex: number,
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
    plot.show_last ?? undefined,
    plotColors
  )

  return { data: rawData, color: baseColor }
}

const alignPlotValues = (
  plot: PlotDef,
  values: (number | null)[],
  barsLength: number
): (number | null)[] => {
  const aligned = new Array<number | null>(barsLength).fill(null)
  const { start, end } = clampShowLast(values, plot.show_last ?? undefined)

  for (let i = start; i < end; i += 1) {
    const shiftedIndex = i + plot.offset
    if (shiftedIndex < 0 || shiftedIndex >= barsLength) continue
    const value = values[i]
    if (value === null || value === undefined) continue
    aligned[shiftedIndex] = value
  }

  return aligned
}

type FillBandData = { time: UTCTimestamp; upper?: number; lower?: number }
type FillBandSeriesOptions = CustomSeriesOptions & { fillMode?: 'solid' | 'gradient' }

class FillBandRenderer implements ICustomSeriesPaneRenderer {
  private bars: readonly CustomBarItemData<Time, FillBandData>[] = []
  private color = 'rgba(0, 0, 0, 0.2)'
  private fillMode: 'solid' | 'gradient' = 'solid'
  private transparentColor = 'rgba(0, 0, 0, 0)'

  update(
    bars: readonly CustomBarItemData<Time, FillBandData>[],
    color: string,
    fillMode: 'solid' | 'gradient'
  ) {
    this.bars = bars
    this.color = color
    this.fillMode = fillMode
    this.transparentColor = fillMode === 'gradient' ? withAlpha(color, 0) : color
  }

  draw(
    target: CanvasRenderingTarget2D,
    priceConverter: PriceToCoordinateConverter
  ): void {
    if (this.bars.length === 0) return

    target.useMediaCoordinateSpace(({ context }) => {
      const ctx = context
      ctx.save()

      let xs: number[] = []
      let upper: number[] = []
      let lower: number[] = []
      let minY = Infinity
      let maxY = -Infinity

      const flush = () => {
        if (xs.length < 2) {
          xs = []
          upper = []
          lower = []
          minY = Infinity
          maxY = -Infinity
          return
        }
        ctx.beginPath()
        for (let i = 0; i < xs.length; i += 1) {
          ctx.lineTo(xs[i], upper[i])
        }
        for (let i = xs.length - 1; i >= 0; i -= 1) {
          ctx.lineTo(xs[i], lower[i])
        }
        ctx.closePath()
        if (this.fillMode === 'gradient' && Number.isFinite(minY) && Number.isFinite(maxY)) {
          const gradient = ctx.createLinearGradient(0, minY, 0, maxY)
          gradient.addColorStop(0, this.color)
          gradient.addColorStop(1, this.transparentColor)
          ctx.fillStyle = gradient
        } else {
          ctx.fillStyle = this.color
        }
        ctx.fill()
        xs = []
        upper = []
        lower = []
        minY = Infinity
        maxY = -Infinity
      }

      for (const bar of this.bars) {
        const { upper: upperVal, lower: lowerVal } = bar.originalData
        if (upperVal === undefined || lowerVal === undefined) {
          flush()
          continue
        }
        const upperY = priceConverter(upperVal)
        const lowerY = priceConverter(lowerVal)
        if (upperY === null || lowerY === null) {
          flush()
          continue
        }
        xs.push(bar.x)
        upper.push(upperY)
        lower.push(lowerY)
        minY = Math.min(minY, upperY, lowerY)
        maxY = Math.max(maxY, upperY, lowerY)
      }

      flush()
      ctx.restore()
    })
  }
}

class FillBandView implements ICustomSeriesPaneView<Time, FillBandData, FillBandSeriesOptions> {
  private rendererInstance = new FillBandRenderer()

  renderer(): ICustomSeriesPaneRenderer {
    return this.rendererInstance
  }

  update(
    data: PaneRendererCustomData<Time, FillBandData>,
    seriesOptions: FillBandSeriesOptions
  ) {
    const fillColor = seriesOptions.color ?? 'rgba(0, 0, 0, 0.2)'
    const fillMode = seriesOptions.fillMode ?? 'solid'
    this.rendererInstance.update(data.bars, fillColor, fillMode)
  }

  priceValueBuilder(plotRow: FillBandData): CustomSeriesPricePlotValues {
    if (plotRow.upper === undefined || plotRow.lower === undefined) return []
    return [plotRow.upper, plotRow.lower, plotRow.upper]
  }

  isWhitespace(data: FillBandData): data is FillBandData {
    return data.upper === undefined || data.lower === undefined
  }

  defaultOptions(): FillBandSeriesOptions {
    return { ...customSeriesDefaultOptions, fillMode: 'solid' }
  }
}

type HistogramBarData = { time: UTCTimestamp; value?: number; color?: string }

type HistogramSeriesOptions = CustomSeriesOptions & {
  baseValue: number
  barWidth: number
}

class HistogramBarsRenderer implements ICustomSeriesPaneRenderer {
  private bars: readonly CustomBarItemData<Time, HistogramBarData>[] = []
  private baseValue = 0
  private barWidth = 4
  private defaultColor = TV_THEME.textStrong

  update(
    bars: readonly CustomBarItemData<Time, HistogramBarData>[],
    baseValue: number,
    barWidth: number,
    defaultColor: string
  ) {
    this.bars = bars
    this.baseValue = baseValue
    this.barWidth = barWidth
    this.defaultColor = defaultColor
  }

  draw(
    target: CanvasRenderingTarget2D,
    priceConverter: PriceToCoordinateConverter
  ): void {
    if (this.bars.length === 0) return

    target.useMediaCoordinateSpace(({ context }) => {
      const ctx = context
      const baseY = priceConverter(this.baseValue)
      if (baseY === null) return
      const width = Math.max(1, Math.round(this.barWidth))
      const half = width / 2

      ctx.save()
      for (const bar of this.bars) {
        const value = bar.originalData.value
        if (value === undefined) continue
        const y = priceConverter(value)
        if (y === null) continue
        const top = Math.min(y, baseY)
        const height = Math.max(1, Math.abs(baseY - y))
        ctx.fillStyle = bar.originalData.color ?? bar.barColor ?? this.defaultColor
        ctx.fillRect(Math.round(bar.x - half), Math.round(top), width, Math.round(height))
      }
      ctx.restore()
    })
  }
}

class HistogramBarsView
  implements ICustomSeriesPaneView<Time, HistogramBarData, HistogramSeriesOptions>
{
  private rendererInstance = new HistogramBarsRenderer()
  private baseValue = 0

  renderer(): ICustomSeriesPaneRenderer {
    return this.rendererInstance
  }

  update(
    data: PaneRendererCustomData<Time, HistogramBarData>,
    seriesOptions: HistogramSeriesOptions
  ) {
    const baseValue = Number.isFinite(seriesOptions.baseValue) ? seriesOptions.baseValue : 0
    const barWidth = Number.isFinite(seriesOptions.barWidth) ? seriesOptions.barWidth : 4
    const defaultColor = seriesOptions.color ?? TV_THEME.textStrong
    this.baseValue = baseValue
    this.rendererInstance.update(data.bars, baseValue, barWidth, defaultColor)
  }

  priceValueBuilder(plotRow: HistogramBarData): CustomSeriesPricePlotValues {
    if (plotRow.value === undefined) return []
    return [plotRow.value, this.baseValue]
  }

  isWhitespace(data: HistogramBarData): data is HistogramBarData {
    return data.value === undefined
  }

  defaultOptions(): HistogramSeriesOptions {
    return {
      ...customSeriesDefaultOptions,
      baseValue: 0,
      barWidth: 4,
      color: TV_THEME.textStrong,
    }
  }
}

type RenderBgRect = { x: number; width: number; color: string }

type RenderLine = {
  id: number
  x1: number
  y1: number
  x2: number
  y2: number
  color: string
  width: number
  style: LineStyle
  arrowStart: boolean
  arrowEnd: boolean
}

type RenderLabel = {
  x: number
  y: number
  text: string
  bgColor: string
  textColor: string
  font: string
  align: CanvasTextAlign
  baseline: CanvasTextBaseline
  pointer: 'up' | 'down' | 'left' | 'right' | null
  paddingX: number
  paddingY: number
}

type RenderBox = {
  x1: number
  y1: number
  x2: number
  y2: number
  fillColor?: string
  borderColor?: string
  borderWidth: number
  borderStyle: LineStyle
  text?: {
    text: string
    color: string
    font: string
    align: CanvasTextAlign
    baseline: CanvasTextBaseline
    padding: number
  }
}

type RenderPolyline = {
  points: { x: number; y: number }[]
  lineColor: string
  lineWidth: number
  lineStyle: LineStyle
  fillColor?: string
  closed: boolean
}

type RenderLineFill = {
  points1: { x: number; y: number }[]
  points2: { x: number; y: number }[]
  color: string
}

type PlotMarkerShape = 'cross' | 'circle' | 'diamond'

type PlotMarkerInput = {
  time: UTCTimestamp
  value: number
  color: string
  shape: PlotMarkerShape
  size: number
}

type RenderPlotMarker = {
  x: number
  y: number
  color: string
  shape: PlotMarkerShape
  size: number
}

type RenderTableCell = {
  col: number
  row: number
  colSpan: number
  rowSpan: number
  text: string
  textColor: string
  font: string
  align: CanvasTextAlign
  baseline: CanvasTextBaseline
  bgColor?: string
}

type RenderTable = {
  position: number
  columns: number
  rows: number
  bgcolor?: string
  frameColor?: string
  frameWidth: number
  borderColor?: string
  borderWidth: number
  colWidths: number[]
  rowHeights: number[]
  cells: RenderTableCell[]
}

type RenderData = {
  bgRects: RenderBgRect[]
  lines: RenderLine[]
  labels: RenderLabel[]
  boxes: RenderBox[]
  polylines: RenderPolyline[]
  linefills: RenderLineFill[]
  tables: RenderTable[]
  barSpacing: number
}

type PaneObjectsInput = {
  bars: { time: number; open: number; high: number; low: number; close: number }[]
  barIndexOffset?: number
  bgcolors: (number | null)[]
  lines: LineObject[]
  labels: LabelObject[]
  boxes: BoxObject[]
  polylines: PolylineObject[]
  linefills: LineFillObject[]
  tables: TableObject[]
}

type SafeResult = {
  trades: { entryBar: number; exitBar: number; entryPrice: number; exitPrice: number }[]
  plots: Record<string, (number | null)[]>
  plotColors: Record<string, (number | null)[]>
  plotDefinitions: PlotDef[]
  hlines: { price: number; title: string; color: number; linestyle: PlotStyle; linewidth: number }[]
  fills: { plot1_id: string; plot2_id: string; color: number }[]
  bgcolors: (number | null)[]
  barcolors: (number | null)[]
  plotCandles: CandlePlot[]
  plotBars: BarPlot[]
  lines: LineObject[]
  labels: LabelObject[]
  boxes: BoxObject[]
  tables: TableObject[]
  polylines: PolylineObject[]
  linefills: LineFillObject[]
}

const computeTableLayout = (table: TableObject): RenderTable => {
  const columns = Math.max(table.columns, 0)
  const rows = Math.max(table.rows, 0)
  const defaultWidth = 80
  const defaultHeight = 22
  const colWidths = new Array(columns).fill(defaultWidth)
  const rowHeights = new Array(rows).fill(defaultHeight)
  const cells: RenderTableCell[] = []

  const parseKey = (key: string) => {
    const parts = key.split(':')
    if (parts.length !== 2) return null
    const col = Number(parts[0])
    const row = Number(parts[1])
    if (!Number.isFinite(col) || !Number.isFinite(row)) return null
    return { col, row }
  }

  Object.entries(table.cells || {}).forEach(([key, cell]) => {
    const coords = parseKey(key)
    if (!coords) return
    const { col, row } = coords
    if (col < 0 || row < 0 || col >= columns || row >= rows) return
    const width = cell.width > 0 ? cell.width : defaultWidth
    const height = cell.height > 0 ? cell.height : defaultHeight
    colWidths[col] = Math.max(colWidths[col], width)
    rowHeights[row] = Math.max(rowHeights[row], height)
  })

  Object.entries(table.cells || {}).forEach(([key, cell]) => {
    const coords = parseKey(key)
    if (!coords) return
    const { col, row } = coords
    if (col < 0 || row < 0 || col >= columns || row >= rows) return
    if (
      cell.is_merged &&
      (cell.merge_start_col !== col || cell.merge_start_row !== row) &&
      cell.merge_start_col >= 0 &&
      cell.merge_start_row >= 0
    ) {
      return
    }

    const colSpan =
      cell.is_merged && cell.merge_end_col >= cell.merge_start_col
        ? cell.merge_end_col - cell.merge_start_col + 1
        : 1
    const rowSpan =
      cell.is_merged && cell.merge_end_row >= cell.merge_start_row
        ? cell.merge_end_row - cell.merge_start_row + 1
        : 1

    const textSize = sizeToPx(cell.text_size)
    const fontStyle = textFormatStyle(cell.text_formatting)
    const font = `${fontStyle} ${textSize}px ${TV_THEME_FONT}`
    cells.push({
      col,
      row,
      colSpan,
      rowSpan,
      text: cell.text ?? '',
      textColor: colorFromRgba(cell.text_color) ?? TV_THEME.textStrong,
      font,
      align: textAlignFromCode(cell.text_halign),
      baseline: textValignFromCode(cell.text_valign),
      bgColor: colorFromRgba(cell.bgcolor),
    })
  })

  return {
    position: table.position,
    columns,
    rows,
    bgcolor: colorFromRgba(table.bgcolor),
    frameColor: colorFromRgba(table.frame_color),
    frameWidth: Math.max(table.frame_width ?? 0, 0),
    borderColor: colorFromRgba(table.border_color),
    borderWidth: Math.max(table.border_width ?? 0, 0),
    colWidths,
    rowHeights,
    cells,
  }
}

const collectPanePriceRange = (input: PaneObjectsInput): { min: number; max: number } | null => {
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  const timeIndex = new Map<number, number>()
  input.bars.forEach((bar, index) => {
    timeIndex.set(bar.time, index)
  })

  const consider = (value: number) => {
    if (isNaF64(value)) return
    min = Math.min(min, value)
    max = Math.max(max, value)
  }

  input.lines.forEach((line) => {
    consider(line.y1)
    consider(line.y2)
  })
  input.boxes.forEach((box) => {
    consider(box.top)
    consider(box.bottom)
  })
  input.polylines.forEach((poly) => {
    poly.points.forEach((point) => consider(point.price))
  })
  input.labels.forEach((label) => {
    const yloc = resolveYloc(label.yloc)
    if (yloc === 'price') {
      consider(label.y)
      return
    }
    const xloc = resolveXloc(label.xloc)
    const index = xloc === 'bar_time' ? timeIndex.get(label.x) : Math.round(label.x)
    if (index === undefined || index < 0 || index >= input.bars.length) return
    const bar = input.bars[index]
    consider(yloc === 'abovebar' ? bar.high : bar.low)
  })

  if (!Number.isFinite(min) || !Number.isFinite(max)) return null
  return { min, max }
}

class PaneObjectsRenderer implements IPrimitivePaneRenderer {
  constructor(private readonly getData: () => RenderData | null) {}

  drawBackground(target: CanvasRenderingTarget2D): void {
    const data = this.getData()
    if (!data || data.bgRects.length === 0) return

    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const ctx = context
      ctx.save()
      for (const rect of data.bgRects) {
        ctx.fillStyle = rect.color
        ctx.fillRect(rect.x - rect.width / 2, 0, rect.width, mediaSize.height)
      }
      ctx.restore()
    })
  }

  draw(target: CanvasRenderingTarget2D, utils?: DrawingUtils): void {
    const data = this.getData()
    if (!data) return

    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const ctx = context
      ctx.save()

      for (const fill of data.linefills) {
        if (fill.points1.length < 2 || fill.points2.length < 2) continue
        ctx.beginPath()
        fill.points1.forEach((point, idx) => {
          if (idx === 0) ctx.moveTo(point.x, point.y)
          else ctx.lineTo(point.x, point.y)
        })
        for (let i = fill.points2.length - 1; i >= 0; i -= 1) {
          const point = fill.points2[i]
          ctx.lineTo(point.x, point.y)
        }
        ctx.closePath()
        ctx.fillStyle = fill.color
        ctx.fill()
      }

      for (const box of data.boxes) {
        const left = Math.min(box.x1, box.x2)
        const right = Math.max(box.x1, box.x2)
        const top = Math.min(box.y1, box.y2)
        const bottom = Math.max(box.y1, box.y2)
        if (box.fillColor) {
          ctx.fillStyle = box.fillColor
          ctx.fillRect(left, top, right - left, bottom - top)
        }
        if (box.borderColor && box.borderWidth > 0) {
          ctx.strokeStyle = box.borderColor
          ctx.lineWidth = box.borderWidth
          if (utils) utils.setLineStyle(ctx, box.borderStyle)
          ctx.strokeRect(left, top, right - left, bottom - top)
        }
        if (box.text && box.text.text) {
          ctx.fillStyle = box.text.color
          ctx.font = box.text.font
          ctx.textAlign = box.text.align
          ctx.textBaseline = box.text.baseline
          const padding = box.text.padding
          const textX =
            box.text.align === 'left'
              ? left + padding
              : box.text.align === 'right'
                ? right - padding
                : (left + right) / 2
          const textY =
            box.text.baseline === 'top'
              ? top + padding
              : box.text.baseline === 'bottom'
                ? bottom - padding
                : (top + bottom) / 2
          ctx.fillText(box.text.text, textX, textY)
        }
      }

      for (const poly of data.polylines) {
        if (poly.points.length < 2) continue
        ctx.beginPath()
        poly.points.forEach((point, idx) => {
          if (idx === 0) ctx.moveTo(point.x, point.y)
          else ctx.lineTo(point.x, point.y)
        })
        if (poly.closed) {
          ctx.closePath()
        }
        if (poly.fillColor && poly.closed) {
          ctx.fillStyle = poly.fillColor
          ctx.fill()
        }
        ctx.strokeStyle = poly.lineColor
        ctx.lineWidth = poly.lineWidth
        if (utils) utils.setLineStyle(ctx, poly.lineStyle)
        ctx.stroke()
      }

      for (const line of data.lines) {
        ctx.beginPath()
        ctx.moveTo(line.x1, line.y1)
        ctx.lineTo(line.x2, line.y2)
        ctx.strokeStyle = line.color
        ctx.lineWidth = line.width
        if (utils) utils.setLineStyle(ctx, line.style)
        ctx.stroke()

        const drawArrow = (x: number, y: number, angle: number) => {
          const size = Math.max(6, line.width * 3)
          ctx.save()
          ctx.translate(x, y)
          ctx.rotate(angle)
          ctx.beginPath()
          ctx.moveTo(0, 0)
          ctx.lineTo(-size, size / 2)
          ctx.lineTo(-size, -size / 2)
          ctx.closePath()
          ctx.fillStyle = line.color
          ctx.fill()
          ctx.restore()
        }

        if (line.arrowStart || line.arrowEnd) {
          const angle = Math.atan2(line.y2 - line.y1, line.x2 - line.x1)
          if (line.arrowStart) {
            drawArrow(line.x1, line.y1, angle + Math.PI)
          }
          if (line.arrowEnd) {
            drawArrow(line.x2, line.y2, angle)
          }
        }
      }

      for (const label of data.labels) {
        if (!label.text) continue
        ctx.font = label.font
        const metrics = ctx.measureText(label.text)
        const width = metrics.width + label.paddingX * 2
        const height = (metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent) + label.paddingY * 2
        let left = label.x - width / 2
        let top = label.y - height / 2
        if (label.pointer === 'up') {
          top -= height / 2
        } else if (label.pointer === 'down') {
          top += height / 2
        } else if (label.pointer === 'left') {
          left -= width / 2
        } else if (label.pointer === 'right') {
          left += width / 2
        }

        ctx.fillStyle = label.bgColor
        const radius = 3
        ctx.beginPath()
        ctx.moveTo(left + radius, top)
        ctx.lineTo(left + width - radius, top)
        ctx.quadraticCurveTo(left + width, top, left + width, top + radius)
        ctx.lineTo(left + width, top + height - radius)
        ctx.quadraticCurveTo(left + width, top + height, left + width - radius, top + height)
        ctx.lineTo(left + radius, top + height)
        ctx.quadraticCurveTo(left, top + height, left, top + height - radius)
        ctx.lineTo(left, top + radius)
        ctx.quadraticCurveTo(left, top, left + radius, top)
        ctx.closePath()
        ctx.fill()

        if (label.pointer) {
          const pointerSize = 6
          ctx.beginPath()
          if (label.pointer === 'up') {
            ctx.moveTo(label.x, top)
            ctx.lineTo(label.x - pointerSize, top - pointerSize)
            ctx.lineTo(label.x + pointerSize, top - pointerSize)
          } else if (label.pointer === 'down') {
            ctx.moveTo(label.x, top + height)
            ctx.lineTo(label.x - pointerSize, top + height + pointerSize)
            ctx.lineTo(label.x + pointerSize, top + height + pointerSize)
          } else if (label.pointer === 'left') {
            ctx.moveTo(left, label.y)
            ctx.lineTo(left - pointerSize, label.y - pointerSize)
            ctx.lineTo(left - pointerSize, label.y + pointerSize)
          } else if (label.pointer === 'right') {
            ctx.moveTo(left + width, label.y)
            ctx.lineTo(left + width + pointerSize, label.y - pointerSize)
            ctx.lineTo(left + width + pointerSize, label.y + pointerSize)
          }
          ctx.closePath()
          ctx.fill()
        }

        ctx.fillStyle = label.textColor
        ctx.textAlign = label.align
        ctx.textBaseline = label.baseline
        const textX =
          label.align === 'left' ? left + label.paddingX : label.align === 'right' ? left + width - label.paddingX : left + width / 2
        const textY =
          label.baseline === 'top' ? top + label.paddingY : label.baseline === 'bottom' ? top + height - label.paddingY : top + height / 2
        ctx.fillText(label.text, textX, textY)
      }

      for (const table of data.tables) {
        const totalWidth = table.colWidths.reduce((sum, value) => sum + value, 0)
        const totalHeight = table.rowHeights.reduce((sum, value) => sum + value, 0)
        const margin = 12
        let originX = margin
        let originY = margin
        switch (table.position) {
          case 1:
            originX = (mediaSize.width - totalWidth) / 2
            break
          case 2:
            originX = mediaSize.width - totalWidth - margin
            break
          case 3:
            originY = (mediaSize.height - totalHeight) / 2
            break
          case 4:
            originX = (mediaSize.width - totalWidth) / 2
            originY = (mediaSize.height - totalHeight) / 2
            break
          case 5:
            originX = mediaSize.width - totalWidth - margin
            originY = (mediaSize.height - totalHeight) / 2
            break
          case 6:
            originY = mediaSize.height - totalHeight - margin
            break
          case 7:
            originX = (mediaSize.width - totalWidth) / 2
            originY = mediaSize.height - totalHeight - margin
            break
          case 8:
            originX = mediaSize.width - totalWidth - margin
            originY = mediaSize.height - totalHeight - margin
            break
          default:
            break
        }

        if (table.bgcolor) {
          ctx.fillStyle = table.bgcolor
          ctx.fillRect(originX, originY, totalWidth, totalHeight)
        }

        if (table.frameColor && table.frameWidth > 0) {
          ctx.strokeStyle = table.frameColor
          ctx.lineWidth = table.frameWidth
          ctx.strokeRect(originX, originY, totalWidth, totalHeight)
        }

        let yCursor = originY
        for (let row = 0; row < table.rows; row += 1) {
          let xCursor = originX
          for (let col = 0; col < table.columns; col += 1) {
            const cellWidth = table.colWidths[col] || 0
            const cellHeight = table.rowHeights[row] || 0
            if (table.borderColor && table.borderWidth > 0) {
              ctx.strokeStyle = table.borderColor
              ctx.lineWidth = table.borderWidth
              ctx.strokeRect(xCursor, yCursor, cellWidth, cellHeight)
            }
            xCursor += cellWidth
          }
          yCursor += table.rowHeights[row] || 0
        }

        for (const cell of table.cells) {
          let cellX = originX
          let cellY = originY
          for (let col = 0; col < cell.col; col += 1) {
            cellX += table.colWidths[col] || 0
          }
          for (let row = 0; row < cell.row; row += 1) {
            cellY += table.rowHeights[row] || 0
          }
          let cellWidth = 0
          let cellHeight = 0
          for (let col = 0; col < cell.colSpan; col += 1) {
            cellWidth += table.colWidths[cell.col + col] || 0
          }
          for (let row = 0; row < cell.rowSpan; row += 1) {
            cellHeight += table.rowHeights[cell.row + row] || 0
          }
          if (cell.bgColor) {
            ctx.fillStyle = cell.bgColor
            ctx.fillRect(cellX, cellY, cellWidth, cellHeight)
          }
          if (cell.text) {
            ctx.fillStyle = cell.textColor
            ctx.font = cell.font
            ctx.textAlign = cell.align
            ctx.textBaseline = cell.baseline
            const padding = 6
            const textX =
              cell.align === 'left'
                ? cellX + padding
                : cell.align === 'right'
                  ? cellX + cellWidth - padding
                  : cellX + cellWidth / 2
            const textY =
              cell.baseline === 'top'
                ? cellY + padding
                : cell.baseline === 'bottom'
                  ? cellY + cellHeight - padding
                  : cellY + cellHeight / 2
            ctx.fillText(cell.text, textX, textY)
          }
        }
      }

      ctx.restore()
    })
  }
}

class PaneObjectsView implements IPrimitivePaneView {
  constructor(private readonly rendererInstance: PaneObjectsRenderer) {}

  renderer(): IPrimitivePaneRenderer | null {
    return this.rendererInstance
  }
}

class PaneObjectsPrimitive implements ISeriesPrimitiveBase<SeriesAttachedParameter<Time>> {
  private chart: IChartApi | null = null
  private series: ISeriesApi<any, any, any> | null = null
  private requestUpdate?: () => void
  private renderData: RenderData | null = null
  private readonly renderer = new PaneObjectsRenderer(() => this.renderData)
  private readonly view = new PaneObjectsView(this.renderer)

  constructor(private input: PaneObjectsInput) {}

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart as IChartApi
    this.series = param.series as ISeriesApi<any, any, any>
    this.requestUpdate = param.requestUpdate
    this.recalculate()
  }

  detached(): void {
    this.chart = null
    this.series = null
    this.requestUpdate = undefined
  }

  updateAllViews(): void {
    this.recalculate()
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.view]
  }

  setInput(input: PaneObjectsInput): void {
    this.input = input
    this.recalculate()
    if (this.requestUpdate) this.requestUpdate()
  }

  private recalculate(): void {
    if (!this.chart || !this.series) {
      this.renderData = null
      return
    }

    const timeScale = this.chart.timeScale()
    const barSpacing = timeScale.options().barSpacing
    const visibleRange = timeScale.getVisibleLogicalRange()
    const toCoord = (value: number | null) => (value === null ? null : Number(value))
    const leftX = visibleRange ? toCoord(timeScale.logicalToCoordinate(visibleRange.from)) : null
    const rightX = visibleRange ? toCoord(timeScale.logicalToCoordinate(visibleRange.to)) : null
    const timeIndex = new Map<number, number>()
    this.input.bars.forEach((bar, index) => {
      timeIndex.set(bar.time, index)
    })

    const barIndexOffsetValue = Number.isFinite(this.input.barIndexOffset)
      ? (this.input.barIndexOffset as number)
      : 0

    const resolveX = (x: number, xloc?: string | null) => {
      if (isNaI64(x)) return null
      const loc = resolveXloc(xloc)
      if (loc === 'bar_time') {
        return toCoord(timeScale.timeToCoordinate(toTimestamp(x)))
      }
      return toCoord(timeScale.logicalToCoordinate((x - barIndexOffsetValue) as unknown as Logical))
    }

    const resolveBarIndex = (x: number, xloc?: string | null) => {
      if (isNaI64(x)) return null
      const loc = resolveXloc(xloc)
      if (loc === 'bar_time') {
        return timeIndex.get(x) ?? null
      }
      return Math.round(x - barIndexOffsetValue)
    }

    const resolvePrice = (value: number) => {
      if (isNaF64(value)) return null
      return toCoord(this.series?.priceToCoordinate(value) ?? null)
    }

    const bgRects: RenderBgRect[] = []
    this.input.bgcolors.forEach((color, index) => {
      if (color === null || color === undefined) return
      const time = this.input.bars[index]?.time
      if (time === undefined) return
      const x = toCoord(timeScale.timeToCoordinate(toTimestamp(time)))
      if (x === null) return
      bgRects.push({
        x,
        width: barSpacing,
        color: colorFromRgba(color) ?? TV_THEME.surface,
      })
    })

    const lines: RenderLine[] = []
    const lineMap = new Map<number, RenderLine>()
    this.input.lines.forEach((line) => {
      const x1 = resolveX(line.x1, line.xloc)
      const x2 = resolveX(line.x2, line.xloc)
      const y1 = resolvePrice(line.y1)
      const y2 = resolvePrice(line.y2)
      if (x1 === null || x2 === null || y1 === null || y2 === null) return

      let x1c = x1
      let y1c = y1
      let x2c = x2
      let y2c = y2

      const extend = line.extend ?? 0
      if (extend !== 0 && x1 !== x2 && leftX !== null && rightX !== null) {
        const slope = (y2 - y1) / (x2 - x1)
        if (extend === 1 || extend === 3) {
          x1c = leftX
          y1c = y1 + slope * (leftX - x1)
        }
        if (extend === 2 || extend === 3) {
          x2c = rightX
          y2c = y1 + slope * (rightX - x1)
        }
      }

      const arrows = resolveArrowStyle(line.style ?? 5)
      const rendered: RenderLine = {
        id: line.id,
        x1: x1c,
        y1: y1c,
        x2: x2c,
        y2: y2c,
        color: colorFromRgba(line.color) ?? TV_THEME.textStrong,
        width: Math.max(line.width ?? 1, 1),
        style: resolveLineStyleCode(line.style),
        arrowStart: arrows.start,
        arrowEnd: arrows.end,
      }
      lines.push(rendered)
      lineMap.set(line.id, rendered)
    })

    const labels: RenderLabel[] = []
    this.input.labels.forEach((label) => {
      const x = resolveX(label.x, label.xloc)
      if (x === null) return
      let yValue = label.y
      const yloc = resolveYloc(label.yloc)
      if (yloc !== 'price') {
        const barIndex = resolveBarIndex(label.x, label.xloc)
        if (barIndex !== null && barIndex >= 0 && barIndex < this.input.bars.length) {
          const bar = this.input.bars[barIndex]
          yValue = yloc === 'abovebar' ? bar.high : bar.low
        }
      }
      const y = resolvePrice(yValue)
      if (y === null) return

      const fontSize = sizeToPx(label.size)
      const fontStyle = textFormatStyle(label.text_formatting)
      const font = `${fontStyle} ${fontSize}px ${TV_THEME_FONT}`
      labels.push({
        x,
        y,
        text: label.text ?? '',
        bgColor: colorFromRgba(label.color) ?? TV_THEME.up,
        textColor: colorFromRgba(label.textcolor) ?? TV_THEME.textStrong,
        font,
        align: textAlignFromCode(label.textalign),
        baseline: 'middle',
        pointer: resolveLabelPointer(label.style),
        paddingX: 6,
        paddingY: 4,
      })
    })

    const boxes: RenderBox[] = []
    this.input.boxes.forEach((box) => {
      const x1 = resolveX(box.left, box.xloc)
      const x2 = resolveX(box.right, box.xloc)
      const y1 = resolvePrice(box.top)
      const y2 = resolvePrice(box.bottom)
      if (x1 === null || x2 === null || y1 === null || y2 === null) return

      let left = x1
      let right = x2
      const extend = box.extend ?? 0
      if (extend !== 0 && leftX !== null && rightX !== null) {
        if (extend === 1 || extend === 3) left = leftX
        if (extend === 2 || extend === 3) right = rightX
      }

      const textSize = sizeToPx(box.text_size)
      const textStyle = textFormatStyle(box.text_formatting)
      const font = `${textStyle} ${textSize}px ${TV_THEME_FONT}`
      boxes.push({
        x1: left,
        y1,
        x2: right,
        y2,
        fillColor: colorFromRgba(box.bgcolor),
        borderColor: colorFromRgba(box.border_color),
        borderWidth: Math.max(box.border_width ?? 1, 0),
        borderStyle: resolveLineStyleCode(box.border_style),
        text: box.text
          ? {
              text: box.text,
              color: colorFromRgba(box.text_color) ?? TV_THEME.textStrong,
              font,
              align: textAlignFromCode(box.text_halign),
              baseline: textValignFromCode(box.text_valign),
              padding: 6,
            }
          : undefined,
      })
    })

    const polylines: RenderPolyline[] = []
    this.input.polylines.forEach((poly) => {
      const points: { x: number; y: number }[] = []
      poly.points.forEach((point) => {
        const xValue = resolveXloc(poly.xloc) === 'bar_time' ? point.time : point.index
        if (isNaI64(xValue) || isNaF64(point.price)) return
        const x = resolveX(xValue, poly.xloc)
        const y = resolvePrice(point.price)
        if (x === null || y === null) return
        points.push({ x, y })
      })
      if (points.length < 2) return
      polylines.push({
        points,
        lineColor: colorFromRgba(poly.line_color) ?? TV_THEME.textStrong,
        lineWidth: Math.max(poly.line_width ?? 1, 1),
        lineStyle: resolveLineStyleCode(poly.line_style),
        fillColor: colorFromRgba(poly.fill_color),
        closed: poly.closed,
      })
    })

    const linefills: RenderLineFill[] = []
    this.input.linefills.forEach((fill) => {
      const line1 = lineMap.get(fill.line1)
      const line2 = lineMap.get(fill.line2)
      if (!line1 || !line2) return
      linefills.push({
        points1: [
          { x: line1.x1, y: line1.y1 },
          { x: line1.x2, y: line1.y2 },
        ],
        points2: [
          { x: line2.x1, y: line2.y1 },
          { x: line2.x2, y: line2.y2 },
        ],
        color: colorFromRgba(fill.color) ?? TV_THEME.textStrong,
      })
    })

    const tables: RenderTable[] = this.input.tables.map((table) => computeTableLayout(table))

    this.renderData = {
      bgRects,
      lines,
      labels,
      boxes,
      polylines,
      linefills,
      tables,
      barSpacing,
    }
  }
}

class PlotMarkersRenderer implements IPrimitivePaneRenderer {
  constructor(private readonly getData: () => RenderPlotMarker[] | null) {}

  draw(target: CanvasRenderingTarget2D): void {
    const markers = this.getData()
    if (!markers || markers.length === 0) return

    target.useMediaCoordinateSpace(({ context }) => {
      const ctx = context
      ctx.save()
      ctx.lineCap = 'butt'

      for (const marker of markers) {
        const size = marker.size
        const half = size / 2
        ctx.strokeStyle = marker.color
        ctx.fillStyle = marker.color

        switch (marker.shape) {
          case 'circle':
            ctx.beginPath()
            ctx.arc(marker.x, marker.y, half, 0, Math.PI * 2)
            ctx.fill()
            break
          case 'diamond':
            ctx.beginPath()
            ctx.moveTo(marker.x, marker.y - half)
            ctx.lineTo(marker.x + half, marker.y)
            ctx.lineTo(marker.x, marker.y + half)
            ctx.lineTo(marker.x - half, marker.y)
            ctx.closePath()
            ctx.fill()
            break
          case 'cross':
            ctx.lineWidth = Math.max(1, Math.round(size / 3))
            ctx.beginPath()
            ctx.moveTo(marker.x - half, marker.y)
            ctx.lineTo(marker.x + half, marker.y)
            ctx.moveTo(marker.x, marker.y - half)
            ctx.lineTo(marker.x, marker.y + half)
            ctx.stroke()
            break
          default:
            break
        }
      }

      ctx.restore()
    })
  }
}

class PlotMarkersView implements IPrimitivePaneView {
  constructor(private readonly rendererInstance: PlotMarkersRenderer) {}

  renderer(): IPrimitivePaneRenderer | null {
    return this.rendererInstance
  }
}

class PlotMarkersPrimitive implements ISeriesPrimitiveBase<SeriesAttachedParameter<Time>> {
  private chart: IChartApi | null = null
  private series: ISeriesApi<any, any, any> | null = null
  private requestUpdate?: () => void
  private markers: PlotMarkerInput[] = []
  private renderData: RenderPlotMarker[] | null = null
  private readonly renderer = new PlotMarkersRenderer(() => this.renderData)
  private readonly view = new PlotMarkersView(this.renderer)

  constructor(markers: PlotMarkerInput[]) {
    this.markers = markers
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart as IChartApi
    this.series = param.series as ISeriesApi<any, any, any>
    this.requestUpdate = param.requestUpdate
    this.recalculate()
  }

  detached(): void {
    this.chart = null
    this.series = null
    this.requestUpdate = undefined
  }

  updateAllViews(): void {
    this.recalculate()
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.view]
  }

  setMarkers(markers: PlotMarkerInput[]): void {
    this.markers = markers
    this.recalculate()
    if (this.requestUpdate) this.requestUpdate()
  }

  private recalculate(): void {
    if (!this.chart || !this.series) {
      this.renderData = null
      return
    }

    const timeScale = this.chart.timeScale()
    const renderMarkers: RenderPlotMarker[] = []
    for (const marker of this.markers) {
      const x = timeScale.timeToCoordinate(marker.time)
      const y = this.series.priceToCoordinate(marker.value)
      if (x === null || y === null) continue
      renderMarkers.push({
        x,
        y,
        color: marker.color,
        shape: marker.shape,
        size: marker.size,
      })
    }

    this.renderData = renderMarkers
  }
}

type TimeGridLinesData = {
  xs: number[]
  color: string
  width: number
}

class TimeGridLinesRenderer implements IPrimitivePaneRenderer {
  private data: TimeGridLinesData | null = null

  update(data: TimeGridLinesData | null) {
    this.data = data
  }

  draw(_target: CanvasRenderingTarget2D, _utils?: DrawingUtils): void {}

  drawBackground(target: CanvasRenderingTarget2D, _utils?: DrawingUtils): void {
    const data = this.data
    if (!data || data.xs.length === 0) return
    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const ctx = context
      ctx.save()
      ctx.strokeStyle = data.color
      ctx.lineWidth = data.width
      ctx.beginPath()
      for (const x of data.xs) {
        const alignedX = Math.round(x) + 0.5
        ctx.moveTo(alignedX, 0)
        ctx.lineTo(alignedX, mediaSize.height)
      }
      ctx.stroke()
      ctx.restore()
    })
  }
}

class TimeGridLinesView implements IPrimitivePaneView {
  constructor(private readonly rendererInstance: TimeGridLinesRenderer) {}

  renderer(): IPrimitivePaneRenderer | null {
    return this.rendererInstance
  }
}

class TimeGridLinesPrimitive implements ISeriesPrimitiveBase<SeriesAttachedParameter<Time>> {
  private chart: IChartApi | null = null
  private requestUpdate?: () => void
  private times: number[]
  private readonly renderer = new TimeGridLinesRenderer()
  private readonly view = new TimeGridLinesView(this.renderer)

  constructor(times: number[]) {
    this.times = times
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart as IChartApi
    this.requestUpdate = param.requestUpdate
    this.recalculate()
  }

  detached(): void {
    this.chart = null
    this.requestUpdate = undefined
  }

  updateAllViews(): void {
    this.recalculate()
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.view]
  }

  setTimes(times: number[]): void {
    this.times = times
    this.recalculate()
    if (this.requestUpdate) this.requestUpdate()
  }

  private recalculate(): void {
    if (!this.chart) {
      this.renderer.update(null)
      return
    }
    const timeScale = this.chart.timeScale()
    const xs: number[] = []
    for (const time of this.times) {
      const coord = timeScale.timeToCoordinate(toTimestamp(time))
      if (coord === null) continue
      xs.push(Number(coord))
    }
    this.renderer.update({
      xs,
      color: TV_THEME.grid,
      width: 1,
    })
  }
}

type PriceGridLinesData = {
  ys: number[]
  color: string
  width: number
}

class PriceGridLinesRenderer implements IPrimitivePaneRenderer {
  private data: PriceGridLinesData | null = null

  update(data: PriceGridLinesData | null) {
    this.data = data
  }

  draw(_target: CanvasRenderingTarget2D, _utils?: DrawingUtils): void {}

  drawBackground(target: CanvasRenderingTarget2D, _utils?: DrawingUtils): void {
    const data = this.data
    if (!data || data.ys.length === 0) return
    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const ctx = context
      ctx.save()
      ctx.strokeStyle = data.color
      ctx.lineWidth = data.width
      ctx.beginPath()
      for (const y of data.ys) {
        const alignedY = Math.round(y) + 0.5
        ctx.moveTo(0, alignedY)
        ctx.lineTo(mediaSize.width, alignedY)
      }
      ctx.stroke()
      ctx.restore()
    })
  }
}

class PriceGridLinesView implements IPrimitivePaneView {
  constructor(private readonly rendererInstance: PriceGridLinesRenderer) {}

  renderer(): IPrimitivePaneRenderer | null {
    return this.rendererInstance
  }
}

class PriceGridLinesPrimitive implements ISeriesPrimitiveBase<SeriesAttachedParameter<Time>> {
  private chart: IChartApi | null = null
  private series: ISeriesApi<any, any, any> | null = null
  private requestUpdate?: () => void
  private prices: number[]
  private readonly renderer = new PriceGridLinesRenderer()
  private readonly view = new PriceGridLinesView(this.renderer)

  constructor(prices: number[]) {
    this.prices = prices
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart as IChartApi
    this.series = param.series as ISeriesApi<any, any, any>
    this.requestUpdate = param.requestUpdate
    this.recalculate()
  }

  detached(): void {
    this.chart = null
    this.series = null
    this.requestUpdate = undefined
  }

  updateAllViews(): void {
    this.recalculate()
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.view]
  }

  setPrices(prices: number[]): void {
    this.prices = prices
    this.recalculate()
    if (this.requestUpdate) this.requestUpdate()
  }

  private recalculate(): void {
    if (!this.chart || !this.series) {
      this.renderer.update(null)
      return
    }
    const ys: number[] = []
    for (const price of this.prices) {
      const coord = this.series.priceToCoordinate(price)
      if (coord === null) continue
      ys.push(Number(coord))
    }
    this.renderer.update({
      ys,
      color: TV_THEME.grid,
      width: 1,
    })
  }
}

type HistoryRequest = {
  earliestTime: number
  range: { from: number; to: number }
}

type ChartViewRange = {
  from: number
  to: number
  barSpacing?: number
  rightOffset?: number
  leftOffset?: number
  fromIndex?: number
  toIndex?: number
}

type ChartPriceRanges = {
  main?: { min: number; max: number }
  indicator?: { min: number; max: number }
}

type PaneProportions = {
  main: number
  indicator: number
}

type ChartPrimitive = ISeriesPrimitiveBase<SeriesAttachedParameter<Time>>

type ChartCanvasProps = {
  bars: OhlcvBar[]
  result: BacktestResult | null
  scriptMetadata: ScriptMetadata | null
  contextKey?: string
  viewRange?: ChartViewRange
  priceRanges?: ChartPriceRanges
  priceScaleMargins?: { top: number; bottom: number }
  indicatorScaleMargins?: { top: number; bottom: number }
  barIndexOffset?: number
  showVolume?: boolean
  paneProportions?: PaneProportions
  hideLabels?: boolean
  hideGrid?: boolean
  gridLineTimes?: number[]
  priceScaleWidth?: number
  priceTicks?: number[]
  indicatorPriceTicks?: number[]
  onRequestMoreHistory?: (request: HistoryRequest) => Promise<number>
  onReady?: () => void
}

export default function ChartCanvas({
  bars,
  result,
  scriptMetadata,
  contextKey = '',
  viewRange,
  priceRanges,
  priceScaleMargins,
  indicatorScaleMargins,
  barIndexOffset,
  showVolume = true,
  paneProportions,
  hideLabels = false,
  hideGrid = false,
  gridLineTimes,
  priceScaleWidth,
  priceTicks,
  indicatorPriceTicks,
  onRequestMoreHistory,
  onReady,
}: ChartCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const seriesRef = useRef<ISeriesApi<any, any, any>[]>([])
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null)
  const primitivesRef = useRef<Array<{ series: ISeriesApi<any, any, any>; primitive: ChartPrimitive }>>([])
  const [chartReady, setChartReady] = useState(false)
  const historyLoadingRef = useRef(false)
  const pendingRangeRef = useRef<{ from: number; to: number; shift: number } | null>(null)
  const lastHistoryTimeRef = useRef<number | null>(null)
  const shouldFitRef = useRef(true)
  const prevContextRef = useRef(contextKey)
  const readyNotifiedRef = useRef(false)

  const hasData = bars.length > 0
  const effectiveBarSpacing = viewRange?.barSpacing ?? 8
  const normalizedLeftOffset = normalizeOffsetToBars(viewRange?.leftOffset, effectiveBarSpacing)
  const normalizedRightOffset = normalizeOffsetToBars(viewRange?.rightOffset, effectiveBarSpacing)
  const normalizedPriceScaleMargins = normalizeScaleMargins(priceScaleMargins)
  const normalizedIndicatorScaleMargins = normalizeScaleMargins(indicatorScaleMargins)
  const viewRangeFromIndex = viewRange?.fromIndex
  const viewRangeToIndex = viewRange?.toIndex
  const hasLogicalRange = Boolean(
    Number.isFinite(viewRangeFromIndex) &&
      Number.isFinite(viewRangeToIndex) &&
      (viewRangeToIndex ?? 0) > (viewRangeFromIndex ?? 0)
  )
  const useLogicalRange = Boolean(
    hasLogicalRange || (viewRange && (normalizedLeftOffset !== 0 || normalizedRightOffset !== 0))
  )
  const effectiveRightOffset = useLogicalRange
    ? 0
    : viewRange
      ? normalizedRightOffset
      : 6
  const useCustomVertGrid = !hideGrid && Boolean(gridLineTimes && gridLineTimes.length > 0)
  const useCustomHorzGrid = !hideGrid && Boolean(
    (priceTicks && priceTicks.length > 0) ||
      (indicatorPriceTicks && indicatorPriceTicks.length > 0)
  )

  const showScales = !hideLabels
  const chartOptions = useMemo(
    () => ({
      layout: {
        background: {
          type: ColorType.VerticalGradient,
          topColor: TV_THEME.backgroundTop,
          bottomColor: TV_THEME.backgroundBottom,
        },
        textColor: TV_THEME.text,
        fontFamily: TV_THEME_FONT,
        panes: {
          separatorColor: TV_THEME.grid,
          separatorHoverColor: 'transparent',
        },
      },
      localization: {
        locale: 'en-US',
        priceFormatter: (value: number) =>
          value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      },
      grid: {
        vertLines: hideGrid
          ? { color: 'transparent', visible: false }
          : useCustomVertGrid
            ? { color: TV_THEME.grid, visible: false }
            : { color: TV_THEME.grid },
        horzLines: hideGrid
          ? { color: 'transparent', visible: false }
          : useCustomHorzGrid
            ? { color: TV_THEME.grid, visible: false }
            : { color: TV_THEME.grid },
      },
      crosshair: {
        mode: 0,
        vertLine: {
          color: TV_THEME.crosshair,
          width: 1 as LineWidth,
          style: LineStyle.Dashed,
        },
        horzLine: {
          color: TV_THEME.crosshair,
          width: 1 as LineWidth,
          style: LineStyle.Dashed,
        },
      },
      rightPriceScale: {
        borderColor: TV_THEME.axisBorder,
        textColor: hideLabels ? 'transparent' : TV_THEME.text,
        visible: showScales,
        borderVisible: showScales,
        ticksVisible: showScales,
        minimumWidth:
          priceScaleWidth && Number.isFinite(priceScaleWidth) && priceScaleWidth > 0
            ? Math.round(priceScaleWidth)
            : 0,
        ...(normalizedPriceScaleMargins ? { scaleMargins: normalizedPriceScaleMargins } : {}),
      },
      timeScale: {
        borderColor: TV_THEME.axisBorder,
        visible: showScales,
        timeVisible: showScales,
        secondsVisible: false,
        rightOffset: effectiveRightOffset,
        barSpacing: effectiveBarSpacing,
        minBarSpacing: 4,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
      handleScale: {
        mouseWheel: true,
        pinch: true,
        axisPressedMouseMove: true,
      },
    }),
    [
      effectiveBarSpacing,
      effectiveRightOffset,
      hideLabels,
      hideGrid,
      useCustomVertGrid,
      useCustomHorzGrid,
      priceScaleWidth,
      normalizedPriceScaleMargins,
      showScales,
    ]
  )

  useEffect(() => {
    if (!containerRef.current) return

    let chart: IChartApi | null = null
    const initChart = (width: number, height: number) => {
      if (width === 0 || height === 0) return
      if (!chart && containerRef.current) {
        chart = createChart(containerRef.current, {
          ...chartOptions,
          width,
          height,
        })
        chartRef.current = chart
        setChartReady(true)
      } else if (chart) {
        chart.applyOptions({ width, height })
      }
    }

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      const { width, height } = entry.contentRect
      initChart(width, height)
    })
    resizeObserver.observe(containerRef.current)
    const initialRect = containerRef.current.getBoundingClientRect()
    initChart(initialRect.width, initialRect.height)

    return () => {
      resizeObserver.disconnect()
      if (chart) {
        chart.remove()
        chartRef.current = null
        setChartReady(false)
      }
    }
  }, [chartOptions])

  useEffect(() => {
    if (prevContextRef.current !== contextKey) {
      shouldFitRef.current = true
      prevContextRef.current = contextKey
      pendingRangeRef.current = null
      lastHistoryTimeRef.current = null
      readyNotifiedRef.current = false
    }
  }, [contextKey])

  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !chartReady) return

    primitivesRef.current.forEach(({ series, primitive }) => {
      series.detachPrimitive(primitive)
    })
    primitivesRef.current = []

    seriesRef.current.forEach((series) => chart.removeSeries(series))
    seriesRef.current = []
    if (markersRef.current) {
      markersRef.current.detach()
      markersRef.current = null
    }

    const panes = chart.panes()
    for (let i = panes.length - 1; i >= 1; i -= 1) {
      chart.removePane(i)
    }

    if (!hasData) {
      return
    }

    const gridLinesAttached = { main: false, indicator: false, volume: false }
    const priceGridLinesAttached = { main: false, indicator: false }
    const attachGridLines = (
      series: ISeriesApi<any, any, any> | null,
      pane: 'main' | 'indicator' | 'volume'
    ) => {
      if (!series || !useCustomVertGrid || gridLinesAttached[pane]) return
      const primitive = new TimeGridLinesPrimitive(gridLineTimes ?? [])
      series.attachPrimitive(primitive)
      primitivesRef.current.push({ series, primitive })
      gridLinesAttached[pane] = true
    }
    const attachPriceGridLines = (
      series: ISeriesApi<any, any, any> | null,
      pane: 'main' | 'indicator',
      prices?: number[]
    ) => {
      if (!series || !prices || prices.length === 0 || priceGridLinesAttached[pane]) return
      const primitive = new PriceGridLinesPrimitive(prices)
      series.attachPrimitive(primitive)
      primitivesRef.current.push({ series, primitive })
      priceGridLinesAttached[pane] = true
    }

    const safeResult: SafeResult =
      result ?? {
        trades: [],
        plots: {},
        plotColors: {},
        plotDefinitions: [],
        hlines: [],
        fills: [],
        bgcolors: [],
        barcolors: [],
        plotCandles: [],
        plotBars: [],
        lines: [],
        labels: [],
        boxes: [],
        tables: [],
        polylines: [],
        linefills: [],
      }

    const mainPane = chart.panes()[0]
    const hasIndicatorPane = Boolean(scriptMetadata && !scriptMetadata.overlay)
    const hasVolumePane = showVolume
    
    // Use custom pane proportions if provided, otherwise use defaults
    let mainStretch: number
    let indicatorStretch: number
    if (paneProportions && hasIndicatorPane) {
      // Use a higher resolution so ratios stay closer to TradingView.
      const total = 1000
      mainStretch = Math.max(1, Math.round(paneProportions.main * total))
      indicatorStretch = Math.max(1, Math.round(paneProportions.indicator * total))
    } else {
      // Default proportions matching TradingView (~60:40 main:indicator ratio)
      mainStretch = hasIndicatorPane
        ? hasVolumePane
          ? 5
          : 6
        : hasVolumePane
          ? 9
          : 10
      indicatorStretch = hasVolumePane ? 3 : 4
    }
    mainPane.setStretchFactor(mainStretch)

    let indicatorPaneIndex = 0
    let indicatorSeries: ISeriesApi<any, any, any> | null = null
    if (hasIndicatorPane) {
      const indicatorPane = chart.addPane()
      indicatorPane.setStretchFactor(indicatorStretch)
      indicatorPaneIndex = indicatorPane.paneIndex()
    }

    let volumePaneIndex: number | null = null
    let volumeSeries: ISeriesApi<any, any, any> | null = null
    if (hasVolumePane) {
      const volumePane = chart.addPane()
      volumePane.setStretchFactor(1)
      volumePaneIndex = volumePane.paneIndex()
    }

    const showSeriesLabels = !hideLabels
    const candleSeries = chart.addSeries(
      CandlestickSeries,
      {
        upColor: TV_THEME.up,
        downColor: TV_THEME.down,
        wickUpColor: TV_THEME.up,
        wickDownColor: TV_THEME.down,
        borderUpColor: TV_THEME.up,
        borderDownColor: TV_THEME.down,
        priceLineVisible: showSeriesLabels,
        lastValueVisible: showSeriesLabels,
      },
      0
    )
    candleSeries.setData(buildCandles(bars, safeResult.barcolors))
    seriesRef.current.push(candleSeries)
    attachGridLines(candleSeries, 'main')
    attachPriceGridLines(candleSeries, 'main', priceTicks)

    if (volumePaneIndex !== null) {
      volumeSeries = chart.addSeries(
        HistogramSeries,
        {
          priceScaleId: 'volume',
          base: 0,
          priceLineVisible: false,
          lastValueVisible: showSeriesLabels,
        },
        volumePaneIndex
      )
      volumeSeries.setData(buildVolume(bars))
      const volumeScale = chart.priceScale('volume', volumePaneIndex)
      volumeScale.applyOptions({
        scaleMargins: { top: 0.1, bottom: 0 },
        visible: false,
      })
      seriesRef.current.push(volumeSeries)
      attachGridLines(volumeSeries, 'volume')
    }

    const plotDefs = safeResult.plotDefinitions || []
    const plotValues = safeResult.plots || {}
    const plotColorsMap = safeResult.plotColors || {}
    const plotDefMap = new Map(plotDefs.map((plot) => [plot.id, plot]))
    const plotIndexById = new Map(plotDefs.map((plot, index) => [plot.id, index]))
    const plotDefsForRender = plotDefs

    plotDefsForRender.forEach((plot, index) => {
      const values = plotValues[plot.id]
      if (!values) return

      const colors = plotColorsMap[plot.id]
      const paletteIndex = plotIndexById.get(plot.id) ?? index
      const { data, color } = normalizePlotSeries(plot, values, bars, paletteIndex, colors)
      const targetPaneIndex = plot.force_overlay || scriptMetadata?.overlay ? 0 : indicatorPaneIndex

      if (isHistogramPlot(plot.plot_type)) {
        const baseValue = plot.histbase ?? 0
        const barWidth = resolveHistogramBarWidth(
          plot.plot_type,
          plot.linewidth,
          effectiveBarSpacing
        )
        const series = chart.addCustomSeries(
          new HistogramBarsView(),
          {
            color,
            baseValue,
            barWidth,
          } as HistogramSeriesOptions,
          targetPaneIndex
        )
        const histData: HistogramBarData[] = data.map((point) =>
          point.value === undefined
            ? { time: point.time }
            : { time: point.time, value: point.value, color: point.color ?? color }
        )
        series.setData(histData)
        seriesRef.current.push(series)
        if (indicatorPaneIndex !== 0 && targetPaneIndex === indicatorPaneIndex && !indicatorSeries) {
          indicatorSeries = series
          attachGridLines(series, 'indicator')
          attachPriceGridLines(series, 'indicator', indicatorPriceTicks)
        }
        return
      }

      if (isAreaPlot(plot.plot_type)) {
        const baseValue = plot.histbase ?? 0
        const fillData: FillBandData[] = data.map((point) =>
          point.value === undefined
            ? { time: point.time }
            : {
                time: point.time,
                upper: point.value,
                lower: baseValue,
              }
        )

        const fillSeries = chart.addCustomSeries(
          new FillBandView(),
          { color, fillMode: 'gradient' },
          targetPaneIndex
        )
        fillSeries.setData(fillData)
        seriesRef.current.push(fillSeries)

        const lineSeries = chart.addSeries(
          LineSeries,
          {
            color,
            lineWidth: toLineWidth(plot.linewidth),
            lineStyle: resolveLineStyle(plot.style),
            lineType: resolveLineType(plot.plot_type),
            priceLineVisible: plot.trackprice && showSeriesLabels,
            lastValueVisible: showSeriesLabels,
          },
          targetPaneIndex
        )
        lineSeries.setData(data as Array<LineData<UTCTimestamp> | WhitespaceData<UTCTimestamp>>)
        seriesRef.current.push(lineSeries)
        if (indicatorPaneIndex !== 0 && targetPaneIndex === indicatorPaneIndex && !indicatorSeries) {
          indicatorSeries = lineSeries
          attachGridLines(lineSeries, 'indicator')
          attachPriceGridLines(lineSeries, 'indicator', indicatorPriceTicks)
        }
        return
      }

      const markerShape = markerShapeForPlot(plot.plot_type)
      const series = chart.addSeries(
        LineSeries,
        {
          color,
          lineWidth: toLineWidth(plot.linewidth),
          lineStyle: resolveLineStyle(plot.style),
          lineType: resolveLineType(plot.plot_type),
          lineVisible: lineVisibleForPlot(plot.plot_type),
          priceLineVisible: plot.trackprice && showSeriesLabels,
          lastValueVisible: showSeriesLabels,
          pointMarkersVisible: false,
        },
        targetPaneIndex
      )
      series.setData(data as Array<LineData<UTCTimestamp> | WhitespaceData<UTCTimestamp>>)
      seriesRef.current.push(series)
      if (markerShape) {
        const markerSize = Math.max(4, Math.round(plot.linewidth * 2 + 2))
        const markers = data
          .filter((point): point is { time: UTCTimestamp; value: number; color?: string } =>
            point.value !== undefined
          )
          .map((point) => ({
            time: point.time,
            value: point.value,
            color: point.color ?? color,
            shape: markerShape,
            size: markerSize,
          }))
        if (markers.length > 0) {
          const primitive = new PlotMarkersPrimitive(markers)
          series.attachPrimitive(primitive)
          primitivesRef.current.push({ series, primitive })
        }
      }
      if (indicatorPaneIndex !== 0 && targetPaneIndex === indicatorPaneIndex && !indicatorSeries) {
        indicatorSeries = series
        attachGridLines(series, 'indicator')
        attachPriceGridLines(series, 'indicator', indicatorPriceTicks)
      }
    })

    safeResult.fills.forEach((fill) => {
      const plot1 = plotDefMap.get(fill.plot1_id)
      const plot2 = plotDefMap.get(fill.plot2_id)
      const values1 = plotValues[fill.plot1_id]
      const values2 = plotValues[fill.plot2_id]

      if (!plot1 || !plot2 || !values1 || !values2) return

      const aligned1 = alignPlotValues(plot1, values1, bars.length)
      const aligned2 = alignPlotValues(plot2, values2, bars.length)
      const fillColor = colorFromRgba(fill.color) ?? TV_THEME.text
      const targetPaneIndex = plot1.force_overlay || scriptMetadata?.overlay ? 0 : indicatorPaneIndex

      const fillData: FillBandData[] = bars.map((bar, idx) => {
        const v1 = aligned1[idx]
        const v2 = aligned2[idx]
        if (v1 === null || v1 === undefined || v2 === null || v2 === undefined) {
          return { time: toTimestamp(bar.time) }
        }
        return {
          time: toTimestamp(bar.time),
          upper: Math.max(v1, v2),
          lower: Math.min(v1, v2),
        }
      })

      const series = chart.addCustomSeries(
        new FillBandView(),
        { color: fillColor, fillMode: 'solid' },
        targetPaneIndex
      )
      series.setData(fillData)
      seriesRef.current.push(series)
    })

    const hlineSeries =
      hasIndicatorPane && !scriptMetadata?.overlay && indicatorSeries ? indicatorSeries : candleSeries
    safeResult.hlines.forEach((hline) => {
      hlineSeries.createPriceLine({
        price: hline.price,
        color: colorFromRgba(hline.color) ?? TV_THEME.text,
        lineWidth: toLineWidth(hline.linewidth),
        lineStyle: resolveLineStyle(hline.linestyle),
        axisLabelVisible: showSeriesLabels,
        title: showSeriesLabels ? hline.title : '',
      })
    })

    safeResult.plotBars.forEach((plot) => {
      const series = chart.addSeries(
        BarSeries,
        {
          priceLineVisible: false,
          lastValueVisible: showSeriesLabels,
        },
        0
      )

      const barData: Array<BarData<UTCTimestamp> | WhitespaceData<UTCTimestamp>> = plot.open.map(
        (_, i) => {
        if (
          plot.open[i] === null ||
          plot.high[i] === null ||
          plot.low[i] === null ||
          plot.close[i] === null
        ) {
          return { time: toTimestamp(bars[i].time) }
        }
        return {
          time: toTimestamp(bars[i].time),
          open: plot.open[i] as number,
          high: plot.high[i] as number,
          low: plot.low[i] as number,
          close: plot.close[i] as number,
          color: colorFromRgba(plot.color[i]) ?? undefined,
        }
      })
      series.setData(barData)
      seriesRef.current.push(series)
    })

    safeResult.plotCandles.forEach((plot) => {
      const series = chart.addSeries(
        CandlestickSeries,
        {
          priceLineVisible: false,
          lastValueVisible: showSeriesLabels,
        },
        0
      )

      const candleData: Array<CandlestickData<UTCTimestamp> | WhitespaceData<UTCTimestamp>> =
        plot.open.map((_, i) => {
        if (
          plot.open[i] === null ||
          plot.high[i] === null ||
          plot.low[i] === null ||
          plot.close[i] === null
        ) {
          return { time: toTimestamp(bars[i].time) }
        }
        return {
          time: toTimestamp(bars[i].time),
          open: plot.open[i] as number,
          high: plot.high[i] as number,
          low: plot.low[i] as number,
          close: plot.close[i] as number,
          color: colorFromRgba(plot.color[i]) ?? undefined,
          wickColor: colorFromRgba(plot.wickcolor[i]) ?? undefined,
          borderColor: colorFromRgba(plot.bordercolor[i]) ?? undefined,
        }
      })
      series.setData(candleData)
      seriesRef.current.push(series)
    })

    const markers = buildTradeMarkers(
      bars,
      safeResult.trades,
      Number.isFinite(barIndexOffset) ? (barIndexOffset as number) : 0
    )
    if (markers.length > 0) {
      markersRef.current = createSeriesMarkers(candleSeries, markers)
    }

    const overlayEnabled = scriptMetadata?.overlay ?? true
    const bgcolors = safeResult.bgcolors ?? []
    const allLines = safeResult.lines ?? []
    const allLabels = safeResult.labels ?? []
    const allBoxes = safeResult.boxes ?? []
    const allPolylines = safeResult.polylines ?? []
    const allLinefills = safeResult.linefills ?? []
    const allTables = safeResult.tables ?? []

    const mainLines: LineObject[] = []
    const indicatorLines: LineObject[] = []
    const linePane = new Map<number, 'main' | 'indicator'>()

    allLines.forEach((line) => {
      const isMain = overlayEnabled || line.force_overlay
      linePane.set(line.id, isMain ? 'main' : 'indicator')
      if (isMain) mainLines.push(line)
      else indicatorLines.push(line)
    })

    const mainLabels: LabelObject[] = []
    const indicatorLabels: LabelObject[] = []
    allLabels.forEach((label) => {
      if (overlayEnabled || label.force_overlay) mainLabels.push(label)
      else indicatorLabels.push(label)
    })

    const mainBoxes: BoxObject[] = []
    const indicatorBoxes: BoxObject[] = []
    allBoxes.forEach((box) => {
      if (overlayEnabled || box.force_overlay) mainBoxes.push(box)
      else indicatorBoxes.push(box)
    })

    const mainPolylines: PolylineObject[] = []
    const indicatorPolylines: PolylineObject[] = []
    allPolylines.forEach((poly) => {
      if (overlayEnabled || poly.force_overlay) mainPolylines.push(poly)
      else indicatorPolylines.push(poly)
    })

    const mainTables: TableObject[] = []
    const indicatorTables: TableObject[] = []
    allTables.forEach((table) => {
      if (overlayEnabled || table.force_overlay) mainTables.push(table)
      else indicatorTables.push(table)
    })

    const mainLinefills: LineFillObject[] = []
    const indicatorLinefills: LineFillObject[] = []
    allLinefills.forEach((fill) => {
      const pane1 = linePane.get(fill.line1)
      const pane2 = linePane.get(fill.line2)
      if (!pane1 || pane1 !== pane2) return
      if (pane1 === 'main') mainLinefills.push(fill)
      else indicatorLinefills.push(fill)
    })

    const mainInput: PaneObjectsInput = {
      bars,
      barIndexOffset,
      bgcolors: overlayEnabled ? bgcolors : [],
      lines: mainLines,
      labels: mainLabels,
      boxes: mainBoxes,
      polylines: mainPolylines,
      linefills: mainLinefills,
      tables: mainTables,
    }

    const indicatorInput: PaneObjectsInput = {
      bars,
      barIndexOffset,
      bgcolors: overlayEnabled ? [] : bgcolors,
      lines: indicatorLines,
      labels: indicatorLabels,
      boxes: indicatorBoxes,
      polylines: indicatorPolylines,
      linefills: indicatorLinefills,
      tables: indicatorTables,
    }

    const hasObjects = (input: PaneObjectsInput) =>
      input.bgcolors.some((color) => color !== null && color !== undefined) ||
      input.lines.length > 0 ||
      input.labels.length > 0 ||
      input.boxes.length > 0 ||
      input.polylines.length > 0 ||
      input.linefills.length > 0 ||
      input.tables.length > 0

    if (hasObjects(mainInput)) {
      const primitive = new PaneObjectsPrimitive(mainInput)
      candleSeries.attachPrimitive(primitive)
      primitivesRef.current.push({ series: candleSeries, primitive })
    }

    if (!overlayEnabled && indicatorPaneIndex !== 0 && hasObjects(indicatorInput)) {
      let targetSeries: ISeriesApi<any, any, any> | null = indicatorSeries
      if (!targetSeries) {
        const range = collectPanePriceRange(indicatorInput)
        const dummySeries = chart.addSeries(
          LineSeries,
          {
            color: 'rgba(0, 0, 0, 0)',
            lineWidth: 1,
            lineVisible: false,
            lastValueVisible: false,
            priceLineVisible: false,
          },
          indicatorPaneIndex
        )
        const dummyData: Array<LineData<UTCTimestamp> | WhitespaceData<UTCTimestamp>> = bars.map(
          (bar, index) => {
            if (!range) return { time: toTimestamp(bar.time) }
            if (index === 0) return { time: toTimestamp(bar.time), value: range.min }
            if (index === bars.length - 1) return { time: toTimestamp(bar.time), value: range.max }
            return { time: toTimestamp(bar.time) }
          }
        )
        dummySeries.setData(dummyData)
        seriesRef.current.push(dummySeries)
        attachGridLines(dummySeries, 'indicator')
        attachPriceGridLines(dummySeries, 'indicator', indicatorPriceTicks)
        targetSeries = dummySeries
      }
      if (targetSeries) {
        const primitive = new PaneObjectsPrimitive(indicatorInput)
        targetSeries.attachPrimitive(primitive)
        primitivesRef.current.push({ series: targetSeries, primitive })
      }
    }

    const hasViewRange =
      viewRange &&
      Number.isFinite(viewRange.from) &&
      Number.isFinite(viewRange.to)
    const hasMainRange =
      priceRanges?.main &&
      Number.isFinite(priceRanges.main.min) &&
      Number.isFinite(priceRanges.main.max) &&
      priceRanges.main.min !== priceRanges.main.max
    const hasIndicatorRange =
      priceRanges?.indicator &&
      Number.isFinite(priceRanges.indicator.min) &&
      Number.isFinite(priceRanges.indicator.max) &&
      priceRanges.indicator.min !== priceRanges.indicator.max

    if (hasMainRange) {
      const mainScale = chart.priceScale('right', 0)
      mainScale.applyOptions({ autoScale: false })
      mainScale.setVisibleRange({
        from: priceRanges!.main!.min,
        to: priceRanges!.main!.max,
      })
    }
    if (hasIndicatorRange && indicatorPaneIndex !== 0) {
      const indicatorScale = chart.priceScale('right', indicatorPaneIndex)
      indicatorScale.applyOptions({ autoScale: false })
      indicatorScale.setVisibleRange({
        from: priceRanges!.indicator!.min,
        to: priceRanges!.indicator!.max,
      })
    }
    if (normalizedIndicatorScaleMargins && indicatorPaneIndex !== 0) {
      const indicatorScale = chart.priceScale('right', indicatorPaneIndex)
      indicatorScale.applyOptions({ scaleMargins: normalizedIndicatorScaleMargins })
    }

    if (hasViewRange) {
      if (hasLogicalRange) {
        chart.timeScale().setVisibleLogicalRange({
          from: (viewRangeFromIndex ?? 0) - normalizedLeftOffset,
          to: (viewRangeToIndex ?? 0) + normalizedRightOffset,
        })
      } else {
        const fromIndex = findBarIndexByTime(bars, viewRange.from)
        const toIndex = findBarIndexByTime(bars, viewRange.to)
        if (useLogicalRange && fromIndex !== null && toIndex !== null) {
          chart.timeScale().setVisibleLogicalRange({
            from: fromIndex - normalizedLeftOffset,
            to: toIndex + normalizedRightOffset,
          })
        } else {
          chart.timeScale().setVisibleRange({
            from: toTimestamp(viewRange.from),
            to: toTimestamp(viewRange.to),
          })
        }
      }
      shouldFitRef.current = false
    } else if (shouldFitRef.current && !pendingRangeRef.current) {
      chart.timeScale().fitContent()
      shouldFitRef.current = false
    }
    if (hasData && !readyNotifiedRef.current) {
      readyNotifiedRef.current = true
      if (onReady) {
        onReady()
      }
    }
  }, [
    bars,
    hasData,
    result,
    scriptMetadata,
    chartReady,
    onReady,
    viewRange,
    priceRanges,
    showVolume,
    gridLineTimes,
    priceTicks,
    indicatorPriceTicks,
    normalizedIndicatorScaleMargins,
    barIndexOffset,
    effectiveBarSpacing,
  ])

  useEffect(() => {
    if (!onRequestMoreHistory) return
    const chart = chartRef.current
    if (!chart || !chartReady) return
    const timeScale = chart.timeScale()

    const handleRangeChange = async () => {
      if (historyLoadingRef.current) return
      if (bars.length < 5) return
      const range = timeScale.getVisibleLogicalRange()
      if (!range) return
      if (range.from > 10) return

      const earliest = bars[0]?.time
      if (!earliest) return
      if (lastHistoryTimeRef.current === earliest) return

      historyLoadingRef.current = true
      lastHistoryTimeRef.current = earliest
      pendingRangeRef.current = { from: range.from, to: range.to, shift: 0 }

      try {
        const added = await onRequestMoreHistory({ earliestTime: earliest, range })
        if (added > 0) {
          if (pendingRangeRef.current) {
            pendingRangeRef.current.shift = added
          }
        } else {
          pendingRangeRef.current = null
        }
      } catch {
        pendingRangeRef.current = null
      } finally {
        historyLoadingRef.current = false
      }
    }

    timeScale.subscribeVisibleLogicalRangeChange(handleRangeChange)
    return () => {
      timeScale.unsubscribeVisibleLogicalRangeChange(handleRangeChange)
    }
  }, [chartReady, bars, onRequestMoreHistory])

  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !pendingRangeRef.current) return
    const range = pendingRangeRef.current
    pendingRangeRef.current = null
    if (Number.isFinite(range.from) && Number.isFinite(range.to)) {
      chart
        .timeScale()
        .setVisibleLogicalRange({ from: range.from + range.shift, to: range.to + range.shift })
    } else if (shouldFitRef.current) {
      chart.timeScale().fitContent()
      shouldFitRef.current = false
    }
  }, [bars.length])

  return (
    <div className="h-full w-full relative">
      {!hasData && (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
          No data - loading market history...
        </div>
      )}
      <div ref={containerRef} className="absolute inset-0" />
    </div>
  )
}
