import {
  LineSeries,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesMarkersPluginApi,
  type ISeriesPrimitiveBase,
  type LineData,
  type SeriesAttachedParameter,
  type Time,
  type UTCTimestamp,
  type WhitespaceData,
} from 'lightweight-charts'
import { TV_THEME } from '../../chart/theme'
import type { LineFillObject, ScriptMetadata } from '../../lib/api'
import type { OhlcvBar } from '../../store/appStore'
import type { SafeResult } from './safeResult'
import {
  alignPlotValues,
  buildBarPlotData,
  buildCandles,
  buildCandlePlotData,
  buildTradeMarkers,
  buildVolume,
  lineVisibleForPlot,
  markerShapeForPlot,
  normalizePlotSeries,
  plotStyleFromLineStyle,
  resolvePlotTypeOverride,
  resolvePlotColor,
  resolveHistogramBarWidth,
  resolveLineStyle,
  resolveLineType,
} from './plotSeries'
import {
  type FillBandData,
  type FillBandSeriesOptions,
  type HistogramBarData,
  type HistogramSeriesOptions,
} from './customSeries'
import {
  PaneObjectsPrimitive,
  collectPanePriceRange,
  hasPaneObjects,
  type PaneObjectsInput,
} from './objects'
import { PlotMarkersPrimitive } from './markers'
import { PriceGridLinesPrimitive, TimeGridLinesPrimitive } from './gridLines'
import {
  buildPriceFormatOptions,
  resolvePlotPriceFormat,
  type SeriesPriceFormat,
} from './priceFormat'
import { splitByOverlay, splitLinesByPane } from './panes'
import { toLineWidth, toTimestamp, colorFromRgba, withAlpha } from './helpers'
import type { ChartStructure } from './structure'
import type { PlotStyle as PlotStyleOverride, StyleSettings } from '../../store/appStore'
import { DEFAULT_STYLE_SETTINGS } from '../../store/appStore'
import type { AnySeriesApi } from './seriesTypes'

export type ChartPrimitive = ISeriesPrimitiveBase<SeriesAttachedParameter<Time>>
export type PriceLineHandle = ReturnType<AnySeriesApi['createPriceLine']>

export type ChartRenderAttachments = {
  createdSeries: AnySeriesApi[]
  primitives: Array<{ series: AnySeriesApi; primitive: ChartPrimitive }>
  priceLines: Array<{ series: AnySeriesApi; line: PriceLineHandle }>
  markers: ISeriesMarkersPluginApi<Time> | null
}

export type ChartRenderContext = {
  chart: IChartApi
  structure: ChartStructure
  bars: OhlcvBar[]
  safeResult: SafeResult
  scriptMetadata: ScriptMetadata | null
  barIndexOffset?: number
  hideLabels: boolean
  gridLineTimes?: number[]
  priceTicks?: number[]
  indicatorPriceTicks?: number[]
  indicatorScaleMargins?: { top: number; bottom: number } | null
  mainPriceFormat: SeriesPriceFormat | null
  effectiveBarSpacing: number
  useCustomVertGrid: boolean
  formatPrice?: (value: number) => string
  plotStyles?: Record<string, PlotStyleOverride> | null
  styleSettings?: StyleSettings | null
  indicatorVisible?: boolean
}

export type ChartRenderResult = {
  attachments: ChartRenderAttachments
  indicatorSeries: AnySeriesApi | null
}

