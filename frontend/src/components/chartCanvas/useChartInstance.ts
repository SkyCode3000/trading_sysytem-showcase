import { createChart, type ChartOptions, type DeepPartial, type IChartApi } from 'lightweight-charts'
import { useEffect, useRef, useState } from 'react'

export const useChartInstance = (options: DeepPartial<ChartOptions>) => {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const optionsRef = useRef(options)
  const [chartReady, setChartReady] = useState(false)

  useEffect(() => {
    if (!containerRef.current) return

    const initChart = (width: number, height: number) => {
      if (width === 0 || height === 0) return
      if (!chartRef.current && containerRef.current) {
        chartRef.current = createChart(containerRef.current, {
          ...optionsRef.current,
          width,
          height,
        })
        setChartReady(true)
      } else if (chartRef.current) {
        chartRef.current.applyOptions({ width, height })
      }
    }

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      const { width, height } = entry.contentRect
      initChart(width, height)
    })
    resizeObserver.observe(containerRef.current)
    const initialRect = containerRef.current.getBoundingClientRect()
    initChart(initialRect.width, initialRect.height)

    return () => {
      resizeObserver.disconnect()
      if (chartRef.current) {
        chartRef.current.remove()
        chartRef.current = null
        setChartReady(false)
      }
    }
  }, [])

  useEffect(() => {
    optionsRef.current = options
    const chart = chartRef.current
    if (!chart) return
    chart.applyOptions(options)
  }, [options])

  return { containerRef, chartRef, chartReady }
}
