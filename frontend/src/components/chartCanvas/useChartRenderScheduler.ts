import { useEffect, type MutableRefObject } from 'react'
import type { IChartApi } from 'lightweight-charts'
import { renderChartCycle } from './renderCycle'
import type { RenderCycleInput } from './renderCycle'
import type { ChartCanvasRefs } from './useChartCanvasRefs'

type ChartRenderSchedulerInput = Omit<RenderCycleInput, 'chart' | 'refs'> & {
  chartReady: boolean
  chartRef: MutableRefObject<IChartApi | null>
  pageVisible: boolean
  refs: ChartCanvasRefs
}

export function useChartRenderScheduler({
  chartReady,
  chartRef,
  pageVisible,
  refs,
  ...renderInput
}: ChartRenderSchedulerInput) {
  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !chartReady) return

    if (refs.renderFrameRef.current !== null) {
      window.cancelAnimationFrame(refs.renderFrameRef.current)
      refs.renderFrameRef.current = null
    }

    if (!pageVisible) {
      refs.pendingRenderRef.current = true
      return
    }

    refs.pendingRenderRef.current = false
    refs.renderFrameRef.current = window.requestAnimationFrame(() => {
      refs.renderFrameRef.current = null
      const nextChart = chartRef.current
      if (!nextChart) return
      if (!pageVisible) {
        refs.pendingRenderRef.current = true
        return
      }

      renderChartCycle({
        ...renderInput,
        chart: nextChart,
        refs,
      })
    })

    return () => {
      if (refs.renderFrameRef.current !== null) {
        window.cancelAnimationFrame(refs.renderFrameRef.current)
        refs.renderFrameRef.current = null
      }
    }
  }, [chartReady, chartRef, pageVisible, refs, renderInput])
}
