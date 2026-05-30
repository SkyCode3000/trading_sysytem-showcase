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

type ThemePreviewCard = {
  title: string
  subtitle?: string | null
  bars: RenderInputBar[]
  backgroundTopColor: string
  backgroundBottomColor: string
  gridColor: string
  textColor: string
  upColor: string
  downColor: string
}

export type ChartRenderPayload = {
  themeId?: string | null
  themePreviewCards?: ThemePreviewCard[] | null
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

const candleY = (value: number, min: number, max: number, height: number, padTop: number, padBottom: number) => {
  const span = Math.max(max - min, 1)
  const plotHeight = height - padTop - padBottom
  return padTop + (1 - (value - min) / span) * plotHeight
}

function ThemePreviewCandles({ card }: { card: ThemePreviewCard }) {
  const bars = normalizeRenderBars(card.bars).slice(-26)
  const width = 720
  const height = 320
  const padTop = 28
  const padBottom = 34
  const padX = 34
  const highs = bars.map((bar) => bar.high)
  const lows = bars.map((bar) => bar.low)
  const min = Math.min(...lows)
  const max = Math.max(...highs)
  const slot = bars.length > 0 ? (width - padX * 2) / bars.length : 1
  const candleWidth = Math.max(8, Math.min(18, slot * 0.58))
  const gridLines = [0.25, 0.5, 0.75].map((ratio) => padTop + (height - padTop - padBottom) * ratio)

  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={card.title} style={{ width: '100%', height: '100%' }}>
      <defs>
        <linearGradient id={`bg-${card.title}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={card.backgroundTopColor} />
          <stop offset="100%" stopColor={card.backgroundBottomColor} />
        </linearGradient>
      </defs>
      <rect width={width} height={height} rx="16" fill={`url(#bg-${card.title})`} />
      {gridLines.map((y) => (
        <line key={y} x1={padX} x2={width - padX} y1={y} y2={y} stroke={card.gridColor} strokeWidth="1" />
      ))}
      {bars.map((bar, index) => {
        const x = padX + slot * index + slot / 2
        const yHigh = candleY(bar.high, min, max, height, padTop, padBottom)
        const yLow = candleY(bar.low, min, max, height, padTop, padBottom)
        const yOpen = candleY(bar.open, min, max, height, padTop, padBottom)
        const yClose = candleY(bar.close, min, max, height, padTop, padBottom)
        const up = bar.close >= bar.open
        const color = up ? card.upColor : card.downColor
        const bodyY = Math.min(yOpen, yClose)
        const bodyHeight = Math.max(Math.abs(yClose - yOpen), 2)
        return (
          <g key={`${bar.time}-${index}`}>
            <line x1={x} x2={x} y1={yHigh} y2={yLow} stroke={color} strokeWidth="3" strokeLinecap="round" />
            <rect
              x={x - candleWidth / 2}
              y={bodyY}
              width={candleWidth}
              height={bodyHeight}
              rx="3"
              fill={color}
            />
          </g>
        )
      })}
      <text x="34" y="42" fill={card.textColor} style={{ font: `700 24px ${TV_THEME_FONT_FAMILY}` }}>
        {card.title}
      </text>
      <text x="34" y="70" fill={card.textColor} opacity="0.72" style={{ font: `500 16px ${TV_THEME_FONT_FAMILY}` }}>
        {card.subtitle ?? ''}
      </text>
    </svg>
  )
}

const TV_THEME_FONT_FAMILY = "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"

function ThemePreviewRender({ payload }: { payload: ChartRenderPayload }) {
  const cards = payload.themePreviewCards ?? []
  useEffect(() => {
    document.body.style.margin = '0'
    document.body.style.background = payload.backgroundColor ?? '#0B0E14'
    window.__PINE_RENDER_READY__ = true
  }, [payload.backgroundColor])

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: 28,
        padding: 42,
        boxSizing: 'border-box',
        background: payload.backgroundColor ?? '#0B0E14',
      }}
    >
      {cards.map((card) => (
        <div key={card.title} style={{ minWidth: 0, minHeight: 0 }}>
          <ThemePreviewCandles card={card} />
        </div>
      ))}
    </div>
  )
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

  if (payload.themePreviewCards?.length) {
    return <ThemePreviewRender payload={payload} />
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
