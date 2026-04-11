import { buildChartStructure, type ChartStructure } from './structure'
import { getVisiblePriceRange } from './renderCycleRange'
import { clearChartCycle } from './renderCycleCleanup'
import type { RenderCycleInput } from './renderCycleTypes'
import { recordChartPerf } from './perf'

export const ensureRenderCycleStructure = (input: RenderCycleInput): ChartStructure | null => {
  const {
    chart,
    hasData,
    safeResult,
    scriptMetadata,
    showVolume,
    paneProportions,
    effectiveBarSpacing,
    mainPriceFormat,
    structureKey,
    plotStyles,
    viewRange,
    refs,
  } = input
  const {
    seriesRef,
    structureRef,
    structureKeyRef,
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
    return null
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

  return structureRef.current
}
