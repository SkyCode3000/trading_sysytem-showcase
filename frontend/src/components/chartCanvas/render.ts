import {
  LineSeries,
  type LineData,
  type UTCTimestamp,
  type WhitespaceData,
} from 'lightweight-charts'
import { TV_THEME } from '../../chart/theme'
import {
  buildCandles,
  buildVolume,
} from './plotSeries'
import { recordChartPerf } from './perf'
import {
  PaneObjectsPrimitive,
  collectPanePriceRange,
  hasPaneObjects,
} from './objects'
import {
  buildPriceFormatOptions,
} from './priceFormat'
import { toTimestamp, withAlpha } from './helpers'
import { DEFAULT_STYLE_SETTINGS } from '../../store/appStore'
import type { AnySeriesApi } from './seriesTypes'
import { optionKey, priceFormatKeyParts } from './renderOptions'
import type { ChartRenderAttachments, ChartRenderContext, ChartRenderResult } from './renderTypes'
import { buildPaneObjectInputs } from './renderObjectInputs'
import { renderBarAndCandlePlots } from './renderBarCandlePlots'
import { renderFillSeries } from './renderFills'
import { renderPlotSeries } from './renderPlots'
import { renderHorizontalLines, renderTradeMarkers } from './renderAnnotations'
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

  renderFillSeries({
    barIndexOffset,
    bars,
    mainPriceFormat,
    plotDefMap,
    plotValues,
    precisionOverride,
    safeResult,
    scriptMetadata,
    showIndicator,
    structure,
  })

  renderBarAndCandlePlots({
    barIndexOffset,
    bars,
    mainPriceFormat,
    safeResult,
    showIndicator,
    showPriceScaleLabels,
    structure,
  })

  const overlayEnabled = scriptMetadata?.overlay ?? true
  const hlineSeries =
    structure.indicatorPaneIndex !== 0 && !overlayEnabled && indicatorSeries
      ? indicatorSeries
      : structure.candleSeries
  renderHorizontalLines({
    hlineSeries,
    lineObjectsVisible,
    safeResult,
    showPriceScaleLabels,
    structure,
  })

  renderTradeMarkers({
    barIndexOffset,
    bars,
    formatPrice,
    safeResult,
    showQuantity: settings.showQuantity,
    showTrades: settings.showTrades,
    structure,
  })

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
