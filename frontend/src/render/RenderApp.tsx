import { Suspense, lazy, useEffect, useMemo } from 'react'
import { TV_THEME, setChartTheme } from '../chart/theme'
import type { BacktestResult, OhlcvBar, PlotStyle, StyleSettings } from '../store/appStore'
import type { BacktestResponse, ScriptMetadata } from '../lib/api'
import { mapReportBacktestResponse } from '../lib/reportBacktest'
import type { BotChartOrderLevel, BotChartTradeMarker } from '../components/chartCanvas/types'

const ChartCanvas = lazy(() => import('../components/ChartCanvas'))

type RenderInputBar =
  | OhlcvBar
  | {
      time: number
      o?: number
      h?: number
      l?: number
      c?: number
      v?: number
      open?: number
      high?: number
      low?: number
      close?: number
      volume?: number
    }

export type ChartRenderPayload = {
  themeId?: string | null
  maskRects?: Array<{ x: number; y: number; width: number; height: number }> | null
  backgroundColor?: string | null
  backgroundTopColor?: string | null
  backgroundBottomColor?: string | null
  gridColor?: string | null
  bars: RenderInputBar[]
  result: BacktestResult | BacktestResponse | null
  scriptMetadata: ScriptMetadata | null
  symbol?: string
  timeframe?: string
  viewRange?: {
    from: number
    to: number
    barSpacing?: number
    rightOffset?: number
    leftOffset?: number
    fromIndex?: number
    toIndex?: number
  }
  priceRanges?: { main?: { min: number; max: number }; indicator?: { min: number; max: number } }
  priceScaleMargins?: { top: number; bottom: number }
  indicatorScaleMargins?: { top: number; bottom: number }
  barIndexOffset?: number
  showVolume?: boolean
  paneProportions?: { main: number; indicator: number }
  plotStyles?: Record<string, PlotStyle> | null
  styleSettings?: StyleSettings | null
  hideLabels?: boolean
  hideGrid?: boolean
  gridLineTimes?: number[]
  priceScaleWidth?: number
  priceTicks?: number[]
  indicatorPriceTicks?: number[]
  botSessionDividerTime?: number | null
  botTradeMarkers?: BotChartTradeMarker[] | null
  botOrderLevels?: BotChartOrderLevel[] | null
}

const normalizeTimestampMs = (value: number) =>
  Math.abs(value) < 1_000_000_000_000 ? value * 1000 : value

const toFiniteNumber = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const normalizeRenderBars = (bars: unknown): OhlcvBar[] => {
  if (!Array.isArray(bars)) return []
  return bars
    .map((bar) => {
      if (!bar || typeof bar !== 'object') return null
      const candidate = bar as RenderInputBar
      const time = toFiniteNumber(candidate.time)
      const open = toFiniteNumber('open' in candidate ? candidate.open : candidate.o)
      const high = toFiniteNumber('high' in candidate ? candidate.high : candidate.h)
      const low = toFiniteNumber('low' in candidate ? candidate.low : candidate.l)
      const close = toFiniteNumber('close' in candidate ? candidate.close : candidate.c)
      const volume = toFiniteNumber('volume' in candidate ? candidate.volume : candidate.v) ?? 0
      if (time === null || open === null || high === null || low === null || close === null) {
        return null
      }
      return {
        time: normalizeTimestampMs(time),
        open,
        high,
        low,
        close,
        volume,
      }
    })
    .filter((bar): bar is OhlcvBar => bar !== null)
}

const isBackendBacktestResponse = (value: unknown): value is BacktestResponse =>
  Boolean(value && typeof value === 'object' && typeof (value as BacktestResponse).run_id === 'string')

const isFrontendBacktestResult = (value: unknown): value is BacktestResult =>
  Boolean(value && typeof value === 'object' && typeof (value as BacktestResult).runId === 'string')

const normalizeRenderResult = (value: unknown): BacktestResult | null => {
  if (!value) return null
  if (isFrontendBacktestResult(value)) {
    return value
  }
  if (isBackendBacktestResponse(value)) {
    return mapReportBacktestResponse(value)
  }
  return null
}

