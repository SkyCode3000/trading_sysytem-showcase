import { useEffect, useRef, type MutableRefObject } from 'react'
import type { IChartApi } from 'lightweight-charts'
import type { OhlcvBar } from '../../store/appStore'
import { MAX_BARS_IN_VIEW, clampVisibleRange } from './rangeLimit'
import { isNearRightEdge, isValidLogicalRange, type LogicalRange } from './range'
import type { ChartViewRange } from './types'

type UseRangeClampArgs = {
  chartRef: MutableRefObject<IChartApi | null>
  chartReady: boolean
  viewRange?: ChartViewRange
  barsRef: MutableRefObject<OhlcvBar[]>
  autoScrollRef: MutableRefObject<boolean>
  futureRightReserve: number
}

export const useRangeClamp = ({
  chartRef,
  chartReady,
  viewRange,
  barsRef,
  autoScrollRef,
  futureRightReserve,
}: UseRangeClampArgs) => {
  const rangeClampRef = useRef(false)

  useEffect(() => {
    if (viewRange) return
    const chart = chartRef.current
    if (!chart || !chartReady) return
    const timeScale = chart.timeScale()
    const handleRangeChange = (range: LogicalRange | null) => {
      if (rangeClampRef.current) return
      if (!isValidLogicalRange(range)) return
      const lastIndex = barsRef.current.length - 1
      const rightIndex = lastIndex + futureRightReserve
      const keepRightEdge = autoScrollRef.current || isNearRightEdge(range, rightIndex, 2)
      const clamped = clampVisibleRange(range, lastIndex, MAX_BARS_IN_VIEW, keepRightEdge, rightIndex)
      if (!clamped) return
      rangeClampRef.current = true
      timeScale.setVisibleLogicalRange(clamped)
      window.requestAnimationFrame(() => {
        rangeClampRef.current = false
      })
    }

    timeScale.subscribeVisibleLogicalRangeChange(handleRangeChange)
    handleRangeChange(timeScale.getVisibleLogicalRange() as LogicalRange | null)
    return () => timeScale.unsubscribeVisibleLogicalRangeChange(handleRangeChange)
  }, [chartReady, chartRef, viewRange, barsRef, autoScrollRef, futureRightReserve])
}
