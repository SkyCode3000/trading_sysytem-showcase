import {
  BarSeries,
  CandlestickSeries,
  ColorType,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type ISeriesPrimitiveBase,
  type LineData,
  type LineWidth,
  type SeriesAttachedParameter,
  type Time,
  type UTCTimestamp,
  type WhitespaceData,
} from 'lightweight-charts'
import { useEffect, useMemo, useRef, useState } from 'react'
import { TV_THEME, TV_THEME_FONT } from '../chart/theme'
import type { BacktestResult, OhlcvBar } from '../store/appStore'
import type {
  BarPlot,
  BoxObject,
  CandlePlot,
  LabelObject,
  LineFillObject,
  LineObject,
  PlotDef,
  PlotStyle,
  PolylineObject,
  ScriptMetadata,
  Syminfo,
  TableObject,
} from '../lib/api'
import {
  colorFromRgba,
  normalizeOffsetToBars,
  normalizeScaleMargins,
  toLineWidth,
  toTimestamp,
} from './chartCanvas/helpers'
import {
  alignPlotValues,
  buildBarPlotData,
  buildCandles,
  buildCandlePlotData,
  buildTradeMarkers,
  buildVolume,
  findBarIndexByTime,
  isAreaPlot,
  isHistogramPlot,
  lineVisibleForPlot,
  markerShapeForPlot,
  normalizePlotSeries,
  resolveHistogramBarWidth,
  resolveLineStyle,
  resolveLineType,
} from './chartCanvas/plotSeries'
import {
  FillBandView,
  HistogramBarsView,
  type FillBandData,
  type HistogramBarData,
  type HistogramSeriesOptions,
} from './chartCanvas/customSeries'
import {
  PaneObjectsPrimitive,
  collectPanePriceRange,
  hasPaneObjects,
  type PaneObjectsInput,
} from './chartCanvas/objects'
import { PlotMarkersPrimitive } from './chartCanvas/markers'
import { PriceGridLinesPrimitive, TimeGridLinesPrimitive } from './chartCanvas/gridLines'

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

type OverlaySplit<T> = {
  main: T[]
  indicator: T[]
}