const chartBackgroundCss = (payload?: ChartRenderPayload): string => {
  if (payload?.backgroundColor) return payload.backgroundColor
  const top = payload?.backgroundTopColor ?? TV_THEME.backgroundTop
  const bottom = payload?.backgroundBottomColor ?? TV_THEME.backgroundBottom
  return `linear-gradient(180deg, ${top} 0%, ${bottom} 100%)`
}

declare global {
  interface Window {
    __PINE_RENDER_PAYLOAD__?: ChartRenderPayload
    __PINE_RENDER_READY__?: boolean
  }
}

export default function RenderApp() {
  const payload = window.__PINE_RENDER_PAYLOAD__
  if (payload?.themeId) {
    setChartTheme(payload.themeId)
  }
  const normalizedBars = useMemo(() => normalizeRenderBars(payload?.bars ?? []), [payload])
  const normalizedResult = useMemo(() => normalizeRenderResult(payload?.result ?? null), [payload])
  const backgroundCss = useMemo(() => chartBackgroundCss(payload), [payload])

  useEffect(() => {
    document.body.style.margin = '0'
    document.body.style.background = backgroundCss
  }, [backgroundCss])

  const contextKey = useMemo(() => {
    if (!payload) return 'render'
    if (payload.symbol && payload.timeframe) {
      return `${payload.symbol}:${payload.timeframe}`
    }
    return 'render'
  }, [payload])

  if (!payload) {
    return (
      <div
        style={{
          color: TV_THEME.textStrong,
          background: TV_THEME.background,
          height: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: 'sans-serif',
        }}
      >
        Missing render payload
      </div>
    )
  }

  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <Suspense fallback={null}>
        <div style={{ position: 'relative', inset: 0, width: '100%', height: '100%' }}>
          <ChartCanvas
            bars={normalizedBars}
            result={normalizedResult}
            scriptMetadata={payload.scriptMetadata}
            contextKey={contextKey}
            timeframe={payload.timeframe}
            viewRange={payload.viewRange}
            priceRanges={payload.priceRanges}
            priceScaleMargins={payload.priceScaleMargins}
            indicatorScaleMargins={payload.indicatorScaleMargins}
            barIndexOffset={payload.barIndexOffset}
            showVolume={payload.showVolume ?? false}
            paneProportions={payload.paneProportions}
            plotStyles={payload.plotStyles ?? null}
            styleSettings={payload.styleSettings ?? null}
            hideLabels={payload.hideLabels ?? true}
            hideGrid={payload.hideGrid ?? false}
            gridLineTimes={payload.gridLineTimes}
            priceScaleWidth={payload.priceScaleWidth}
            priceTicks={payload.priceTicks}
            indicatorPriceTicks={payload.indicatorPriceTicks}
            backgroundColor={payload.backgroundColor ?? undefined}
            backgroundTopColor={payload.backgroundTopColor ?? undefined}
            backgroundBottomColor={payload.backgroundBottomColor ?? undefined}
            gridColor={payload.gridColor ?? undefined}
            botSessionDividerTime={payload.botSessionDividerTime ?? null}
            botTradeMarkers={payload.botTradeMarkers ?? undefined}
            botOrderLevels={payload.botOrderLevels ?? undefined}
            onReady={() => {
              window.__PINE_RENDER_READY__ = true
            }}
          />
          {(payload.maskRects ?? []).map((rect, index) => (
            <div
              key={`mask-${index}`}
              style={{
                position: 'absolute',
                left: `${rect.x}px`,
                top: `${rect.y}px`,
                width: `${rect.width}px`,
                height: `${rect.height}px`,
                background: backgroundCss,
                backgroundPosition: `-${rect.x}px -${rect.y}px`,
                backgroundSize: '100vw 100vh',
                pointerEvents: 'none',
              }}
            />
          ))}
        </div>
      </Suspense>
    </div>
  )
}
