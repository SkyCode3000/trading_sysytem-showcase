import { useEffect, useMemo, useRef } from 'react'
import {
  BaselineSeries,
  ColorType,
  type BaselineSeriesOptions,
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
  const baselineValue = data.length > 0 ? data[0] : 0
  const topLineColor = TV_THEME.up
  const bottomLineColor = TV_THEME.down
  const topFillColor1 = withAlpha(TV_THEME.up, 0.3)
  const topFillColor2 = withAlpha(TV_THEME.up, 0.05)
  const bottomFillColor1 = withAlpha(TV_THEME.down, 0.3)
  const bottomFillColor2 = withAlpha(TV_THEME.down, 0.05)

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

  const seriesOptions = useMemo<DeepPartial<BaselineSeriesOptions>>(
    () => ({
      baseValue: { type: 'price', price: baselineValue },
      topLineColor,
      bottomLineColor,
      topFillColor1,
      topFillColor2,
      bottomFillColor1,
      bottomFillColor2,
      lineWidth: toLineWidth(lineWidth),
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    }),
    [
      baselineValue,
      bottomFillColor1,
      bottomFillColor2,
      bottomLineColor,
      lineWidth,
      topFillColor1,
      topFillColor2,
      topLineColor,
    ]
  )

  const { containerRef, chartRef, chartReady } = useChartInstance(chartOptions)
  const seriesRef = useRef<ISeriesApi<'Baseline', Time> | null>(null)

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
      seriesRef.current = chart.addSeries(BaselineSeries, seriesOptions)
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
