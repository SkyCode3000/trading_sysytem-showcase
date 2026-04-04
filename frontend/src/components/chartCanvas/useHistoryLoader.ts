import { useEffect, useRef, type MutableRefObject } from 'react'
import type { IChartApi } from 'lightweight-charts'
import type { OhlcvBar } from '../../store/appStore'
import type { LogicalRange } from './range'
import type { HistoryLoadResult, HistoryRequest } from './types'

type HistoryLoaderInput = {
  chartRef: MutableRefObject<IChartApi | null>
  chartReady: boolean
  bars: OhlcvBar[]
  onRequestMoreHistory?: (request: HistoryRequest) => Promise<HistoryLoadResult>
  historyLoadingRef: MutableRefObject<boolean>
  pendingRangeRef: MutableRefObject<{ from?: number; to?: number; shift: number } | null>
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
  const lastRangeRef = useRef<LogicalRange | null>(null)
  const lastBarsFirstTimeRef = useRef<number | null>(null)
  useEffect(() => {
    if (!onRequestMoreHistory) return
    const chart = chartRef.current
    if (!chart || !chartReady) return
    const timeScale = chart.timeScale()
    const loadThreshold = 10

    const handleRangeChange = async () => {
      if (historyLoadingRef.current) return
      if (document.hidden) return
      if (bars.length < 5) return
      const range = timeScale.getVisibleLogicalRange() as LogicalRange | null
      if (!range) return
      const earliest = bars[0]?.time
      if (!earliest) return
      const prevRange = lastRangeRef.current
      lastRangeRef.current = { from: range.from, to: range.to }
      const barsChanged = lastBarsFirstTimeRef.current !== earliest
      if (barsChanged) {
        lastBarsFirstTimeRef.current = earliest
      }

      if (range.from > loadThreshold) return
      if (!barsChanged && prevRange && range.from >= prevRange.from - 0.01) return
      if (lastHistoryTimeRef.current === earliest) return

      historyLoadingRef.current = true
      lastHistoryTimeRef.current = earliest
      pendingRangeRef.current = { from: range.from, to: range.to, shift: 0 }

      try {
        const result = await onRequestMoreHistory({ earliestTime: earliest, range })
        if (result.kind === 'loaded' && result.added > 0) {
          if (pendingRangeRef.current) {
            pendingRangeRef.current.shift = result.added
          }
        } else {
          pendingRangeRef.current = null
          if (result.kind === 'rejected') {
            lastHistoryTimeRef.current = null
          }
        }
      } catch {
        pendingRangeRef.current = null
        lastHistoryTimeRef.current = null
      } finally {
        historyLoadingRef.current = false
      }
    }

    timeScale.subscribeVisibleLogicalRangeChange(handleRangeChange)
    const scheduleCheck = () => {
      window.requestAnimationFrame(() => {
        if (historyLoadingRef.current) return
        handleRangeChange()
      })
    }
    scheduleCheck()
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
