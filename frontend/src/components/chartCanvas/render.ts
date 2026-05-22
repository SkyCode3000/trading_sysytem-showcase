import { recordChartPerf } from './perf'
import { DEFAULT_STYLE_SETTINGS } from '../../store/appStore'
import type { ChartRenderAttachments, ChartRenderContext, ChartRenderResult } from './renderTypes'
import { renderBarAndCandlePlots } from './renderBarCandlePlots'
import { renderFillSeries } from './renderFills'
import { renderPlotSeries } from './renderPlots'
import { renderHorizontalLines, renderStrategyXRayMarkers, renderTradeMarkers } from './renderAnnotations'
import { renderCandleSeries, renderVolumeSeries } from './renderBaseSeries'
import { renderPaneObjects } from './renderPaneObjects'
import { createRenderGridAdapters } from './renderGridAdapters'
import { applyIndicatorScaleMargins } from './renderIndicatorScale'
import { getRenderPlotDefinitions } from './renderPlotDefinitionCache'
import { renderBotOrderLevels, renderBotTradeMarkers } from './botOverlays'
import { syncIndicatorHlineCarrierSeries } from './hlineCarrier'
import { SessionDividerPrimitive } from './sessionDivider'
export type {
  ChartPrimitive,
  ChartRenderAttachments,
  ChartRenderContext,
  ChartRenderResult,
  PriceLineHandle,
} from './renderTypes'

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
    resultBarIndexContext,
    strategyXRay,
    scriptMetadata,
    barIndexOffset,
    hideLabels,
    gridLineTimes,
    priceTicks,
    indicatorPriceTicks,
    indicatorScaleMargins,
    botSessionDividerTime,
    botTradeMarkers,
    botOrderLevels,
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
  const { attachGridLines, attachPriceGridLines } = createRenderGridAdapters({
    gridLineTimes,
    structure,
    useCustomVertGrid,
  })

  const showSeriesLabels = !hideLabels
  const showPriceScaleLabels = showSeriesLabels && settings.labelsOnPriceScale
  const lineObjectsVisible = settings.showLines && showIndicator
  renderCandleSeries({
    attachGridLines,
    attachPriceGridLines,
    bars,
    mainPriceFormat,
    priceTicks,
    safeResult,
    showIndicator,
    showSeriesLabels,
    structure,
  })
  renderVolumeSeries({
    attachGridLines,
    bars,
    chart,
    showSeriesLabels,
    structure,
  })

  const { plotColorsMap, plotDefMap, plotDefs, plotIndexById, plotValues } =
    getRenderPlotDefinitions(safeResult, structure)
  const hlineDefMap = new Map((safeResult.hlines ?? []).map((hline) => [hline.title, hline]))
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
    attachments,
  })
  if (!structure.indicatorSeries && indicatorSeries) {
    structure.indicatorSeries = indicatorSeries
  }

  indicatorSeries = renderFillSeries({
    attachGridLines,
    attachPriceGridLines,
    barIndexOffset,
    bars,
    hlineDefMap,
    indicatorPriceTicks,
    indicatorSeries,
    mainPriceFormat,
    plotDefMap,
    plotValues,
    precisionOverride,
    safeResult,
    scriptMetadata,
    showIndicator,
    structure,
  })

  indicatorSeries = renderBarAndCandlePlots({
    attachGridLines,
    attachPriceGridLines,
    barIndexOffset,
    bars,
    indicatorPriceTicks,
    indicatorSeries,
    mainPriceFormat,
    precisionOverride,
    safeResult,
    scriptMetadata,
    showIndicator,
    showPriceScaleLabels,
    structure,
  })

  const overlayEnabled = scriptMetadata?.overlay ?? true
  const hlineCarrierSource =
    !overlayEnabled && showIndicator && lineObjectsVisible ? safeResult.hlines : []
  const hlineCarrierSeries = syncIndicatorHlineCarrierSeries({
    attachGridLines,
    attachPriceGridLines,
    attachments,
    bars,
    chart,
    hlines: hlineCarrierSource,
    indicatorPaneIndex: structure.indicatorPaneIndex,
    indicatorPriceTicks,
    structure,
  })
  const hlineSeries =
    structure.indicatorPaneIndex !== 0 && !overlayEnabled && (indicatorSeries || hlineCarrierSeries)
      ? (indicatorSeries ?? hlineCarrierSeries ?? structure.candleSeries)
      : structure.candleSeries
  renderHorizontalLines({
    hlineSeries,
    lineObjectsVisible,
    safeResult,
    showPriceScaleLabels,
    structure,
  })

  if (structure.sessionDividerSource !== (botSessionDividerTime ?? null)) {
    if (!botSessionDividerTime) {
      if (structure.sessionDividerPrimitive) {
        structure.candleSeries.detachPrimitive(structure.sessionDividerPrimitive)
        structure.sessionDividerPrimitive = null
      }
    } else if (structure.sessionDividerPrimitive) {
      structure.sessionDividerPrimitive.setTime(botSessionDividerTime)
    } else {
      structure.sessionDividerPrimitive = new SessionDividerPrimitive(botSessionDividerTime)
      structure.candleSeries.attachPrimitive(structure.sessionDividerPrimitive)
    }
    structure.sessionDividerSource = botSessionDividerTime ?? null
  }

  renderPaneObjects({
    attachGridLines,
    attachPriceGridLines,
    attachments,
    barIndexOffset,
    bars,
    chart,
    indicatorPriceTicks,
    indicatorSeries,
    lineObjectsVisible,
    overlayEnabled,
    safeResult,
    settings,
    showIndicator,
    structure,
  })

  renderTradeMarkers({
    barIndexOffset,
    bars,
    resultBarIndexContext,
    safeResult,
    showQuantity: settings.showQuantity,
    showTrades: settings.showTrades,
    structure,
  })
  renderStrategyXRayMarkers({
    bars,
    resultBarIndexContext,
    strategyXRay,
    structure,
  })
  renderBotTradeMarkers({
    bars,
    botTradeMarkers,
    structure,
  })
  renderBotOrderLevels({
    botOrderLevels,
    formatPrice,
    structure,
  })

  applyIndicatorScaleMargins({ chart, indicatorScaleMargins, structure })

  if (totalStart > 0) {
    recordChartPerf('render_total_ms', performance.now() - totalStart)
  }
  return { attachments, indicatorSeries }
}
