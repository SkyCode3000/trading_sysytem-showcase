import { useEffect, type MutableRefObject } from 'react'
import type { IChartApi } from 'lightweight-charts'

type PendingRangeInput = {
  chartRef: MutableRefObject<IChartApi | null>
  barsLength: number
  pendingRangeRef: MutableRefObject<{ from: number; to: number; shift: number } | null>
  shouldFitRef: MutableRefObject<boolean>
  applyRangeUpdate: (action: () => void) => void
}

export const usePendingRangeRestore = ({
  chartRef,
  barsLength,
  pendingRangeRef,
  shouldFitRef,
  applyRangeUpdate,
}: PendingRangeInput) => {
  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !pendingRangeRef.current) return
    const range = pendingRangeRef.current
    pendingRangeRef.current = null
    if (Number.isFinite(range.from) && Number.isFinite(range.to)) {
      applyRangeUpdate(() => {
        chart.timeScale().setVisibleLogicalRange({
          from: range.from + range.shift,
          to: range.to + range.shift,
        })
      })
    } else if (shouldFitRef.current) {
      applyRangeUpdate(() => {
        chart.timeScale().fitContent()
      })
      shouldFitRef.current = false
    }
  }, [barsLength, chartRef, pendingRangeRef, shouldFitRef, applyRangeUpdate])
}
