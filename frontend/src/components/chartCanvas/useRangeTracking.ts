import { useEffect, type MutableRefObject } from 'react'
import type { IChartApi } from 'lightweight-charts'
import type { OhlcvBar } from '../../store/appStore'
import type { ChartViewRange } from './types'
import { isNearRightEdge, isValidLogicalRange, type LogicalRange } from './range'

type RangeTrackingInput = {
  chartRef: MutableRefObject<IChartApi | null>
  chartReady: boolean
  viewRange?: ChartViewRange
  barsRef: MutableRefObject<OhlcvBar[]>
  persistedRangeRef: MutableRefObject<LogicalRange | null>
  autoScrollRef: MutableRefObject<boolean>
  suppressRangeTrackingRef: MutableRefObject<boolean>
  futureRightReserve?: number
}

export const useChartRangeTracking = ({
  chartRef,
  chartReady,
  viewRange,
  barsRef,
  persistedRangeRef,
  autoScrollRef,
  suppressRangeTrackingRef,
  futureRightReserve = 0,
}: RangeTrackingInput) => {
  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !chartReady || viewRange) return
    const timeScale = chart.timeScale()
    const handleRangeChange = (range: LogicalRange | null) => {
      if (suppressRangeTrackingRef.current) return
      if (!isValidLogicalRange(range)) return
      persistedRangeRef.current = { from: range.from, to: range.to }
      autoScrollRef.current = isNearRightEdge(
        range,
        barsRef.current.length - 1 + futureRightReserve
      )
    }
    timeScale.subscribeVisibleLogicalRangeChange(handleRangeChange)
    return () => timeScale.unsubscribeVisibleLogicalRangeChange(handleRangeChange)
  }, [chartReady, viewRange, chartRef, barsRef, persistedRangeRef, autoScrollRef, suppressRangeTrackingRef, futureRightReserve])
}