export const renderChartData = (context: ChartRenderContext): ChartRenderResult => {
  const {
    chart,
    structure,
    bars,
    safeResult,
    scriptMetadata,
    barIndexOffset,
    hideLabels,
    gridLineTimes,
    priceTicks,
    indicatorPriceTicks,
    indicatorScaleMargins,
    mainPriceFormat,
    effectiveBarSpacing,
    useCustomVertGrid,
    formatPrice,
    plotStyles,
    styleSettings,
    indicatorVisible,
  } = context
  const attachments: ChartRenderAttachments = {
    createdSeries: [],
    primitives: [],
    priceLines: [],
    markers: null,
  }

  const settings = styleSettings || DEFAULT_STYLE_SETTINGS
  const precisionOverride =
    settings.precision === 'Default' ? null : Number(settings.precision)
  const showIndicator = indicatorVisible !== false
  const mainPriceFormatOptions = buildPriceFormatOptions(mainPriceFormat)
  const gridLinesAttached = { main: false, indicator: false, volume: false }
  const priceGridLinesAttached = { main: false, indicator: false }

  const attachGridLines = (
    series: AnySeriesApi | null,
    pane: 'main' | 'indicator' | 'volume'
  ) => {
    if (!series || !useCustomVertGrid || gridLinesAttached[pane]) return
    const primitive = new TimeGridLinesPrimitive(gridLineTimes ?? [])
    series.attachPrimitive(primitive)
    attachments.primitives.push({ series, primitive })
    gridLinesAttached[pane] = true
  }

  const attachPriceGridLines = (
    series: AnySeriesApi | null,
    pane: 'main' | 'indicator',
    prices?: number[]
  ) => {
    if (!series || !prices || prices.length === 0 || priceGridLinesAttached[pane]) return
    const primitive = new PriceGridLinesPrimitive(prices)
    series.attachPrimitive(primitive)
    attachments.primitives.push({ series, primitive })
    priceGridLinesAttached[pane] = true
  }

  const showSeriesLabels = !hideLabels
  const showPriceScaleLabels = showSeriesLabels && settings.labelsOnPriceScale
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
  structure.candleSeries.setData(buildCandles(bars, showIndicator ? safeResult.barcolors : []))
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

    const paletteIndex = plotIndexById.get(plot.id) ?? index
    const plotStyle = plotStyles?.[plot.id]
    const defaultColor = resolvePlotColor(plot, paletteIndex)
    const overrideColor =
      plotStyle?.color &&
      plotStyle.color.toLowerCase() !== defaultColor.toLowerCase()
    const colors = overrideColor ? undefined : plotColorsMap[plot.id]
    const { data, color: resolvedColor } = normalizePlotSeries(
      plot,
      values,
      bars,
      paletteIndex,
      colors
    )
    const baseColor = plotStyle?.color ?? resolvedColor ?? defaultColor
    const opacity = Math.min(Math.max(plotStyle?.opacity ?? 100, 0), 100) / 100
    const color = withAlpha(baseColor, opacity)
    const effectivePlotType = resolvePlotTypeOverride(plot.plot_type, plotStyle?.seriesType)
    const lineStyle = plotStyleFromLineStyle(plotStyle?.lineStyle, plot.style)
    const lineWidth = plotStyle?.thickness ?? plot.linewidth
    const plotVisible = showIndicator && (plotStyle?.visible ?? true)
    const targetPaneIndex =
      plot.force_overlay || scriptMetadata?.overlay ? 0 : structure.indicatorPaneIndex
    const plotPriceFormat = resolvePlotPriceFormat(
      plot,
      targetPaneIndex,
      mainPriceFormat,
      precisionOverride
    )
    const plotPriceFormatOptions = buildPriceFormatOptions(plotPriceFormat)

    if (seriesState.kind === 'histogram') {
      const baseValue = plot.histbase ?? 0
      const barWidth = resolveHistogramBarWidth(
        effectivePlotType,
        lineWidth,
        effectiveBarSpacing
      )
      const histData: HistogramBarData[] = plotVisible
        ? data.map((point) =>
            point.value === undefined
              ? { time: point.time }
              : {
                  time: point.time,
                  value: point.value,
                  color: withAlpha(overrideColor ? baseColor : point.color ?? baseColor, opacity),
                }
          )
        : []
      seriesState.series.applyOptions({
        color,
        baseValue,
        barWidth,
        priceLineVisible: plotVisible && showPriceScaleLabels && (plotStyle?.priceLine ?? plot.trackprice),
        lastValueVisible: plotVisible && showPriceScaleLabels,
        visible: plotVisible,
        ...plotPriceFormatOptions,
      } as HistogramSeriesOptions)
      seriesState.series.setData(histData)
      if (
        plotVisible &&
        structure.indicatorPaneIndex !== 0 &&
        targetPaneIndex === structure.indicatorPaneIndex &&
        !indicatorSeries
      ) {
        indicatorSeries = seriesState.series
      }
      if (plotVisible && indicatorSeries === seriesState.series) {
        attachGridLines(seriesState.series, 'indicator')
        attachPriceGridLines(seriesState.series, 'indicator', indicatorPriceTicks)
      }
      return
    }

    if (seriesState.kind === 'area') {
      const baseValue = plot.histbase ?? 0
      const fillData: FillBandData[] = plotVisible
        ? data.map((point) =>
            point.value === undefined
              ? { time: point.time }
              : {
                  time: point.time,
                  upper: point.value,
                  lower: baseValue,
                }
          )
        : []
      seriesState.fillSeries.applyOptions({
        color,
        fillMode: 'gradient',
        visible: plotVisible,
        ...plotPriceFormatOptions,
      } as FillBandSeriesOptions)
      seriesState.fillSeries.setData(fillData)
      seriesState.lineSeries.applyOptions({
        color,
        lineWidth: toLineWidth(lineWidth),
        lineStyle: resolveLineStyle(lineStyle),
        lineType: resolveLineType(effectivePlotType),
        priceLineVisible: plotVisible && showPriceScaleLabels && (plotStyle?.priceLine ?? plot.trackprice),
        lastValueVisible: plotVisible && showPriceScaleLabels,
        visible: plotVisible,
        ...plotPriceFormatOptions,
      })
      seriesState.lineSeries.setData(
        plotVisible
          ? (data as Array<LineData<UTCTimestamp> | WhitespaceData<UTCTimestamp>>)
          : []
      )
      if (
        plotVisible &&
        structure.indicatorPaneIndex !== 0 &&
        targetPaneIndex === structure.indicatorPaneIndex &&
        !indicatorSeries
      ) {
        indicatorSeries = seriesState.lineSeries
      }
      if (plotVisible && indicatorSeries === seriesState.lineSeries) {
        attachGridLines(seriesState.lineSeries, 'indicator')
        attachPriceGridLines(seriesState.lineSeries, 'indicator', indicatorPriceTicks)
      }
      return
    }

    const markerShape = markerShapeForPlot(effectivePlotType)
    seriesState.series.applyOptions({
      color,
      lineWidth: toLineWidth(lineWidth),
      lineStyle: resolveLineStyle(lineStyle),
      lineType: resolveLineType(effectivePlotType),
      lineVisible: lineVisibleForPlot(effectivePlotType),
      priceLineVisible: plotVisible && showPriceScaleLabels && (plotStyle?.priceLine ?? plot.trackprice),
      lastValueVisible: plotVisible && showPriceScaleLabels,
      pointMarkersVisible: false,
      visible: plotVisible,
      ...plotPriceFormatOptions,
    })
    seriesState.series.setData(
      plotVisible
        ? (data as Array<LineData<UTCTimestamp> | WhitespaceData<UTCTimestamp>>)
        : []
    )
    if (markerShape && plotVisible) {
      const markerSize = Math.max(4, Math.round(lineWidth * 2 + 2))
      const markers = data
        .filter((point): point is { time: UTCTimestamp; value: number; color?: string } =>
          point.value !== undefined
        )
        .map((point) => ({
          time: point.time,
          value: point.value,
          color: withAlpha(overrideColor ? baseColor : point.color ?? baseColor, opacity),
          shape: markerShape,
          size: markerSize,
        }))
      if (markers.length > 0) {
        const primitive = new PlotMarkersPrimitive(markers)
        seriesState.series.attachPrimitive(primitive)
        attachments.primitives.push({ series: seriesState.series, primitive })
      }
    }
    if (
      plotVisible &&
      structure.indicatorPaneIndex !== 0 &&
      targetPaneIndex === structure.indicatorPaneIndex &&
      !indicatorSeries
    ) {
      indicatorSeries = seriesState.series
    }
    if (plotVisible && indicatorSeries === seriesState.series) {
      attachGridLines(seriesState.series, 'indicator')
      attachPriceGridLines(seriesState.series, 'indicator', indicatorPriceTicks)
    }
  })

  if (!structure.indicatorSeries && indicatorSeries) {
    structure.indicatorSeries = indicatorSeries
  }

  if (showIndicator) {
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
      const fillPriceFormat = resolvePlotPriceFormat(
        plot1,
        targetPaneIndex,
        mainPriceFormat,
        precisionOverride
      )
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

    fillSeries.applyOptions({
      color: fillColor,
      fillMode: 'solid',
      visible: true,
      ...fillPriceFormatOptions,
    } as FillBandSeriesOptions)
      fillSeries.setData(fillData)
    })
  } else {
    structure.fillSeries.forEach((series) => {
      series.applyOptions({ visible: false })
      series.setData([])
    })
  }

  if (showIndicator) {
    safeResult.plotBars.forEach((plot) => {
      const series = structure.plotBars.get(plot.id)
      if (!series) return
      series.applyOptions({
        priceLineVisible: false,
        lastValueVisible: showPriceScaleLabels,
        visible: true,
        ...mainPriceFormatOptions,
      })
      series.setData(buildBarPlotData(bars, plot))
    })
  } else {
    structure.plotBars.forEach((series) => {
      series.applyOptions({ visible: false, priceLineVisible: false, lastValueVisible: false })
      series.setData([])
    })
  }

  if (showIndicator) {
    safeResult.plotCandles.forEach((plot) => {
      const series = structure.plotCandles.get(plot.id)
      if (!series) return
      series.applyOptions({
        priceLineVisible: false,
        lastValueVisible: showPriceScaleLabels,
        visible: true,
        ...mainPriceFormatOptions,
      })
      series.setData(buildCandlePlotData(bars, plot))
    })
  } else {
    structure.plotCandles.forEach((series) => {
      series.applyOptions({ visible: false, priceLineVisible: false, lastValueVisible: false })
      series.setData([])
    })
  }

  const overlayEnabled = scriptMetadata?.overlay ?? true
  const hlineSeries =
    structure.indicatorPaneIndex !== 0 && !overlayEnabled && indicatorSeries
      ? indicatorSeries
      : structure.candleSeries
  if (showIndicator) {
    safeResult.hlines.forEach((hline) => {
      const line = hlineSeries.createPriceLine({
        price: hline.price,
        color: colorFromRgba(hline.color) ?? TV_THEME.text,
        lineWidth: toLineWidth(hline.linewidth),
        lineStyle: resolveLineStyle(hline.linestyle),
        axisLabelVisible: showPriceScaleLabels,
        title: showPriceScaleLabels ? hline.title : '',
      })
      attachments.priceLines.push({ series: hlineSeries, line })
    })
  }

  if (settings.showTrades && showIndicator) {
    const markers = buildTradeMarkers(bars, safeResult.trades, barIndexOffset, formatPrice, {
      includeQuantity: settings.showQuantity,
    })
    if (markers.length > 0) {
      attachments.markers = createSeriesMarkers(structure.candleSeries, markers)
    }
  }

  const allLines = settings.showLines && showIndicator ? safeResult.lines ?? [] : []
  const allLabels = settings.showSignalLabels && showIndicator ? safeResult.labels ?? [] : []
  const allBoxes = showIndicator ? safeResult.boxes ?? [] : []
  const allPolylines = settings.showLines && showIndicator ? safeResult.polylines ?? [] : []
  const allLinefills = settings.showLines && showIndicator ? safeResult.linefills ?? [] : []
  const allTables = showIndicator ? safeResult.tables ?? [] : []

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
    bgcolors: showIndicator && overlayEnabled ? safeResult.bgcolors ?? [] : [],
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
    bgcolors: showIndicator && !overlayEnabled ? safeResult.bgcolors ?? [] : [],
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
    attachments.primitives.push({ series: structure.candleSeries, primitive })
  }

  if (!overlayEnabled && structure.indicatorPaneIndex !== 0 && hasPaneObjects(indicatorInput)) {
    let targetSeries: AnySeriesApi | null = indicatorSeries
    if (!targetSeries) {
      const range = collectPanePriceRange(indicatorInput)
      const dummySeries = chart.addSeries(
        LineSeries,
        {
          color: withAlpha(TV_THEME.textStrong, 0),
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
      attachments.createdSeries.push(dummySeries)
      attachGridLines(dummySeries, 'indicator')
      attachPriceGridLines(dummySeries, 'indicator', indicatorPriceTicks)
      targetSeries = dummySeries
      structure.indicatorSeries = dummySeries
    }
    if (targetSeries) {
      const primitive = new PaneObjectsPrimitive(indicatorInput)
      targetSeries.attachPrimitive(primitive)
      attachments.primitives.push({ series: targetSeries, primitive })
    }
  }

  if (indicatorScaleMargins && structure.indicatorPaneIndex !== 0) {
    const indicatorScale = chart.priceScale('right', structure.indicatorPaneIndex)
    indicatorScale.applyOptions({ scaleMargins: indicatorScaleMargins })
  }

  return { attachments, indicatorSeries }
}
