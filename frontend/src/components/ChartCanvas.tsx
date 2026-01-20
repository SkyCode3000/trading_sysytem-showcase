import {
  BarSeries,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  createSeriesMarkers,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type ISeriesPrimitiveBase,
  type LineData,
  type SeriesAttachedParameter,
  type Time,
  type UTCTimestamp,
  type WhitespaceData,
} from 'lightweight-charts'
import { useEffect, useMemo, useRef } from 'react'
import { TV_THEME } from '../chart/theme'
import type { BacktestResult, OhlcvBar } from '../store/appStore'
import type { LineFillObject, ScriptMetadata, Syminfo } from '../lib/api'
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
import { buildSafeResult } from './chartCanvas/safeResult'
import {
  buildPriceFormatOptions,
  formatPriceValue,
  mergeSyminfo,
  resolveMainPriceFormat,
  resolvePlotPriceFormat,
} from './chartCanvas/priceFormat'
import {
  resolvePaneStretch,
  splitByOverlay,
  splitLinesByPane,
  type PaneProportions,
} from './chartCanvas/panes'
import { buildStructureKey } from './chartCanvas/structureKey'
import { buildChartOptions } from './chartCanvas/chartOptions'
import { useChartInstance } from './chartCanvas/useChartInstance'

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

type ChartPrimitive = ISeriesPrimitiveBase<SeriesAttachedParameter<Time>>
type LogicalRange = { from: number; to: number }
type PriceLineHandle = ReturnType<ISeriesApi<any, any, any>['createPriceLine']>

type PlotSeriesState =
  | { kind: 'histogram'; series: ISeriesApi<any, any, any> }
  | {
      kind: 'area'
      fillSeries: ISeriesApi<any, any, any>
      lineSeries: ISeriesApi<any, any, any>
    }
  | { kind: 'line'; series: ISeriesApi<any, any, any> }

type ChartStructure = {
  candleSeries: ISeriesApi<any, any, any>
  volumeSeries: ISeriesApi<any, any, any> | null
  indicatorSeries: ISeriesApi<any, any, any> | null
  indicatorPaneIndex: number
  volumePaneIndex: number | null
  plotSeries: Map<string, PlotSeriesState>
  plotBars: Map<string, ISeriesApi<any, any, any>>
  plotCandles: Map<string, ISeriesApi<any, any, any>>
  fillSeries: Map<string, ISeriesApi<any, any, any>>
}

