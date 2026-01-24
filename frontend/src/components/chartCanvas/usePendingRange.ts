import { useEffect, type MutableRefObject } from 'react'
import type { IChartApi } from 'lightweight-charts'
import { isValidLogicalRange, type LogicalRange } from './range'

type PendingRangeInput = {
  chartRef: MutableRefObject<IChartApi | null>
  barsLength: number
  pendingRangeRef: MutableRefObject<{ from?: number; to?: number; shift: number } | null>
  persistedRangeRef: MutableRefObject<LogicalRange | null>
  shouldFitRef: MutableRefObject<boolean>
  applyRangeUpdate: (action: () => void) => void
}

export const usePendingRangeRestore = ({
  chartRef,
  barsLength,
  pendingRangeRef,
  persistedRangeRef,
  shouldFitRef,
  applyRangeUpdate,
}: PendingRangeInput) => {
  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !pendingRangeRef.current) return
    const range = pendingRangeRef.current
    pendingRangeRef.current = null
    const currentRange = chart.timeScale().getVisibleLogicalRange()
    const hasPendingRange = Number.isFinite(range.from) && Number.isFinite(range.to)
    const hasCurrentRange = isValidLogicalRange(currentRange)
    const shift = Number.isFinite(range.shift) ? range.shift : 0
    const epsilon = 0.01
    const pendingRange = hasPendingRange
      ? { from: range.from as number, to: range.to as number }
      : null
    const currentSafeRange = hasCurrentRange
      ? { from: currentRange!.from, to: currentRange!.to }
      : null

    if (pendingRange && currentSafeRange) {
      const alreadyShifted =
        Math.abs(currentSafeRange.from - (pendingRange.from + shift)) <= epsilon &&
        Math.abs(currentSafeRange.to - (pendingRange.to + shift)) <= epsilon
      if (alreadyShifted) {
        persistedRangeRef.current = currentSafeRange
        return
      }
      const pendingMatchesCurrent =
        Math.abs(currentSafeRange.from - pendingRange.from) <= epsilon &&
        Math.abs(currentSafeRange.to - pendingRange.to) <= epsilon
      if (!pendingMatchesCurrent) {
        persistedRangeRef.current = currentSafeRange
        return
      }
    }

    const baseRange = currentSafeRange ?? pendingRange
    if (baseRange) {
      const nextRange = shift
        ? {
            from: baseRange.from + shift,
            to: baseRange.to + shift,
          }
        : baseRange
      persistedRangeRef.current = nextRange
      applyRangeUpdate(() => {
        chart.timeScale().setVisibleLogicalRange(nextRange)
      })
    } else if (shouldFitRef.current) {
      applyRangeUpdate(() => {
        chart.timeScale().fitContent()
      })
      shouldFitRef.current = false
    }
  }, [barsLength, chartRef, pendingRangeRef, persistedRangeRef, shouldFitRef, applyRangeUpdate])
}
