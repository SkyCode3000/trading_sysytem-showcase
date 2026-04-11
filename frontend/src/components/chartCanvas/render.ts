import {
  LineSeries,
  createSeriesMarkers,
  type LineData,
  type UTCTimestamp,
  type WhitespaceData,
} from 'lightweight-charts'
import { TV_THEME } from '../../chart/theme'
import type { LineFillObject } from '../../lib/api'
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
import { PlotMarkersPrimitive } from './markers'
import { recordChartPerf } from './perf'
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
import {
  buildPriceFormatOptions,
  resolvePlotPriceFormat,
} from './priceFormat'
import { splitByOverlay, splitLinesByPane } from './panes'
import { toLineWidth, toTimestamp, colorFromRgba, withAlpha } from './helpers'
import { DEFAULT_STYLE_SETTINGS } from '../../store/appStore'
import type { AnySeriesApi } from './seriesTypes'
import { optionKey, priceFormatKeyParts } from './renderOptions'
import type { ChartRenderAttachments, ChartRenderContext, ChartRenderResult } from './renderTypes'
export type {
  ChartPrimitive,
  ChartRenderAttachments,
  ChartRenderContext,
  ChartRenderResult,
  PriceLineHandle,
} from './renderTypes'
import {
  attachPriceGridLines as attachPriceGridLinesPrimitive,
  attachTimeGridLines,
  type PriceGridPane,
  type TimeGridPane,
} from './renderGridPrimitives'