const DEFAULT_SAFE_RESULT: SafeResult = {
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

type SeriesPriceFormat = {
  minMove: number
  precision: number
}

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

const resolveSyminfoPriceFormat = (syminfo?: Syminfo | null): SeriesPriceFormat | null => {
  if (!syminfo) return null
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
  const mintick = syminfo.mintick ?? null
  if (Number.isFinite(mintick) && mintick && mintick > 0) {
    const precision = precisionFromMinMove(mintick) ?? 2
    return { minMove: mintick, precision }
  }
  return null
}

const resolvePlotPriceFormat = (
  plot: PlotDef,
  paneIndex: number,
  mainFormat: SeriesPriceFormat | null
): SeriesPriceFormat | null => {
  if (paneIndex === 0) return mainFormat
  if (plot.precision === null || plot.precision === undefined) return null
  const precision = normalizePrecision(plot.precision)
  const minMove = Math.pow(10, -precision)
  return { minMove, precision }
}

const buildPriceFormatOptions = (format: SeriesPriceFormat | null) =>
  format
    ? {
        priceFormat: {
          type: 'price',
          minMove: format.minMove,
          precision: format.precision,
        },
      }
    : {}

const roundToStep = (value: number, step: number) => {
  if (!Number.isFinite(step) || step <= 0) return value
  const rounded = Math.round(value / step) * step
  return Math.abs(rounded) < 1e-12 ? 0 : rounded
}

const formatPriceValue = (value: number, format: SeriesPriceFormat | null) => {
  if (!Number.isFinite(value)) return String(value)
  if (!format) return value.toString()
  const rounded = roundToStep(value, format.minMove)
  return rounded.toFixed(format.precision)
}

const splitByOverlay = <T extends { force_overlay?: boolean }>(
  items: T[],
  overlayEnabled: boolean
): OverlaySplit<T> => {
  const main: T[] = []
  const indicator: T[] = []
  for (const item of items) {
    if (overlayEnabled || item.force_overlay) {
      main.push(item)
    } else {
      indicator.push(item)
    }
  }
  return { main, indicator }
}

const splitLinesByPane = (lines: LineObject[], overlayEnabled: boolean) => {
  const main: LineObject[] = []
  const indicator: LineObject[] = []
  const linePane = new Map<number, 'main' | 'indicator'>()
  for (const line of lines) {
    const isMain = overlayEnabled || line.force_overlay
    linePane.set(line.id, isMain ? 'main' : 'indicator')
    if (isMain) {
      main.push(line)
    } else {
      indicator.push(line)
    }
  }
  return { main, indicator, linePane }
}

const resolvePaneStretch = (
  paneProportions: PaneProportions | undefined,
  hasIndicatorPane: boolean,
  hasVolumePane: boolean
) => {
  if (paneProportions && hasIndicatorPane) {
    const total = 1000
    return {
      mainStretch: Math.max(1, Math.round(paneProportions.main * total)),
      indicatorStretch: Math.max(1, Math.round(paneProportions.indicator * total)),
    }
  }

  const mainStretch = hasIndicatorPane ? (hasVolumePane ? 5 : 6) : hasVolumePane ? 9 : 10
  const indicatorStretch = hasVolumePane ? 3 : 4
  return { mainStretch, indicatorStretch }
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

  const safeResult = useMemo(() => result ?? DEFAULT_SAFE_RESULT, [result])
  const syminfo = result?.syminfo ?? null
  const mainPriceFormat = useMemo(() => resolveSyminfoPriceFormat(syminfo), [syminfo])
  const priceLabelFormatter = useMemo(
    () => (value: number) => formatPriceValue(value, mainPriceFormat),
    [mainPriceFormat]
  )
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
  const effectiveRightOffset = useLogicalRange ? 0 : viewRange ? normalizedRightOffset : 6
  const useCustomVertGrid = !hideGrid && Boolean(gridLineTimes && gridLineTimes.length > 0)
  const useCustomHorzGrid = !hideGrid && Boolean(
    (priceTicks && priceTicks.length > 0) ||
      (indicatorPriceTicks && indicatorPriceTicks.length > 0)
  )
  const showScales = !hideLabels
  const barIndexOffsetValue = Number.isFinite(barIndexOffset) ? (barIndexOffset as number) : 0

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

    const mainPriceFormatOptions = buildPriceFormatOptions(mainPriceFormat)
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

    const mainPane = chart.panes()[0]
    const hasIndicatorPane = Boolean(scriptMetadata && !scriptMetadata.overlay)
    const hasVolumePane = showVolume
    const { mainStretch, indicatorStretch } = resolvePaneStretch(
      paneProportions,
      hasIndicatorPane,
      hasVolumePane
    )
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
        ...mainPriceFormatOptions,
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

    plotDefs.forEach((plot, index) => {
      const values = plotValues[plot.id]
      if (!values) return

      const colors = plotColorsMap[plot.id]
      const paletteIndex = plotIndexById.get(plot.id) ?? index
      const { data, color } = normalizePlotSeries(plot, values, bars, paletteIndex, colors)
      const targetPaneIndex = plot.force_overlay || scriptMetadata?.overlay ? 0 : indicatorPaneIndex
      const plotPriceFormat = resolvePlotPriceFormat(plot, targetPaneIndex, mainPriceFormat)
      const plotPriceFormatOptions = buildPriceFormatOptions(plotPriceFormat)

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
            ...plotPriceFormatOptions,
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
          { color, fillMode: 'gradient', ...plotPriceFormatOptions },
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
            ...plotPriceFormatOptions,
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
          ...plotPriceFormatOptions,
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
      const fillPriceFormat = resolvePlotPriceFormat(plot1, targetPaneIndex, mainPriceFormat)
      const fillPriceFormatOptions = buildPriceFormatOptions(fillPriceFormat)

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
        { color: fillColor, fillMode: 'solid', ...fillPriceFormatOptions },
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
          ...mainPriceFormatOptions,
        },
        0
      )
      series.setData(buildBarPlotData(bars, plot))
      seriesRef.current.push(series)
    })

    safeResult.plotCandles.forEach((plot) => {
      const series = chart.addSeries(
        CandlestickSeries,
        {
          priceLineVisible: false,
          lastValueVisible: showSeriesLabels,
          ...mainPriceFormatOptions,
        },
        0
      )
      series.setData(buildCandlePlotData(bars, plot))
      seriesRef.current.push(series)
    })

    const markers = buildTradeMarkers(
      bars,
      safeResult.trades,
      barIndexOffsetValue,
      priceLabelFormatter
    )
    if (markers.length > 0) {
      markersRef.current = createSeriesMarkers(candleSeries, markers)
    }

    const overlayEnabled = scriptMetadata?.overlay ?? true
    const allLines = safeResult.lines ?? []
    const allLabels = safeResult.labels ?? []
    const allBoxes = safeResult.boxes ?? []
    const allPolylines = safeResult.polylines ?? []
    const allLinefills = safeResult.linefills ?? []
    const allTables = safeResult.tables ?? []

    const { main: mainLines, indicator: indicatorLines, linePane } = splitLinesByPane(
      allLines,
      overlayEnabled
    )
    const { main: mainLabels, indicator: indicatorLabels } = splitByOverlay(
      allLabels,
      overlayEnabled
    )
    const { main: mainBoxes, indicator: indicatorBoxes } = splitByOverlay(
      allBoxes,
      overlayEnabled
    )
    const { main: mainPolylines, indicator: indicatorPolylines } = splitByOverlay(
      allPolylines,
      overlayEnabled
    )
    const { main: mainTables, indicator: indicatorTables } = splitByOverlay(
      allTables,
      overlayEnabled
    )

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
      bgcolors: overlayEnabled ? safeResult.bgcolors ?? [] : [],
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
      bgcolors: overlayEnabled ? [] : safeResult.bgcolors ?? [],
      lines: indicatorLines,
      labels: indicatorLabels,
      boxes: indicatorBoxes,
      polylines: indicatorPolylines,
      linefills: indicatorLinefills,
      tables: indicatorTables,
    }

    if (hasPaneObjects(mainInput)) {
      const primitive = new PaneObjectsPrimitive(mainInput)
      candleSeries.attachPrimitive(primitive)
      primitivesRef.current.push({ series: candleSeries, primitive })
    }

    if (!overlayEnabled && indicatorPaneIndex !== 0 && hasPaneObjects(indicatorInput)) {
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
    barIndexOffset,
    hasData,
    safeResult,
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
    effectiveBarSpacing,
    paneProportions,
    hideLabels,
    normalizedLeftOffset,
    normalizedRightOffset,
    mainPriceFormat,
    priceLabelFormatter,
    hasLogicalRange,
    useLogicalRange,
    viewRangeFromIndex,
    viewRangeToIndex,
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