type ChartCanvasProps = {
  bars: OhlcvBar[]
  result: BacktestResult | null
  marketSyminfo?: Syminfo | null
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
  marketSyminfo,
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
  const seriesRef = useRef<ISeriesApi<any, any, any>[]>([])
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null)
  const primitivesRef = useRef<Array<{ series: ISeriesApi<any, any, any>; primitive: ChartPrimitive }>>([])
  const structureRef = useRef<ChartStructure | null>(null)
  const structureKeyRef = useRef<string | null>(null)
  const persistedRangeRef = useRef<LogicalRange | null>(null)
  const autoScrollRef = useRef(true)
  const barsRef = useRef<OhlcvBar[]>(bars)
  const needsRangeRestoreRef = useRef(false)
  const priceLinesRef = useRef<Array<{ series: ISeriesApi<any, any, any>; line: PriceLineHandle }>>(
    []
  )
  const historyLoadingRef = useRef(false)
  const pendingRangeRef = useRef<{ from: number; to: number; shift: number } | null>(null)
  const lastHistoryTimeRef = useRef<number | null>(null)
  const lastBarTimeRef = useRef<number | null>(null)
  const shouldFitRef = useRef(true)
  const prevContextRef = useRef(contextKey)
  const readyNotifiedRef = useRef(false)

  const safeResult = useMemo(() => buildSafeResult(result), [result])
  const syminfo = useMemo(
    () => mergeSyminfo(result?.syminfo ?? null, marketSyminfo ?? null),
    [result?.syminfo, marketSyminfo]
  )
  const mainPriceFormat = useMemo(() => resolveMainPriceFormat(syminfo, bars), [syminfo, bars])
  const priceLabelFormatter = useMemo(
    () => (value: number) => formatPriceValue(value, mainPriceFormat),
    [mainPriceFormat]
  )
  const hasData = bars.length > 0
  const effectiveBarSpacing = viewRange?.barSpacing ?? 6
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
  const structureKey = useMemo(
    () =>
      buildStructureKey({
        safeResult,
        scriptMetadata,
        showVolume,
        paneProportions,
      }),
    [safeResult, scriptMetadata, showVolume, paneProportions]
  )

  const chartOptions = useMemo(
    () =>
      buildChartOptions({
        hideLabels,
        hideGrid,
        showScales,
        useCustomVertGrid,
        useCustomHorzGrid,
        priceScaleWidth,
        priceScaleMargins: normalizedPriceScaleMargins ?? null,
        rightOffset: effectiveRightOffset,
        barSpacing: effectiveBarSpacing,
        minBarSpacing: 0.05,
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
  const { containerRef, chartRef, chartReady } = useChartInstance(chartOptions)

  useEffect(() => {
    barsRef.current = bars
  }, [bars])

  useEffect(() => {
    if (prevContextRef.current !== contextKey) {
      shouldFitRef.current = true
      prevContextRef.current = contextKey
      pendingRangeRef.current = null
      lastHistoryTimeRef.current = null
      lastBarTimeRef.current = null
      readyNotifiedRef.current = false
      structureKeyRef.current = null
      structureRef.current = null
      persistedRangeRef.current = null
      needsRangeRestoreRef.current = false
    }
  }, [contextKey])

  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !chartReady || viewRange) return
    const timeScale = chart.timeScale()
    const handleRangeChange = (range: LogicalRange | null) => {
      if (!range) return
      if (!Number.isFinite(range.from) || !Number.isFinite(range.to)) return
      persistedRangeRef.current = { from: range.from, to: range.to }
      const lastIndex = barsRef.current.length - 1
      if (lastIndex >= 0) {
        autoScrollRef.current = range.to >= lastIndex - 1
      } else {
        autoScrollRef.current = true
      }
    }
    timeScale.subscribeVisibleLogicalRangeChange(handleRangeChange)
    return () => timeScale.unsubscribeVisibleLogicalRangeChange(handleRangeChange)
  }, [chartReady, viewRange])

  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !chartReady) return
    const latestBarTime = bars[bars.length - 1]?.time ?? null
    const prevBarTime = lastBarTimeRef.current
    const newBarAdded =
      latestBarTime !== null && prevBarTime !== null && latestBarTime > prevBarTime

    const clearChart = () => {
      primitivesRef.current.forEach(({ series, primitive }) => {
        series.detachPrimitive(primitive)
      })
      primitivesRef.current = []

      if (markersRef.current) {
        markersRef.current.detach()
        markersRef.current = null
      }

      priceLinesRef.current.forEach(({ series, line }) => {
        series.removePriceLine(line)
      })
      priceLinesRef.current = []

      seriesRef.current.forEach((series) => chart.removeSeries(series))
      seriesRef.current = []

      const panes = chart.panes()
      for (let i = panes.length - 1; i >= 1; i -= 1) {
        chart.removePane(i)
      }
    }

    if (!hasData) {
      clearChart()
      structureRef.current = null
      structureKeyRef.current = null
      return
    }

    if (structureKeyRef.current !== structureKey) {
      if (!viewRange) {
        const currentRange = chart.timeScale().getVisibleLogicalRange()
        if (currentRange && Number.isFinite(currentRange.from) && Number.isFinite(currentRange.to)) {
          persistedRangeRef.current = { from: currentRange.from, to: currentRange.to }
        }
      }

      clearChart()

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
      if (hasIndicatorPane) {
        const indicatorPane = chart.addPane()
        indicatorPane.setStretchFactor(indicatorStretch)
        indicatorPaneIndex = indicatorPane.paneIndex()
      }

      let volumePaneIndex: number | null = null
      if (hasVolumePane) {
        const volumePane = chart.addPane()
        volumePane.setStretchFactor(1)
        volumePaneIndex = volumePane.paneIndex()
      }

      const candleSeries = chart.addSeries(
        CandlestickSeries,
        {
          upColor: TV_THEME.up,
          downColor: TV_THEME.down,
          wickUpColor: TV_THEME.up,
          wickDownColor: TV_THEME.down,
          borderUpColor: TV_THEME.up,
          borderDownColor: TV_THEME.down,
        },
        0
      )
      seriesRef.current.push(candleSeries)

      let volumeSeries: ISeriesApi<any, any, any> | null = null
      if (volumePaneIndex !== null) {
        volumeSeries = chart.addSeries(
          HistogramSeries,
          {
            priceScaleId: 'volume',
            base: 0,
            priceLineVisible: false,
            lastValueVisible: false,
          },
          volumePaneIndex
        )
        seriesRef.current.push(volumeSeries)
      }

      const plotSeries = new Map<string, PlotSeriesState>()
      const plotDefs = safeResult.plotDefinitions || []
      let indicatorSeries: ISeriesApi<any, any, any> | null = null

      plotDefs.forEach((plot) => {
        const targetPaneIndex = plot.force_overlay || scriptMetadata?.overlay ? 0 : indicatorPaneIndex
        const plotPriceFormat = resolvePlotPriceFormat(plot, targetPaneIndex, mainPriceFormat)
        const plotPriceFormatOptions = buildPriceFormatOptions(plotPriceFormat)

        if (isHistogramPlot(plot.plot_type)) {
          const barWidth = resolveHistogramBarWidth(
            plot.plot_type,
            plot.linewidth,
            effectiveBarSpacing
          )
          const series = chart.addCustomSeries(
            new HistogramBarsView(),
            {
              color: TV_THEME.text,
              baseValue: plot.histbase ?? 0,
              barWidth,
              ...plotPriceFormatOptions,
            } as HistogramSeriesOptions,
            targetPaneIndex
          )
          seriesRef.current.push(series)
          plotSeries.set(plot.id, { kind: 'histogram', series })
          if (indicatorPaneIndex !== 0 && targetPaneIndex === indicatorPaneIndex && !indicatorSeries) {
            indicatorSeries = series
          }
          return
        }

        if (isAreaPlot(plot.plot_type)) {
          const fillSeries = chart.addCustomSeries(
            new FillBandView(),
            { color: TV_THEME.text, fillMode: 'gradient', ...plotPriceFormatOptions },
            targetPaneIndex
          )
          seriesRef.current.push(fillSeries)

          const lineSeries = chart.addSeries(
            LineSeries,
            {
              color: TV_THEME.text,
              lineWidth: toLineWidth(plot.linewidth),
              lineStyle: resolveLineStyle(plot.style),
              lineType: resolveLineType(plot.plot_type),
              ...plotPriceFormatOptions,
            },
            targetPaneIndex
          )
          seriesRef.current.push(lineSeries)
          plotSeries.set(plot.id, { kind: 'area', fillSeries, lineSeries })
          if (indicatorPaneIndex !== 0 && targetPaneIndex === indicatorPaneIndex && !indicatorSeries) {
            indicatorSeries = lineSeries
          }
          return
        }

        const series = chart.addSeries(
          LineSeries,
          {
            color: TV_THEME.text,
            lineWidth: toLineWidth(plot.linewidth),
            lineStyle: resolveLineStyle(plot.style),
            lineType: resolveLineType(plot.plot_type),
            lineVisible: lineVisibleForPlot(plot.plot_type),
            pointMarkersVisible: false,
            ...plotPriceFormatOptions,
          },
          targetPaneIndex
        )
        seriesRef.current.push(series)
        plotSeries.set(plot.id, { kind: 'line', series })
        if (indicatorPaneIndex !== 0 && targetPaneIndex === indicatorPaneIndex && !indicatorSeries) {
          indicatorSeries = series
        }
      })

      const plotBars = new Map<string, ISeriesApi<any, any, any>>()
      safeResult.plotBars.forEach((plot) => {
        const series = chart.addSeries(
          BarSeries,
          {
            priceLineVisible: false,
            lastValueVisible: false,
          },
          0
        )
        seriesRef.current.push(series)
        plotBars.set(plot.id, series)
      })

      const plotCandles = new Map<string, ISeriesApi<any, any, any>>()
      safeResult.plotCandles.forEach((plot) => {
        const series = chart.addSeries(
          CandlestickSeries,
          {
            priceLineVisible: false,
            lastValueVisible: false,
          },
          0
        )
        seriesRef.current.push(series)
        plotCandles.set(plot.id, series)
      })

      const fillSeries = new Map<string, ISeriesApi<any, any, any>>()
      const plotDefMap = new Map(plotDefs.map((plot) => [plot.id, plot]))
      safeResult.fills.forEach((fill) => {
        const plot1 = plotDefMap.get(fill.plot1_id)
        if (!plot1) return
        const targetPaneIndex = plot1.force_overlay || scriptMetadata?.overlay ? 0 : indicatorPaneIndex
        const fillPriceFormat = resolvePlotPriceFormat(plot1, targetPaneIndex, mainPriceFormat)
        const fillPriceFormatOptions = buildPriceFormatOptions(fillPriceFormat)
        const series = chart.addCustomSeries(
          new FillBandView(),
          { color: TV_THEME.text, fillMode: 'solid', ...fillPriceFormatOptions },
          targetPaneIndex
        )
        seriesRef.current.push(series)
        fillSeries.set(`${fill.plot1_id}:${fill.plot2_id}`, series)
      })

      structureRef.current = {
        candleSeries,
        volumeSeries,
        indicatorSeries,
        indicatorPaneIndex,
        volumePaneIndex,
        plotSeries,
        plotBars,
        plotCandles,
        fillSeries,
      }
      structureKeyRef.current = structureKey
      needsRangeRestoreRef.current = true
    }

    const structure = structureRef.current
    if (!structure) return

    primitivesRef.current.forEach(({ series, primitive }) => {
      series.detachPrimitive(primitive)
    })
    primitivesRef.current = []
    if (markersRef.current) {
      markersRef.current.detach()
      markersRef.current = null
    }
    priceLinesRef.current.forEach(({ series, line }) => {
      series.removePriceLine(line)
    })
    priceLinesRef.current = []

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

    const showSeriesLabels = !hideLabels
    structure.candleSeries.applyOptions({
      upColor: TV_THEME.up,
      downColor: TV_THEME.down,
      wickUpColor: TV_THEME.up,
      wickDownColor: TV_THEME.down,
      borderUpColor: TV_THEME.up,
      borderDownColor: TV_THEME.down,
      priceLineVisible: showSeriesLabels,
      lastValueVisible: showSeriesLabels,
      ...mainPriceFormatOptions,
    })
    structure.candleSeries.setData(buildCandles(bars, safeResult.barcolors))
    attachGridLines(structure.candleSeries, 'main')
    attachPriceGridLines(structure.candleSeries, 'main', priceTicks)

    if (structure.volumeSeries && structure.volumePaneIndex !== null) {
      structure.volumeSeries.applyOptions({
        priceLineVisible: false,
        lastValueVisible: showSeriesLabels,
      })
      structure.volumeSeries.setData(buildVolume(bars))
      const volumeScale = chart.priceScale('volume', structure.volumePaneIndex)
      volumeScale.applyOptions({
        scaleMargins: { top: 0.1, bottom: 0 },
        visible: false,
      })
      attachGridLines(structure.volumeSeries, 'volume')
    }

    const plotDefs = safeResult.plotDefinitions || []
    const plotValues = safeResult.plots || {}
    const plotColorsMap = safeResult.plotColors || {}
    const plotDefMap = new Map(plotDefs.map((plot) => [plot.id, plot]))
    const plotIndexById = new Map(plotDefs.map((plot, index) => [plot.id, index]))
    let indicatorSeries = structure.indicatorSeries

    plotDefs.forEach((plot, index) => {
      const values = plotValues[plot.id]
      if (!values) return

      const seriesState = structure.plotSeries.get(plot.id)
      if (!seriesState) return

      const colors = plotColorsMap[plot.id]
      const paletteIndex = plotIndexById.get(plot.id) ?? index
      const { data, color } = normalizePlotSeries(plot, values, bars, paletteIndex, colors)
      const targetPaneIndex =
        plot.force_overlay || scriptMetadata?.overlay ? 0 : structure.indicatorPaneIndex
      const plotPriceFormat = resolvePlotPriceFormat(plot, targetPaneIndex, mainPriceFormat)
      const plotPriceFormatOptions = buildPriceFormatOptions(plotPriceFormat)

      if (seriesState.kind === 'histogram') {
        const baseValue = plot.histbase ?? 0
        const barWidth = resolveHistogramBarWidth(
          plot.plot_type,
          plot.linewidth,
          effectiveBarSpacing
        )
        seriesState.series.applyOptions({
          color,
          baseValue,
          barWidth,
          ...plotPriceFormatOptions,
        } as HistogramSeriesOptions)
        const histData: HistogramBarData[] = data.map((point) =>
          point.value === undefined
            ? { time: point.time }
            : { time: point.time, value: point.value, color: point.color ?? color }
        )
        seriesState.series.setData(histData)
        if (
          structure.indicatorPaneIndex !== 0 &&
          targetPaneIndex === structure.indicatorPaneIndex &&
          !indicatorSeries
        ) {
          indicatorSeries = seriesState.series
        }
        if (indicatorSeries === seriesState.series) {
          attachGridLines(seriesState.series, 'indicator')
          attachPriceGridLines(seriesState.series, 'indicator', indicatorPriceTicks)
        }
        return
      }

      if (seriesState.kind === 'area') {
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
        seriesState.fillSeries.applyOptions({
          color,
          fillMode: 'gradient',
          ...plotPriceFormatOptions,
        })
        seriesState.fillSeries.setData(fillData)
        seriesState.lineSeries.applyOptions({
          color,
          lineWidth: toLineWidth(plot.linewidth),
          lineStyle: resolveLineStyle(plot.style),
          lineType: resolveLineType(plot.plot_type),
          priceLineVisible: plot.trackprice && showSeriesLabels,
          lastValueVisible: showSeriesLabels,
          ...plotPriceFormatOptions,
        })
        seriesState.lineSeries.setData(
          data as Array<LineData<UTCTimestamp> | WhitespaceData<UTCTimestamp>>
        )
        if (
          structure.indicatorPaneIndex !== 0 &&
          targetPaneIndex === structure.indicatorPaneIndex &&
          !indicatorSeries
        ) {
          indicatorSeries = seriesState.lineSeries
        }
        if (indicatorSeries === seriesState.lineSeries) {
          attachGridLines(seriesState.lineSeries, 'indicator')
          attachPriceGridLines(seriesState.lineSeries, 'indicator', indicatorPriceTicks)
        }
        return
      }

      const markerShape = markerShapeForPlot(plot.plot_type)
      seriesState.series.applyOptions({
        color,
        lineWidth: toLineWidth(plot.linewidth),
        lineStyle: resolveLineStyle(plot.style),
        lineType: resolveLineType(plot.plot_type),
        lineVisible: lineVisibleForPlot(plot.plot_type),
        priceLineVisible: plot.trackprice && showSeriesLabels,
        lastValueVisible: showSeriesLabels,
        pointMarkersVisible: false,
        ...plotPriceFormatOptions,
      })
      seriesState.series.setData(
        data as Array<LineData<UTCTimestamp> | WhitespaceData<UTCTimestamp>>
      )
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
          seriesState.series.attachPrimitive(primitive)
          primitivesRef.current.push({ series: seriesState.series, primitive })
        }
      }
      if (
        structure.indicatorPaneIndex !== 0 &&
        targetPaneIndex === structure.indicatorPaneIndex &&
        !indicatorSeries
      ) {
        indicatorSeries = seriesState.series
      }
      if (indicatorSeries === seriesState.series) {
        attachGridLines(seriesState.series, 'indicator')
        attachPriceGridLines(seriesState.series, 'indicator', indicatorPriceTicks)
      }
    })
    if (!structure.indicatorSeries && indicatorSeries) {
      structure.indicatorSeries = indicatorSeries
    }

    safeResult.fills.forEach((fill) => {
      const plot1 = plotDefMap.get(fill.plot1_id)
      const plot2 = plotDefMap.get(fill.plot2_id)
      const values1 = plotValues[fill.plot1_id]
      const values2 = plotValues[fill.plot2_id]

      if (!plot1 || !plot2 || !values1 || !values2) return

      const fillSeries = structure.fillSeries.get(`${fill.plot1_id}:${fill.plot2_id}`)
      if (!fillSeries) return

      const aligned1 = alignPlotValues(plot1, values1, bars.length)
      const aligned2 = alignPlotValues(plot2, values2, bars.length)
      const fillColor = colorFromRgba(fill.color) ?? TV_THEME.text
      const targetPaneIndex =
        plot1.force_overlay || scriptMetadata?.overlay ? 0 : structure.indicatorPaneIndex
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

      fillSeries.applyOptions({ color: fillColor, fillMode: 'solid', ...fillPriceFormatOptions })
      fillSeries.setData(fillData)
    })

    safeResult.plotBars.forEach((plot) => {
      const series = structure.plotBars.get(plot.id)
      if (!series) return
      series.applyOptions({
        priceLineVisible: false,
        lastValueVisible: showSeriesLabels,
        ...mainPriceFormatOptions,
      })
      series.setData(buildBarPlotData(bars, plot))
    })

    safeResult.plotCandles.forEach((plot) => {
      const series = structure.plotCandles.get(plot.id)
      if (!series) return
      series.applyOptions({
        priceLineVisible: false,
        lastValueVisible: showSeriesLabels,
        ...mainPriceFormatOptions,
      })
      series.setData(buildCandlePlotData(bars, plot))
    })

    const overlayEnabled = scriptMetadata?.overlay ?? true
    const hlineSeries =
      structure.indicatorPaneIndex !== 0 && !overlayEnabled && indicatorSeries
        ? indicatorSeries
        : structure.candleSeries
    safeResult.hlines.forEach((hline) => {
      const line = hlineSeries.createPriceLine({
        price: hline.price,
        color: colorFromRgba(hline.color) ?? TV_THEME.text,
        lineWidth: toLineWidth(hline.linewidth),
        lineStyle: resolveLineStyle(hline.linestyle),
        axisLabelVisible: showSeriesLabels,
        title: showSeriesLabels ? hline.title : '',
      })
      priceLinesRef.current.push({ series: hlineSeries, line })
    })

    const markers = buildTradeMarkers(
      bars,
      safeResult.trades,
      barIndexOffsetValue,
      priceLabelFormatter
    )
    if (markers.length > 0) {
      markersRef.current = createSeriesMarkers(structure.candleSeries, markers)
    }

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
      structure.candleSeries.attachPrimitive(primitive)
      primitivesRef.current.push({ series: structure.candleSeries, primitive })
    }

    if (!overlayEnabled && structure.indicatorPaneIndex !== 0 && hasPaneObjects(indicatorInput)) {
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
          structure.indicatorPaneIndex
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
        structure.indicatorSeries = dummySeries
      }
      if (targetSeries) {
        const primitive = new PaneObjectsPrimitive(indicatorInput)
        targetSeries.attachPrimitive(primitive)
        primitivesRef.current.push({ series: targetSeries, primitive })
      }
    }

    const hasViewRange =
      viewRange && Number.isFinite(viewRange.from) && Number.isFinite(viewRange.to)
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
    if (hasIndicatorRange && structure.indicatorPaneIndex !== 0) {
      const indicatorScale = chart.priceScale('right', structure.indicatorPaneIndex)
      indicatorScale.applyOptions({ autoScale: false })
      indicatorScale.setVisibleRange({
        from: priceRanges!.indicator!.min,
        to: priceRanges!.indicator!.max,
      })
    }
    if (normalizedIndicatorScaleMargins && structure.indicatorPaneIndex !== 0) {
      const indicatorScale = chart.priceScale('right', structure.indicatorPaneIndex)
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
    } else if (
      needsRangeRestoreRef.current &&
      persistedRangeRef.current &&
      !pendingRangeRef.current
    ) {
      chart.timeScale().setVisibleLogicalRange(persistedRangeRef.current)
      needsRangeRestoreRef.current = false
      shouldFitRef.current = false
    } else if (
      persistedRangeRef.current &&
      !pendingRangeRef.current &&
      !autoScrollRef.current
    ) {
      chart.timeScale().setVisibleLogicalRange(persistedRangeRef.current)
      shouldFitRef.current = false
    } else if (shouldFitRef.current && !pendingRangeRef.current) {
      chart.timeScale().fitContent()
      shouldFitRef.current = false
    } else if (!pendingRangeRef.current && autoScrollRef.current && newBarAdded) {
      const timeScale = chart.timeScale()
      if (typeof timeScale.scrollToRealTime === 'function') {
        timeScale.scrollToRealTime()
      }
    }
    lastBarTimeRef.current = latestBarTime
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
    hideGrid,
    normalizedLeftOffset,
    normalizedRightOffset,
    mainPriceFormat,
    priceLabelFormatter,
    hasLogicalRange,
    useLogicalRange,
    viewRangeFromIndex,
    viewRangeToIndex,
    structureKey,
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
