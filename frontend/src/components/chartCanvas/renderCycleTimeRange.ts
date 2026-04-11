import type { IChartApi } from 'lightweight-charts'
import type { OhlcvBar } from '../../store/appStore'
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
  restorePendingLogicalRange,
} from './renderCycleRange'
import { applyViewRangePriceOptions } from './renderCyclePriceRange'
import type { ChartRenderRefs } from './renderCycleTypes'
import type { ChartViewRange } from './types'
import type { ChartStructure } from './structure'

export const applyCycleTimeRange = ({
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
}: {
  applyRangeUpdate: (action: () => void) => void
  bars: OhlcvBar[]
  chart: IChartApi
  futureRightReserve: number
  hasData: boolean
  hasLogicalRange: boolean
  normalizedLeftOffset: number
  normalizedRightOffset: number
  onReady?: () => void
  refs: ChartRenderRefs
  structure: ChartStructure
  useLogicalRange: boolean
  viewRange?: ChartViewRange
  viewRangeFromIndex?: number
  viewRangeToIndex?: number
}) => {
  const {
    autoScrollRef,
    lastBarTimeRef,
    needsPriceRangeRestoreRef,
    needsRangeRestoreRef,
    pendingRangeRef,
    persistedPriceRangesRef,
    persistedRangeRef,
    rangeHoldUntilRef,
    readyNotifiedRef,
    shouldFitRef,
    skipRangePersistRef,
  } = refs

  const latestBarTime = getLatestBarTime(bars)
  const prevBarTime = lastBarTimeRef.current
  const newBarAdded = latestBarTime !== null && prevBarTime !== null && latestBarTime > prevBarTime
  const rangeHoldActive = rangeHoldUntilRef.current > Date.now()
  const minRightIndex = bars.length - 1 + futureRightReserve
  const hasViewRange = viewRange && Number.isFinite(viewRange.from) && Number.isFinite(viewRange.to)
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
    applyViewRangePriceOptions({ chart, refs, structure, viewRange })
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
}