export const renderChartData = (context: ChartRenderContext): ChartRenderResult => {
  const totalStart =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0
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

  const attachGridLines = (series: AnySeriesApi | null, pane: TimeGridPane) =>
    attachTimeGridLines({
      attached: gridLinesAttached,
      gridLineTimes,
      pane,
      series,
      structure,
      useCustomVertGrid,
    })

  const attachPriceGridLines = (
    series: AnySeriesApi | null,
    pane: PriceGridPane,
    prices?: number[],
  ) =>
    attachPriceGridLinesPrimitive({
      attached: priceGridLinesAttached,
      pane,
      prices,
      series,
      structure,
    })

  const showSeriesLabels = !hideLabels
  const showPriceScaleLabels = showSeriesLabels && settings.labelsOnPriceScale
  const lineObjectsVisible = settings.showLines && showIndicator
  const candleOptions = {
    upColor: TV_THEME.up,
    downColor: TV_THEME.down,
    wickUpColor: TV_THEME.up,
    wickDownColor: TV_THEME.down,
    borderUpColor: TV_THEME.up,
    borderDownColor: TV_THEME.down,
    priceLineVisible: showSeriesLabels,
    lastValueVisible: showSeriesLabels,
    ...mainPriceFormatOptions,
  }
  const candleOptionsKey = optionKey(
    candleOptions.upColor,
    candleOptions.downColor,
    candleOptions.wickUpColor,
    candleOptions.wickDownColor,
    candleOptions.borderUpColor,
    candleOptions.borderDownColor,
    candleOptions.priceLineVisible,
    candleOptions.lastValueVisible,
    ...priceFormatKeyParts(mainPriceFormat)
  )
  if (structure.candleSeriesOptionsKey !== candleOptionsKey) {
    structure.candleSeries.applyOptions(candleOptions)
    structure.candleSeriesOptionsKey = candleOptionsKey
  }
  const candleBarcolors = showIndicator ? safeResult.barcolors ?? [] : []
  if (
    structure.candleBarsSource !== bars ||
    structure.candleBarcolorsSource !== candleBarcolors ||
    structure.candleShowIndicator !== showIndicator
  ) {
    const t0 =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    structure.candleSeries.setData(buildCandles(bars, candleBarcolors))
    structure.candleBarsSource = bars
    structure.candleBarcolorsSource = candleBarcolors
    structure.candleShowIndicator = showIndicator
    if (t0 > 0) recordChartPerf('render_candles_setdata_ms', performance.now() - t0)
  }
  attachGridLines(structure.candleSeries, 'main')
  attachPriceGridLines(structure.candleSeries, 'main', priceTicks)

  if (structure.volumeSeries && structure.volumePaneIndex !== null) {
    const volumeOptions = {
      priceLineVisible: false,
      lastValueVisible: showSeriesLabels,
    }
    const volumeOptionsKey = optionKey(
      volumeOptions.priceLineVisible,
      volumeOptions.lastValueVisible
    )
    if (structure.volumeSeriesOptionsKey !== volumeOptionsKey) {
      structure.volumeSeries.applyOptions(volumeOptions)
      structure.volumeSeriesOptionsKey = volumeOptionsKey
    }
    if (structure.volumeBarsSource !== bars) {
      const t0 =
        typeof performance !== 'undefined' && typeof performance.now === 'function'
          ? performance.now()
          : 0
      structure.volumeSeries.setData(buildVolume(bars))
      structure.volumeBarsSource = bars
      if (t0 > 0) recordChartPerf('render_volume_setdata_ms', performance.now() - t0)
    }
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
  if (structure.plotDefsSource !== plotDefs) {
    structure.plotDefMapCache = new Map(plotDefs.map((plot) => [plot.id, plot]))
    structure.plotIndexByIdCache = new Map(plotDefs.map((plot, index) => [plot.id, index]))
    structure.plotDefsSource = plotDefs
  }
  const plotDefMap = structure.plotDefMapCache
  const plotIndexById = structure.plotIndexByIdCache
  let indicatorSeries = structure.indicatorSeries

  plotDefs.forEach((plot, index) => {
    const plotStart =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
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
    const resolvedColor = resolvePlotColor(plot, paletteIndex)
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
    const markerShape = markerShapeForPlot(effectivePlotType)
    const plotSeriesCache = structure.plotSeriesDataRefs.get(plot.id)
    const dataChanged =
      !plotSeriesCache ||
      plotSeriesCache.bars !== bars ||
      plotSeriesCache.values !== values ||
      plotSeriesCache.colors !== colors ||
      plotSeriesCache.plot !== plot ||
      plotSeriesCache.barIndexOffset !== (barIndexOffset ?? 0) ||
      plotSeriesCache.visible !== plotVisible ||
      plotSeriesCache.colorKey !== color ||
      plotSeriesCache.markerShape !== markerShape

    if (seriesState.kind === 'histogram') {
      const baseValue = plot.histbase ?? 0
      const barWidth = resolveHistogramBarWidth(
        effectivePlotType,
        lineWidth,
        effectiveBarSpacing
      )
      const histogramOptions = {
        color,
        baseValue,
        barWidth,
        priceLineVisible: plotVisible && showPriceScaleLabels && (plotStyle?.priceLine ?? plot.trackprice),
        lastValueVisible: plotVisible && showPriceScaleLabels,
        visible: plotVisible,
        ...plotPriceFormatOptions,
      } as HistogramSeriesOptions
      const histogramOptionsKey = optionKey(
        color,
        histogramOptions.baseValue,
        histogramOptions.barWidth,
        histogramOptions.priceLineVisible,
        histogramOptions.lastValueVisible,
        histogramOptions.visible,
        ...priceFormatKeyParts(plotPriceFormat)
      )
      if (structure.plotSeriesOptionKeys.get(plot.id) !== histogramOptionsKey) {
        seriesState.series.applyOptions(histogramOptions)
        structure.plotSeriesOptionKeys.set(plot.id, histogramOptionsKey)
      }
      if (dataChanged) {
        const t0 =
          typeof performance !== 'undefined' && typeof performance.now === 'function'
            ? performance.now()
            : 0
        const data = normalizePlotSeries(
          plot,
          values,
          bars,
          paletteIndex,
          barIndexOffset ?? 0,
          colors
        ).data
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
        seriesState.series.setData(histData)
        if (t0 > 0) recordChartPerf('render_histogram_plot_ms', performance.now() - t0)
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
      structure.plotSeriesDataRefs.set(plot.id, {
        bars,
        values,
        colors: colors ?? null,
        plot,
        visible: plotVisible,
        barIndexOffset: barIndexOffset ?? 0,
        colorKey: color,
        markerShape,
      })
      if (plotStart > 0) recordChartPerf('render_plot_total_ms', performance.now() - plotStart)
      return
    }

    if (seriesState.kind === 'area') {
      const baseValue = plot.histbase ?? 0
      const areaFillOptions = {
        color,
        fillMode: 'gradient',
        visible: plotVisible,
        ...plotPriceFormatOptions,
      } as FillBandSeriesOptions
      const areaFillOptionsKey = optionKey(
        plot.id,
        'fill',
        color,
        areaFillOptions.visible,
        ...priceFormatKeyParts(plotPriceFormat)
      )
      if (structure.fillSeriesOptionKeys.get(plot.id) !== areaFillOptionsKey) {
        seriesState.fillSeries.applyOptions(areaFillOptions)
        structure.fillSeriesOptionKeys.set(plot.id, areaFillOptionsKey)
      }
      const areaLineOptions = {
        color,
        lineWidth: toLineWidth(lineWidth),
        lineStyle: resolveLineStyle(lineStyle),
        lineType: resolveLineType(effectivePlotType),
        priceLineVisible: plotVisible && showPriceScaleLabels && (plotStyle?.priceLine ?? plot.trackprice),
        lastValueVisible: plotVisible && showPriceScaleLabels,
        visible: plotVisible,
        ...plotPriceFormatOptions,
      }
      const areaLineOptionsKey = optionKey(
        plot.id,
        'line',
        color,
        areaLineOptions.lineWidth,
        areaLineOptions.lineStyle,
        areaLineOptions.lineType,
        areaLineOptions.priceLineVisible,
        areaLineOptions.lastValueVisible,
        areaLineOptions.visible,
        ...priceFormatKeyParts(plotPriceFormat)
      )
      if (structure.plotSeriesOptionKeys.get(plot.id) !== areaLineOptionsKey) {
        seriesState.lineSeries.applyOptions(areaLineOptions)
        structure.plotSeriesOptionKeys.set(plot.id, areaLineOptionsKey)
      }
      if (dataChanged) {
        const t0 =
          typeof performance !== 'undefined' && typeof performance.now === 'function'
            ? performance.now()
            : 0
        const data = normalizePlotSeries(
          plot,
          values,
          bars,
          paletteIndex,
          barIndexOffset ?? 0,
          colors
        ).data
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
        seriesState.fillSeries.setData(fillData)
        seriesState.lineSeries.setData(
          plotVisible
            ? (data as Array<LineData<UTCTimestamp> | WhitespaceData<UTCTimestamp>>)
            : []
        )
        if (t0 > 0) recordChartPerf('render_area_plot_ms', performance.now() - t0)
      }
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
      structure.plotSeriesDataRefs.set(plot.id, {
        bars,
        values,
        colors: colors ?? null,
        plot,
        visible: plotVisible,
        barIndexOffset: barIndexOffset ?? 0,
        colorKey: color,
        markerShape,
      })
      if (plotStart > 0) recordChartPerf('render_plot_total_ms', performance.now() - plotStart)
      return
    }

    const lineOptions = {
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
    }
    const lineOptionsKey = optionKey(
      color,
      lineOptions.lineWidth,
      lineOptions.lineStyle,
      lineOptions.lineType,
      lineOptions.lineVisible,
      lineOptions.priceLineVisible,
      lineOptions.lastValueVisible,
      lineOptions.pointMarkersVisible,
      lineOptions.visible,
      ...priceFormatKeyParts(plotPriceFormat)
    )
    if (structure.plotSeriesOptionKeys.get(plot.id) !== lineOptionsKey) {
      seriesState.series.applyOptions(lineOptions)
      structure.plotSeriesOptionKeys.set(plot.id, lineOptionsKey)
    }
    if (dataChanged) {
      const t0 =
        typeof performance !== 'undefined' && typeof performance.now === 'function'
          ? performance.now()
          : 0
      const data = normalizePlotSeries(
        plot,
        values,
        bars,
        paletteIndex,
        barIndexOffset ?? 0,
        colors
      ).data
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
        const existingPrimitive = structure.plotMarkerPrimitives.get(plot.id)
        if (markers.length > 0) {
          if (existingPrimitive) {
            existingPrimitive.setMarkers(markers)
          } else {
            const primitive = new PlotMarkersPrimitive(markers)
            seriesState.series.attachPrimitive(primitive)
            structure.plotMarkerPrimitives.set(plot.id, primitive)
          }
        } else if (existingPrimitive) {
          seriesState.series.detachPrimitive(existingPrimitive)
          structure.plotMarkerPrimitives.delete(plot.id)
        }
      } else {
        const existingPrimitive = structure.plotMarkerPrimitives.get(plot.id)
        if (existingPrimitive) {
          seriesState.series.detachPrimitive(existingPrimitive)
          structure.plotMarkerPrimitives.delete(plot.id)
        }
      }
      if (t0 > 0) recordChartPerf('render_line_plot_ms', performance.now() - t0)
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
    structure.plotSeriesDataRefs.set(plot.id, {
      bars,
      values,
      colors: colors ?? null,
      plot,
      visible: plotVisible,
      barIndexOffset: barIndexOffset ?? 0,
      colorKey: color,
      markerShape,
    })
    if (plotStart > 0) recordChartPerf('render_plot_total_ms', performance.now() - plotStart)
  })

  if (!structure.indicatorSeries && indicatorSeries) {
    structure.indicatorSeries = indicatorSeries
  }

  if (showIndicator) {
    const t0 =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    safeResult.fills.forEach((fill) => {
      const plot1 = plotDefMap.get(fill.plot1_id)
      const plot2 = plotDefMap.get(fill.plot2_id)
      const values1 = plotValues[fill.plot1_id]
      const values2 = plotValues[fill.plot2_id]

      if (!plot1 || !plot2 || !values1 || !values2) return

      const fillSeries = structure.fillSeries.get(`${fill.plot1_id}:${fill.plot2_id}`)
      if (!fillSeries) return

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
      const fillKey = `${fill.plot1_id}:${fill.plot2_id}`
      const fillCache = structure.fillSeriesDataRefs.get(fillKey)
      const fillChanged =
        !fillCache ||
        fillCache.bars !== bars ||
        fillCache.plot1 !== plot1 ||
        fillCache.plot2 !== plot2 ||
        fillCache.values1 !== values1 ||
        fillCache.values2 !== values2 ||
        fillCache.barIndexOffset !== (barIndexOffset ?? 0) ||
        !fillCache.visible

      const fillOptions = {
        color: fillColor,
        fillMode: 'solid',
        visible: true,
        ...fillPriceFormatOptions,
      } as FillBandSeriesOptions
      const fillOptionsKey = optionKey(
        fillKey,
        fillColor,
        fillOptions.visible,
        ...priceFormatKeyParts(fillPriceFormat)
      )
      if (structure.fillSeriesOptionKeys.get(fillKey) !== fillOptionsKey) {
        fillSeries.applyOptions(fillOptions)
        structure.fillSeriesOptionKeys.set(fillKey, fillOptionsKey)
      }
      if (fillChanged) {
        const aligned1 = alignPlotValues(plot1, values1, bars.length, barIndexOffset ?? 0)
        const aligned2 = alignPlotValues(plot2, values2, bars.length, barIndexOffset ?? 0)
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
        fillSeries.setData(fillData)
        structure.fillSeriesDataRefs.set(fillKey, {
          bars,
          plot1,
          plot2,
          values1,
          values2,
          barIndexOffset: barIndexOffset ?? 0,
          visible: true,
        })
      }
    })
    if (t0 > 0) recordChartPerf('render_fills_ms', performance.now() - t0)
  } else {
    structure.fillSeries.forEach((series) => {
      series.applyOptions({ visible: false })
      series.setData([])
    })
    structure.fillSeriesDataRefs.forEach((cache, key) => {
      structure.fillSeriesDataRefs.set(key, { ...cache, visible: false })
    })
  }

  if (showIndicator) {
    safeResult.plotBars.forEach((plot) => {
      const series = structure.plotBars.get(plot.id)
      if (!series) return
      const plotBarOptions = {
        priceLineVisible: false,
        lastValueVisible: showPriceScaleLabels,
        visible: true,
        ...mainPriceFormatOptions,
      }
      const plotBarOptionsKey = optionKey(
        plot.id,
        plotBarOptions.priceLineVisible,
        plotBarOptions.lastValueVisible,
        plotBarOptions.visible,
        ...priceFormatKeyParts(mainPriceFormat)
      )
      if (structure.plotBarsOptionKeys.get(plot.id) !== plotBarOptionsKey) {
        series.applyOptions(plotBarOptions)
        structure.plotBarsOptionKeys.set(plot.id, plotBarOptionsKey)
      }
      const prev = structure.plotBarsDataRefs.get(plot.id)
      if (!prev || prev.bars !== bars || prev.plot !== plot || prev.barIndexOffset !== (barIndexOffset ?? 0) || !prev.visible) {
        series.setData(buildBarPlotData(bars, plot, barIndexOffset ?? 0))
        structure.plotBarsDataRefs.set(plot.id, { bars, plot, barIndexOffset: barIndexOffset ?? 0, visible: true })
      }
    })
  } else {
    structure.plotBars.forEach((series) => {
      series.applyOptions({ visible: false, priceLineVisible: false, lastValueVisible: false })
      series.setData([])
    })
    structure.plotBarsDataRefs.forEach((prev, key) => {
      structure.plotBarsDataRefs.set(key, { ...prev, visible: false })
    })
  }

  if (showIndicator) {
    safeResult.plotCandles.forEach((plot) => {
      const series = structure.plotCandles.get(plot.id)
      if (!series) return
      const plotCandleOptions = {
        priceLineVisible: false,
        lastValueVisible: showPriceScaleLabels,
        visible: true,
        ...mainPriceFormatOptions,
      }
      const plotCandleOptionsKey = optionKey(
        plot.id,
        plotCandleOptions.priceLineVisible,
        plotCandleOptions.lastValueVisible,
        plotCandleOptions.visible,
        ...priceFormatKeyParts(mainPriceFormat)
      )
      if (structure.plotCandlesOptionKeys.get(plot.id) !== plotCandleOptionsKey) {
        series.applyOptions(plotCandleOptions)
        structure.plotCandlesOptionKeys.set(plot.id, plotCandleOptionsKey)
      }
      const prev = structure.plotCandlesDataRefs.get(plot.id)
      if (!prev || prev.bars !== bars || prev.plot !== plot || prev.barIndexOffset !== (barIndexOffset ?? 0) || !prev.visible) {
        series.setData(buildCandlePlotData(bars, plot, barIndexOffset ?? 0))
        structure.plotCandlesDataRefs.set(plot.id, { bars, plot, barIndexOffset: barIndexOffset ?? 0, visible: true })
      }
    })
  } else {
    structure.plotCandles.forEach((series) => {
      series.applyOptions({ visible: false, priceLineVisible: false, lastValueVisible: false })
      series.setData([])
    })
    structure.plotCandlesDataRefs.forEach((prev, key) => {
      structure.plotCandlesDataRefs.set(key, { ...prev, visible: false })
    })
  }

  const overlayEnabled = scriptMetadata?.overlay ?? true
  const hlineSeries =
    structure.indicatorPaneIndex !== 0 && !overlayEnabled && indicatorSeries
      ? indicatorSeries
      : structure.candleSeries
  if (
    structure.hlineSource !== safeResult.hlines ||
    structure.hlineVisible !== lineObjectsVisible ||
    structure.hlineShowLabels !== showPriceScaleLabels
  ) {
    const t0 =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    structure.hlinePriceLines.forEach(({ series, line }) => {
      series.removePriceLine(line)
    })
    structure.hlinePriceLines = []

    if (lineObjectsVisible) {
      safeResult.hlines.forEach((hline) => {
        const line = hlineSeries.createPriceLine({
          price: hline.price,
          color: colorFromRgba(hline.color) ?? TV_THEME.text,
          lineWidth: toLineWidth(hline.linewidth),
          lineStyle: resolveLineStyle(hline.linestyle),
          axisLabelVisible: showPriceScaleLabels,
          title: showPriceScaleLabels ? hline.title : '',
        })
        structure.hlinePriceLines.push({ series: hlineSeries, line })
      })
    }

    structure.hlineSource = safeResult.hlines
    structure.hlineVisible = lineObjectsVisible
    structure.hlineShowLabels = showPriceScaleLabels
    if (t0 > 0) recordChartPerf('render_hlines_ms', performance.now() - t0)
  }

  const tradeMarkersVisible = settings.showTrades
  if (
    structure.tradeMarkersSource !== safeResult.trades ||
    structure.tradeMarkersVisible !== tradeMarkersVisible ||
    structure.tradeMarkersShowQuantity !== settings.showQuantity
  ) {
    const t0 =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    if (!tradeMarkersVisible) {
      if (structure.tradeMarkersPrimitive) {
        structure.tradeMarkersPrimitive.detach()
        structure.tradeMarkersPrimitive = null
      }
    } else {
      const markers = buildTradeMarkers(bars, safeResult.trades, barIndexOffset, formatPrice, {
        includeQuantity: settings.showQuantity,
      })
      if (markers.length > 0) {
        if (structure.tradeMarkersPrimitive) {
          structure.tradeMarkersPrimitive.setMarkers(markers)
        } else {
          structure.tradeMarkersPrimitive = createSeriesMarkers(structure.candleSeries, markers)
        }
      } else if (structure.tradeMarkersPrimitive) {
        structure.tradeMarkersPrimitive.detach()
        structure.tradeMarkersPrimitive = null
      }
    }

    structure.tradeMarkersSource = safeResult.trades
    structure.tradeMarkersVisible = tradeMarkersVisible
    structure.tradeMarkersShowQuantity = settings.showQuantity
    if (t0 > 0) recordChartPerf('render_trade_markers_ms', performance.now() - t0)
  }

  const allLines = lineObjectsVisible ? safeResult.lines ?? [] : []
  const allLabels = settings.showSignalLabels && showIndicator ? safeResult.labels ?? [] : []
  const allBoxes = settings.showBoxes && showIndicator ? safeResult.boxes ?? [] : []
  const allPolylines = lineObjectsVisible ? safeResult.polylines ?? [] : []
  const allLinefills = lineObjectsVisible ? safeResult.linefills ?? [] : []
  const allTables = settings.showTables && showIndicator ? safeResult.tables ?? [] : []
  const splitCache = structure.objectPaneSplitCache
  const objectPaneSplit =
    splitCache &&
    splitCache.overlayEnabled === overlayEnabled &&
    splitCache.lines === allLines &&
    splitCache.labels === allLabels &&
    splitCache.boxes === allBoxes &&
    splitCache.polylines === allPolylines &&
    splitCache.tables === allTables &&
    splitCache.linefills === allLinefills
      ? splitCache
      : (() => {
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
          const next = {
            overlayEnabled,
            lines: allLines,
            labels: allLabels,
            boxes: allBoxes,
            polylines: allPolylines,
            tables: allTables,
            linefills: allLinefills,
            mainLines,
            indicatorLines,
            linePane,
            mainLabels,
            indicatorLabels,
            mainBoxes,
            indicatorBoxes,
            mainPolylines,
            indicatorPolylines,
            mainTables,
            indicatorTables,
            mainLinefills,
            indicatorLinefills,
          }
          structure.objectPaneSplitCache = next
          return next
        })()

  const {
    mainLines,
    indicatorLines,
    mainLabels,
    indicatorLabels,
    mainBoxes,
    indicatorBoxes,
    mainPolylines,
    indicatorPolylines,
    mainTables,
    indicatorTables,
    mainLinefills,
    indicatorLinefills,
  } = objectPaneSplit

  const mainBgcolors = showIndicator && overlayEnabled ? safeResult.bgcolors ?? [] : []
  const indicatorBgcolors = showIndicator && !overlayEnabled ? safeResult.bgcolors ?? [] : []
  const inputCache = structure.objectInputCache
  const objectInputs =
    inputCache &&
    inputCache.bars === bars &&
    inputCache.barIndexOffset === barIndexOffset &&
    inputCache.mainBgcolors === mainBgcolors &&
    inputCache.indicatorBgcolors === indicatorBgcolors &&
    inputCache.mainLines === mainLines &&
    inputCache.indicatorLines === indicatorLines &&
    inputCache.mainLabels === mainLabels &&
    inputCache.indicatorLabels === indicatorLabels &&
    inputCache.mainBoxes === mainBoxes &&
    inputCache.indicatorBoxes === indicatorBoxes &&
    inputCache.mainPolylines === mainPolylines &&
    inputCache.indicatorPolylines === indicatorPolylines &&
    inputCache.mainLinefills === mainLinefills &&
    inputCache.indicatorLinefills === indicatorLinefills &&
    inputCache.mainTables === mainTables &&
    inputCache.indicatorTables === indicatorTables
      ? inputCache
      : (() => {
          const next = {
            bars,
            barIndexOffset,
            mainBgcolors,
            indicatorBgcolors,
            mainLines,
            indicatorLines,
            mainLabels,
            indicatorLabels,
            mainBoxes,
            indicatorBoxes,
            mainPolylines,
            indicatorPolylines,
            mainLinefills,
            indicatorLinefills,
            mainTables,
            indicatorTables,
            mainInput: {
              bars,
              barIndexOffset,
              bgcolors: mainBgcolors,
              lines: mainLines,
              labels: mainLabels,
              boxes: mainBoxes,
              polylines: mainPolylines,
              linefills: mainLinefills,
              tables: mainTables,
            } as PaneObjectsInput,
            indicatorInput: {
              bars,
              barIndexOffset,
              bgcolors: indicatorBgcolors,
              lines: indicatorLines,
              labels: indicatorLabels,
              boxes: indicatorBoxes,
              polylines: indicatorPolylines,
              linefills: indicatorLinefills,
              tables: indicatorTables,
            } as PaneObjectsInput,
          }
          structure.objectInputCache = next
          return next
        })()
  const { mainInput, indicatorInput } = objectInputs

  if (hasPaneObjects(mainInput)) {
    const t0 =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    if (structure.mainPaneObjectsPrimitive) {
      structure.mainPaneObjectsPrimitive.setInput(mainInput)
    } else {
      const primitive = new PaneObjectsPrimitive(mainInput)
      structure.candleSeries.attachPrimitive(primitive)
      structure.mainPaneObjectsPrimitive = primitive
    }
    if (t0 > 0) recordChartPerf('render_main_objects_ms', performance.now() - t0)
  } else if (structure.mainPaneObjectsPrimitive) {
    structure.candleSeries.detachPrimitive(structure.mainPaneObjectsPrimitive)
    structure.mainPaneObjectsPrimitive = null
  }

  if (!overlayEnabled && structure.indicatorPaneIndex !== 0 && hasPaneObjects(indicatorInput)) {
    const t0 =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    let targetSeries: AnySeriesApi | null =
      structure.indicatorPaneObjectsSeries ?? indicatorSeries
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
      structure.indicatorPaneObjectsSeries = dummySeries
      structure.indicatorSeries = dummySeries
    }
    if (targetSeries) {
      if (structure.indicatorPaneObjectsPrimitive) {
        structure.indicatorPaneObjectsPrimitive.setInput(indicatorInput)
      } else {
        const primitive = new PaneObjectsPrimitive(indicatorInput)
        targetSeries.attachPrimitive(primitive)
        structure.indicatorPaneObjectsPrimitive = primitive
      }
    }
    if (t0 > 0) recordChartPerf('render_indicator_objects_ms', performance.now() - t0)
  } else if (structure.indicatorPaneObjectsPrimitive) {
    const targetSeries = structure.indicatorPaneObjectsSeries ?? structure.indicatorSeries
    if (targetSeries) {
      targetSeries.detachPrimitive(structure.indicatorPaneObjectsPrimitive)
      if (structure.indicatorPaneObjectsSeries) {
        structure.indicatorPaneObjectsSeries.setData([])
      }
    }
    structure.indicatorPaneObjectsPrimitive = null
  }

  if (indicatorScaleMargins && structure.indicatorPaneIndex !== 0) {
    const indicatorScale = chart.priceScale('right', structure.indicatorPaneIndex)
    indicatorScale.applyOptions({ scaleMargins: indicatorScaleMargins })
  }

  if (totalStart > 0) {
    recordChartPerf('render_total_ms', performance.now() - totalStart)
  }
  return { attachments, indicatorSeries }
}
