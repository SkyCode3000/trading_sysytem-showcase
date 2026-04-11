import type { IChartApi } from 'lightweight-charts'
import type { MutableRefObject } from 'react'
import {
  isValidLogicalRange,
  type LogicalRange,
} from './range'

type PriceScaleRange = { min: number; max: number }

const DEFAULT_INITIAL_VISIBLE_BARS = 240
const PENDING_RANGE_HOLD_MS = 400

export const ensureMinRightLogicalRange = (
  range: LogicalRange,
  minRightIndex: number
): LogicalRange => {
  if (!Number.isFinite(minRightIndex) || range.to >= minRightIndex) return range
  const shift = minRightIndex - range.to
  return {
    from: range.from + shift,
    to: range.to + shift,
  }
}

export const buildRightAnchoredLogicalRange = (
  barsLength: number,
  minRightIndex: number
): LogicalRange => {
  const to = Math.max(barsLength - 1, minRightIndex) + 2
  const from = Math.max(0, to - DEFAULT_INITIAL_VISIBLE_BARS)
  return { from, to }
}

export const restorePendingLogicalRange = ({
  chart,
  pendingRangeRef,
  persistedRangeRef,
  shouldFitRef,
  autoScrollRef,
  rangeHoldUntilRef,
  minRightIndex,
  applyRangeUpdate,
}: {
  chart: IChartApi
  pendingRangeRef: MutableRefObject<{ from?: number; to?: number; shift: number } | null>
  persistedRangeRef: MutableRefObject<LogicalRange | null>
  shouldFitRef: MutableRefObject<boolean>
  autoScrollRef: MutableRefObject<boolean>
  rangeHoldUntilRef: MutableRefObject<number>
  minRightIndex: number
  applyRangeUpdate: (action: () => void) => void
}): boolean => {
  if (!pendingRangeRef.current) return false

  const pending = pendingRangeRef.current
  pendingRangeRef.current = null

  const currentRange = chart.timeScale().getVisibleLogicalRange()
  const hasPendingRange = Number.isFinite(pending.from) && Number.isFinite(pending.to)
  const hasCurrentRange = isValidLogicalRange(currentRange)
  const shift = Number.isFinite(pending.shift) ? pending.shift : 0
  const epsilon = 0.01
  const pendingRange = hasPendingRange
    ? { from: pending.from as number, to: pending.to as number }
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
      shouldFitRef.current = false
      autoScrollRef.current = false
      rangeHoldUntilRef.current = Date.now() + PENDING_RANGE_HOLD_MS
      return true
    }
  }

  const baseRange = currentSafeRange ?? pendingRange
  if (!baseRange) {
    return false
  }

  const nextRange = ensureMinRightLogicalRange(
    shift
      ? {
          from: baseRange.from + shift,
          to: baseRange.to + shift,
        }
      : baseRange,
    minRightIndex
  )
  persistedRangeRef.current = nextRange
  shouldFitRef.current = false
  autoScrollRef.current = false
  rangeHoldUntilRef.current = Date.now() + PENDING_RANGE_HOLD_MS
  applyRangeUpdate(() => {
    chart.timeScale().setVisibleLogicalRange(nextRange)
  })
  return true
}

export const getVisiblePriceRange = (scale: unknown): PriceScaleRange | null => {
  const range = (scale as { getVisibleRange?: () => { from: number; to: number } | null })
    .getVisibleRange?.()
  if (!range) return null
  if (!Number.isFinite(range.from) || !Number.isFinite(range.to)) return null
  if (range.from === range.to) return null
  return { min: Math.min(range.from, range.to), max: Math.max(range.from, range.to) }
}
