import { createChart, type ChartOptions, type DeepPartial, type IChartApi } from 'lightweight-charts'
import { useEffect, useRef, useState } from 'react'

export const useChartInstance = (options: DeepPartial<ChartOptions>) => {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const lastSizeRef = useRef<{ width: number; height: number } | null>(null)
  const optionsRef = useRef(options)
  const pendingSizeRef = useRef<{ width: number; height: number } | null>(null)
  const resizeFrameRef = useRef<number | null>(null)
  const [chartReady, setChartReady] = useState(false)

  useEffect(() => {
    if (!containerRef.current) return

    const applyChartSize = (rawWidth: number, rawHeight: number) => {
      const width = Math.round(rawWidth)
      const height = Math.round(rawHeight)
      if (width <= 0 || height <= 0) return
      const previousSize = lastSizeRef.current
      if (previousSize && previousSize.width === width && previousSize.height === height) return
      lastSizeRef.current = { width, height }

      if (!chartRef.current && containerRef.current) {
        chartRef.current = createChart(containerRef.current, {
          ...optionsRef.current,
          width,
          height,
        })
        setChartReady(true)
      } else if (chartRef.current) {
        const visibleRange = chartRef.current.timeScale().getVisibleLogicalRange()
        chartRef.current.applyOptions({ width, height })
        if (visibleRange) {
          chartRef.current.timeScale().setVisibleLogicalRange(visibleRange)
        }
      }
    }

    const scheduleChartSize = (width: number, height: number) => {
      pendingSizeRef.current = { width, height }
      if (resizeFrameRef.current !== null) return

      resizeFrameRef.current = window.requestAnimationFrame(() => {
        resizeFrameRef.current = null
        const nextSize = pendingSizeRef.current
        pendingSizeRef.current = null
        if (!nextSize) return
        applyChartSize(nextSize.width, nextSize.height)
      })
    }

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      const { width, height } = entry.contentRect
      scheduleChartSize(width, height)
    })
    resizeObserver.observe(containerRef.current)
    const initialRect = containerRef.current.getBoundingClientRect()
    applyChartSize(initialRect.width, initialRect.height)

    return () => {
      resizeObserver.disconnect()
      if (resizeFrameRef.current !== null) {
        window.cancelAnimationFrame(resizeFrameRef.current)
        resizeFrameRef.current = null
      }
      pendingSizeRef.current = null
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
