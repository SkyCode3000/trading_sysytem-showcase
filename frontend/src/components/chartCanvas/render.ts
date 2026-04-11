import {
  LineSeries,
  createSeriesMarkers,
  type LineData,
  type UTCTimestamp,
  type WhitespaceData,
} from 'lightweight-charts'
import { TV_THEME } from '../../chart/theme'
import {
  alignPlotValues,
  buildBarPlotData,
  buildCandles,
  buildCandlePlotData,
  buildTradeMarkers,
  buildVolume,
  resolveLineStyle,
} from './plotSeries'
import { recordChartPerf } from './perf'
import {
  type FillBandData,
  type FillBandSeriesOptions,
} from './customSeries'
import {
  PaneObjectsPrimitive,
  collectPanePriceRange,
  hasPaneObjects,
} from './objects'
import {
  buildPriceFormatOptions,
  resolvePlotPriceFormat,
} from './priceFormat'
import { toLineWidth, toTimestamp, colorFromRgba, withAlpha } from './helpers'
import { DEFAULT_STYLE_SETTINGS } from '../../store/appStore'
import type { AnySeriesApi } from './seriesTypes'
import { optionKey, priceFormatKeyParts } from './renderOptions'
import type { ChartRenderAttachments, ChartRenderContext, ChartRenderResult } from './renderTypes'
import { buildPaneObjectInputs } from './renderObjectInputs'
import { renderPlotSeries } from './renderPlots'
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

  indicatorSeries = renderPlotSeries({
    attachGridLines,
    attachPriceGridLines,
    barIndexOffset,
    bars,
    effectiveBarSpacing,
    indicatorPriceTicks,
    mainPriceFormat,
    plotColorsMap,
    plotDefs,
    plotIndexById,
    plotStyles,
    plotValues,
    precisionOverride,
    scriptMetadata,
    showIndicator,
    showPriceScaleLabels,
    structure,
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

  const { mainInput, indicatorInput } = buildPaneObjectInputs({
    bars,
    barIndexOffset,
    lineObjectsVisible,
    overlayEnabled,
    safeResult,
    showBoxes: settings.showBoxes,
    showIndicator,
    showSignalLabels: settings.showSignalLabels,
    showTables: settings.showTables,
    structure,
  })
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
