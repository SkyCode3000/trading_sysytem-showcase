import { useEffect, useMemo, useRef } from 'react'
import {
  AreaSeries,
  ColorType,
  type AreaSeriesOptions,
  type ChartOptions,
  type DeepPartial,
  type ISeriesApi,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts'
import { useThemeStore } from '../store/themeStore'
import { TV_THEME } from '../chart/theme'
import { toLineWidth, withAlpha } from './chartCanvas/helpers'
import { useChartInstance } from './chartCanvas/useChartInstance'
import { cn } from '../lib/cn'

type EquityCurveChartProps = {
  data: number[]
  className?: string
  height?: number
  showPriceScale?: boolean
  showGrid?: boolean
  lineWidth?: number
}

export default function EquityCurveChart({
  data,
  className,
  height,
  showPriceScale = true,
  showGrid = true,
  lineWidth = 2,
}: EquityCurveChartProps) {
  const themeId = useThemeStore((state) => state.themeId)
  const isUp = data.length > 1 ? data[data.length - 1] >= data[0] : true
  const lineColor = isUp ? TV_THEME.up : TV_THEME.down
  const topColor = withAlpha(lineColor, 0.3)
  const bottomColor = withAlpha(lineColor, 0.05)

  const chartOptions = useMemo<DeepPartial<ChartOptions>>(
    () => {
      void themeId
      return {
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: TV_THEME.text,
      },
      grid: {
        vertLines: { color: showGrid ? TV_THEME.grid : 'transparent' },
        horzLines: { color: showGrid ? TV_THEME.grid : 'transparent' },
      },
      rightPriceScale: {
        visible: showPriceScale,
        borderVisible: false,
        scaleMargins: { top: 0.1, bottom: 0.1 },
        minimumWidth: showPriceScale ? 44 : 0,
      },
      leftPriceScale: { visible: false },
      timeScale: { visible: false, borderVisible: false, fixLeftEdge: true, fixRightEdge: true },
      crosshair: { vertLine: { visible: false }, horzLine: { visible: false } },
      handleScroll: {
        mouseWheel: false,
        pressedMouseMove: false,
        horzTouchDrag: false,
        vertTouchDrag: false,
      },
      handleScale: { axisPressedMouseMove: false, mouseWheel: false, pinch: false },
    }
    },
    [showGrid, showPriceScale, themeId]
  )

  const seriesOptions = useMemo<DeepPartial<AreaSeriesOptions>>(
    () => ({
      lineColor,
      topColor,
      bottomColor,
      lineWidth: toLineWidth(lineWidth),
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    }),
    [bottomColor, lineColor, lineWidth, topColor]
  )

  const { containerRef, chartRef, chartReady } = useChartInstance(chartOptions)
  const seriesRef = useRef<ISeriesApi<'Area', Time> | null>(null)

  const seriesData = useMemo(
    () =>
      data.map((value, index) => ({
        time: (index + 1) as UTCTimestamp,
        value,
      })),
    [data]
  )

  useEffect(() => {
    const chart = chartRef.current
    if (!chartReady || !chart) return
    if (!seriesRef.current) {
      seriesRef.current = chart.addSeries(AreaSeries, seriesOptions)
    } else {
      seriesRef.current.applyOptions(seriesOptions)
    }
    seriesRef.current.setData(seriesData)
    if (seriesData.length > 0) {
      chart.timeScale().fitContent()
    }
  }, [chartReady, chartRef, seriesData, seriesOptions])

  return (
    <div
      ref={containerRef}
      className={cn('w-full', className)}
      style={height ? { height } : undefined}
    />
  )
}
