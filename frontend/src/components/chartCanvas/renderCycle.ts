import { buildChartStructure } from './structure'
import { renderChartData } from './render'
import { getVisiblePriceRange } from './renderCycleRange'
import { clearChartCycle } from './renderCycleCleanup'
import type { RenderCycleInput } from './renderCycleTypes'
import { recordChartPerf } from './perf'
import { applyExplicitOrPersistedPriceRanges } from './renderCyclePriceRange'
import { applyCycleTimeRange } from './renderCycleTimeRange'

export type { ChartRenderRefs, RenderCycleInput } from './renderCycleTypes'

export const renderChartCycle = ({
  chart,
  hasData,
  bars,
  safeResult,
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
    structureRef,
    structureKeyRef,
    priceLinesRef,
    persistedRangeRef,
    persistedPriceRangesRef,
    persistedIndicatorPaneIndexRef,
    needsRangeRestoreRef,
    needsPriceRangeRestoreRef,
    skipRangePersistRef,
  } = refs

  if (!hasData) {
    clearChartCycle(chart, refs)
    structureRef.current = null
    structureKeyRef.current = null
    return
  }

  if (structureKeyRef.current !== structureKey) {
    const rebuildStart =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    if (!viewRange && !skipRangePersistRef.current) {
      const currentRange = chart.timeScale().getVisibleLogicalRange()
      if (currentRange && Number.isFinite(currentRange.from) && Number.isFinite(currentRange.to)) {
        persistedRangeRef.current = { from: currentRange.from, to: currentRange.to }
      }
    } else if (skipRangePersistRef.current) {
      persistedRangeRef.current = null
    }
    const currentStructure = structureRef.current
    const mainRange = getVisiblePriceRange(chart.priceScale('right', 0))
    const indicatorPaneIndex =
      currentStructure && currentStructure.indicatorPaneIndex !== 0
        ? currentStructure.indicatorPaneIndex
        : null
    const indicatorRange =
      indicatorPaneIndex !== null
        ? getVisiblePriceRange(chart.priceScale('right', indicatorPaneIndex))
        : null

    if (!skipRangePersistRef.current) {
      if (mainRange || indicatorRange) {
        persistedPriceRangesRef.current = {
          ...(mainRange ? { main: { min: mainRange.min, max: mainRange.max } } : {}),
          ...(indicatorRange
            ? { indicator: { min: indicatorRange.min, max: indicatorRange.max } }
            : {}),
        }
        persistedIndicatorPaneIndexRef.current = indicatorPaneIndex
        needsPriceRangeRestoreRef.current = true
      }
    } else {
      persistedPriceRangesRef.current = null
      needsPriceRangeRestoreRef.current = false
    }

    clearChartCycle(chart, refs)

    const { structure, series } = buildChartStructure({
      chart,
      safeResult,
      scriptMetadata,
      showVolume,
      paneProportions,
      effectiveBarSpacing,
      mainPriceFormat,
      plotStyles,
    })

    structureRef.current = structure
    seriesRef.current = series
    structureKeyRef.current = structureKey
    needsRangeRestoreRef.current = true
    if (rebuildStart > 0) {
      recordChartPerf('structure_rebuild_ms', performance.now() - rebuildStart)
    }
  }

  const structure = structureRef.current
  if (!structure) return

  primitivesRef.current.forEach(({ series, primitive }) => {
    series.detachPrimitive(primitive)
  })
  primitivesRef.current = []
  priceLinesRef.current.forEach(({ series, line }) => {
    series.removePriceLine(line)
  })
  priceLinesRef.current = []

  const renderStart =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0
  const renderResult = renderChartData({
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
    indicatorScaleMargins: normalizedIndicatorScaleMargins ?? null,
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

  applyExplicitOrPersistedPriceRanges({
    chart,
    priceRanges,
    refs,
    structure,
  })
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
  if (renderStart > 0) {
    recordChartPerf('render_data_ms', performance.now() - renderStart)
  }
  if (cycleStart > 0) {
    recordChartPerf('render_cycle_ms', performance.now() - cycleStart)
  }

}
