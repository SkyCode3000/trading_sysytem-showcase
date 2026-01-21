import { useEffect, type MutableRefObject } from 'react'
import type { IChartApi } from 'lightweight-charts'
import type { OhlcvBar } from '../../store/appStore'
import type { LogicalRange } from './range'
import type { HistoryRequest } from './types'

type HistoryLoaderInput = {
  chartRef: MutableRefObject<IChartApi | null>
  chartReady: boolean
  bars: OhlcvBar[]
  onRequestMoreHistory?: (request: HistoryRequest) => Promise<number>
  historyLoadingRef: MutableRefObject<boolean>
  pendingRangeRef: MutableRefObject<{ from: number; to: number; shift: number } | null>
  lastHistoryTimeRef: MutableRefObject<number | null>
}

export const useHistoryLoader = ({
  chartRef,
  chartReady,
  bars,
  onRequestMoreHistory,
  historyLoadingRef,
  pendingRangeRef,
  lastHistoryTimeRef,
}: HistoryLoaderInput) => {
  useEffect(() => {
    if (!onRequestMoreHistory) return
    const chart = chartRef.current
    if (!chart || !chartReady) return
    const timeScale = chart.timeScale()

    const handleRangeChange = async () => {
      if (historyLoadingRef.current) return
      if (bars.length < 5) return
      const range = timeScale.getVisibleLogicalRange() as LogicalRange | null
      if (!range) return
      if (range.from > 10) return

      const earliest = bars[0]?.time
      if (!earliest) return
      if (lastHistoryTimeRef.current === earliest) return

      historyLoadingRef.current = true
      lastHistoryTimeRef.current = earliest
      pendingRangeRef.current = { from: range.from, to: range.to, shift: 0 }

      try {
        const added = await onRequestMoreHistory({ earliestTime: earliest, range })
        if (added > 0) {
          if (pendingRangeRef.current) {
            pendingRangeRef.current.shift = added
          }
        } else {
          pendingRangeRef.current = null
        }
      } catch {
        pendingRangeRef.current = null
      } finally {
        historyLoadingRef.current = false
      }
    }

    timeScale.subscribeVisibleLogicalRangeChange(handleRangeChange)
    return () => {
      timeScale.unsubscribeVisibleLogicalRangeChange(handleRangeChange)
    }
  }, [
    chartReady,
    bars,
    onRequestMoreHistory,
    chartRef,
    historyLoadingRef,
    pendingRangeRef,
    lastHistoryTimeRef,
  ])
}
