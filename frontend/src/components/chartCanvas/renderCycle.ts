import { renderChartData } from './render'
import type { RenderCycleInput } from './renderCycleTypes'
import { recordChartPerf } from './perf'
import { applyExplicitOrPersistedPriceRanges } from './renderCyclePriceRange'
import { applyCycleTimeRange } from './renderCycleTimeRange'
import { clearRenderCycleFrameAttachments } from './renderCycleAttachments'
import { ensureRenderCycleStructure } from './renderCycleStructure'

export type { ChartRenderRefs, RenderCycleInput } from './renderCycleTypes'

export const renderChartCycle = ({
  chart,
  hasData,
  bars,
  safeResult,
  resultBarIndexContext,
  strategyXRay,
  scriptMetadata,
  showVolume,
  paneProportions,
  effectiveBarSpacing,
  mainPriceFormat,
  structureKey,
  plotStyles,
  styleSettings,
  indicatorVisible,
  viewRange,
  priceRanges,
  barIndexOffset,
  hideLabels,
  gridLineTimes,
  priceTicks,
  indicatorPriceTicks,
  normalizedPriceScaleMargins,
  normalizedIndicatorScaleMargins,
  botSessionDividerTime,
  botTradeMarkers,
  botOrderLevels,
  useCustomVertGrid,
  formatPrice,
  onReady,
  applyRangeUpdate,
  hasLogicalRange,
  useLogicalRange,
  viewRangeFromIndex,
  viewRangeToIndex,
  normalizedLeftOffset,
  normalizedRightOffset,
  futureRightReserve,
  refs,
}: RenderCycleInput) => {
  const cycleStart =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0
  const {
    seriesRef,
    markersRef,
    primitivesRef,
    priceLinesRef,
  } = refs

  const structure = ensureRenderCycleStructure({
    chart,
    hasData,
    bars,
    safeResult,
    resultBarIndexContext,
    strategyXRay,
    scriptMetadata,
    showVolume,
    paneProportions,
    effectiveBarSpacing,
    mainPriceFormat,
    structureKey,
    plotStyles,
    styleSettings,
    indicatorVisible,
    viewRange,
    priceRanges,
    barIndexOffset,
    hideLabels,
    gridLineTimes,
    priceTicks,
    indicatorPriceTicks,
    normalizedIndicatorScaleMargins,
    botSessionDividerTime,
    botTradeMarkers,
    botOrderLevels,
    useCustomVertGrid,
    formatPrice,
    onReady,
    applyRangeUpdate,
    hasLogicalRange,
    useLogicalRange,
    viewRangeFromIndex,
    viewRangeToIndex,
    normalizedLeftOffset,
    normalizedRightOffset,
    futureRightReserve,
    refs,
  })
  if (!structure) return

  clearRenderCycleFrameAttachments(refs)

  const renderStart =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0
  const renderResult = renderChartData({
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
    indicatorScaleMargins: normalizedIndicatorScaleMargins ?? null,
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
  })

  primitivesRef.current = renderResult.attachments.primitives
  priceLinesRef.current = renderResult.attachments.priceLines
  markersRef.current = renderResult.attachments.markers
  if (renderResult.attachments.createdSeries.length > 0) {
    seriesRef.current.push(...renderResult.attachments.createdSeries)
  }

  applyCycleTimeRange({
    applyRangeUpdate,
    bars,
    chart,
    futureRightReserve,
    hasData,
    hasLogicalRange,
    normalizedLeftOffset,
    normalizedRightOffset,
    onReady,
    refs,
    structure,
    useLogicalRange,
    viewRange,
    viewRangeFromIndex,
    viewRangeToIndex,
  })
  applyExplicitOrPersistedPriceRanges({
    chart,
    priceRanges,
    priceScaleMargins: normalizedPriceScaleMargins ?? null,
    refs,
    structure,
  })
  if (renderStart > 0) {
    recordChartPerf('render_data_ms', performance.now() - renderStart)
  }
  if (cycleStart > 0) {
    recordChartPerf('render_cycle_ms', performance.now() - cycleStart)
  }

}
