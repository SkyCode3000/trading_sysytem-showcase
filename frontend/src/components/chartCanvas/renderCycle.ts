import { buildChartStructure } from './structure'
import { renderChartData } from './render'
import { findBarIndexByTime } from './plotSeries'
import { toTimestamp } from './helpers'
import {
  getLatestBarTime,
  isNearRightEdge,
  isValidLogicalRange,
  type LogicalRange,
} from './range'
import {
  buildRightAnchoredLogicalRange,
  ensureMinRightLogicalRange,
  getVisiblePriceRange,
  restorePendingLogicalRange,
} from './renderCycleRange'
import { clearChartCycle } from './renderCycleCleanup'
import type { RenderCycleInput } from './renderCycleTypes'
import { recordChartPerf } from './perf'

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
    pendingRangeRef,
    autoScrollRef,
    lastBarTimeRef,
    shouldFitRef,
    readyNotifiedRef,
    rangeHoldUntilRef,
  } = refs

  const latestBarTime = getLatestBarTime(bars)
  const prevBarTime = lastBarTimeRef.current
  const newBarAdded = latestBarTime !== null && prevBarTime !== null && latestBarTime > prevBarTime
  const rangeHoldActive = rangeHoldUntilRef.current > Date.now()
  const minRightIndex = bars.length - 1 + futureRightReserve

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

  const hasViewRange = viewRange && Number.isFinite(viewRange.from) && Number.isFinite(viewRange.to)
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

  let appliedExplicitRange = false
  if (hasMainRange) {
    const mainScale = chart.priceScale('right', 0)
    mainScale.applyOptions({ autoScale: false })
    mainScale.setVisibleRange({
      from: priceRanges!.main!.min,
      to: priceRanges!.main!.max,
    })
    appliedExplicitRange = true
  }
  if (hasIndicatorRange && structure.indicatorPaneIndex !== 0) {
    const indicatorScale = chart.priceScale('right', structure.indicatorPaneIndex)
    indicatorScale.applyOptions({ autoScale: false })
    indicatorScale.setVisibleRange({
      from: priceRanges!.indicator!.min,
      to: priceRanges!.indicator!.max,
    })
    appliedExplicitRange = true
  }
  if (appliedExplicitRange) {
    needsPriceRangeRestoreRef.current = false
  }
  if (!appliedExplicitRange && needsPriceRangeRestoreRef.current && persistedPriceRangesRef.current) {
    const persistedRanges = persistedPriceRangesRef.current
    if (persistedRanges.main) {
      const mainScale = chart.priceScale('right', 0)
      mainScale.applyOptions({ autoScale: false })
      mainScale.setVisibleRange({
        from: persistedRanges.main.min,
        to: persistedRanges.main.max,
      })
    }
    if (
      persistedRanges.indicator &&
      structure.indicatorPaneIndex !== 0 &&
      persistedIndicatorPaneIndexRef.current === structure.indicatorPaneIndex
    ) {
      const indicatorScale = chart.priceScale('right', structure.indicatorPaneIndex)
      indicatorScale.applyOptions({ autoScale: false })
      indicatorScale.setVisibleRange({
        from: persistedRanges.indicator.min,
        to: persistedRanges.indicator.max,
      })
    }
    needsPriceRangeRestoreRef.current = false
  }

  const pendingRangeApplied = !hasViewRange
    ? restorePendingLogicalRange({
        chart,
        pendingRangeRef,
        persistedRangeRef,
        shouldFitRef,
        autoScrollRef,
        rangeHoldUntilRef,
        minRightIndex,
        applyRangeUpdate,
      })
    : false

  if (hasViewRange) {
    if (viewRange?.priceRange) {
      const mainScale = chart.priceScale('right', 0)
      const min = viewRange.priceRange.min
      const max = viewRange.priceRange.max
      if (Number.isFinite(min) && Number.isFinite(max) && min !== max) {
        mainScale.applyOptions({ autoScale: false })
        mainScale.setVisibleRange({ from: min, to: max })
        persistedPriceRangesRef.current = { main: { min, max } }
        needsPriceRangeRestoreRef.current = false
      }
    } else if (viewRange?.autoScale) {
      const mainScale = chart.priceScale('right', 0)
      mainScale.applyOptions({ autoScale: true })
      if (structure.indicatorPaneIndex !== 0) {
        const indicatorScale = chart.priceScale('right', structure.indicatorPaneIndex)
        indicatorScale.applyOptions({ autoScale: true })
      }
      persistedPriceRangesRef.current = null
      needsPriceRangeRestoreRef.current = false
    }
    let appliedLogicalRange: LogicalRange | null = null
    if (hasLogicalRange) {
      appliedLogicalRange = ensureMinRightLogicalRange({
        from: (viewRangeFromIndex ?? 0) - normalizedLeftOffset,
        to: (viewRangeToIndex ?? 0) + normalizedRightOffset,
      }, minRightIndex)
      applyRangeUpdate(() => {
        chart.timeScale().setVisibleLogicalRange(appliedLogicalRange!)
      })
    } else {
      const fromIndex = findBarIndexByTime(bars, viewRange?.from)
      const toIndex = findBarIndexByTime(bars, viewRange?.to)
      if (useLogicalRange && fromIndex !== null && toIndex !== null) {
        appliedLogicalRange = ensureMinRightLogicalRange({
          from: fromIndex - normalizedLeftOffset,
          to: toIndex + normalizedRightOffset,
        }, minRightIndex)
        applyRangeUpdate(() => {
          chart.timeScale().setVisibleLogicalRange(appliedLogicalRange!)
        })
      } else if (viewRange) {
        applyRangeUpdate(() => {
          chart.timeScale().setVisibleRange({
            from: toTimestamp(viewRange.from),
            to: toTimestamp(viewRange.to),
          })
          const nextRange = chart.timeScale().getVisibleLogicalRange()
          if (isValidLogicalRange(nextRange)) {
            appliedLogicalRange = ensureMinRightLogicalRange(
              { from: nextRange.from, to: nextRange.to },
              minRightIndex
            )
            chart.timeScale().setVisibleLogicalRange(appliedLogicalRange)
          }
        })
      }
    }
    shouldFitRef.current = false
    if (appliedLogicalRange) {
      persistedRangeRef.current = appliedLogicalRange
      autoScrollRef.current = false
      rangeHoldUntilRef.current = Date.now() + 1500
    }
  } else if (pendingRangeApplied) {
    needsRangeRestoreRef.current = false
  } else if (needsRangeRestoreRef.current && persistedRangeRef.current && !pendingRangeRef.current) {
    applyRangeUpdate(() => {
      chart.timeScale().setVisibleLogicalRange(
        ensureMinRightLogicalRange(persistedRangeRef.current!, minRightIndex)
      )
    })
    needsRangeRestoreRef.current = false
    shouldFitRef.current = false
  } else if (shouldFitRef.current && !pendingRangeRef.current) {
    const initialRange = buildRightAnchoredLogicalRange(bars.length, minRightIndex)
    applyRangeUpdate(() => {
      chart.timeScale().setVisibleLogicalRange(initialRange)
    })
    const mainScale = chart.priceScale('right', 0)
    mainScale.applyOptions({ autoScale: true })
    if (structure.indicatorPaneIndex !== 0) {
      const indicatorScale = chart.priceScale('right', structure.indicatorPaneIndex)
      indicatorScale.applyOptions({ autoScale: true })
    }
    persistedPriceRangesRef.current = null
    needsPriceRangeRestoreRef.current = false
    persistedRangeRef.current = initialRange
    autoScrollRef.current = true
    shouldFitRef.current = false
  } else if (!pendingRangeRef.current && autoScrollRef.current && newBarAdded && !rangeHoldActive) {
    const timeScale = chart.timeScale()
    if (typeof timeScale.scrollToRealTime === 'function') {
      applyRangeUpdate(() => {
        timeScale.scrollToRealTime()
      })
    }
  }

  const visibleRange = chart.timeScale().getVisibleLogicalRange()
  if (isValidLogicalRange(visibleRange) && !rangeHoldActive) {
    autoScrollRef.current = isNearRightEdge(visibleRange, minRightIndex)
  }
  lastBarTimeRef.current = latestBarTime
  if (hasData && !readyNotifiedRef.current) {
    readyNotifiedRef.current = true
    onReady?.()
  }
  if (skipRangePersistRef.current && hasData) {
    skipRangePersistRef.current = false
  }
  if (renderStart > 0) {
    recordChartPerf('render_data_ms', performance.now() - renderStart)
  }
  if (cycleStart > 0) {
    recordChartPerf('render_cycle_ms', performance.now() - cycleStart)
  }

}
