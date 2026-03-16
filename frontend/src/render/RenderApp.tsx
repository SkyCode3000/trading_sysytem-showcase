import { Suspense, lazy, useEffect, useMemo } from 'react'
import { TV_THEME } from '../chart/theme'
import type { BacktestResult, OhlcvBar } from '../store/appStore'
import type { ScriptMetadata } from '../lib/api'

const ChartCanvas = lazy(() => import('../components/ChartCanvas'))

export type ChartRenderPayload = {
  bars: OhlcvBar[]
  result: BacktestResult | null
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
  hideLabels?: boolean
  hideGrid?: boolean
  gridLineTimes?: number[]
  priceScaleWidth?: number
  priceTicks?: number[]
  indicatorPriceTicks?: number[]
}

declare global {
  interface Window {
    __PINE_RENDER_PAYLOAD__?: ChartRenderPayload
    __PINE_RENDER_READY__?: boolean
  }
}

export default function RenderApp() {
  const payload = window.__PINE_RENDER_PAYLOAD__

  useEffect(() => {
    document.body.style.margin = '0'
    document.body.style.background = TV_THEME.background
  }, [])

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
        <ChartCanvas
          bars={payload.bars}
          result={payload.result}
          scriptMetadata={payload.scriptMetadata}
          contextKey={contextKey}
          viewRange={payload.viewRange}
          priceRanges={payload.priceRanges}
          priceScaleMargins={payload.priceScaleMargins}
          indicatorScaleMargins={payload.indicatorScaleMargins}
          barIndexOffset={payload.barIndexOffset}
          showVolume={payload.showVolume ?? false}
          paneProportions={payload.paneProportions}
          hideLabels={payload.hideLabels ?? true}
          hideGrid={payload.hideGrid ?? false}
          gridLineTimes={payload.gridLineTimes}
          priceScaleWidth={payload.priceScaleWidth}
          priceTicks={payload.priceTicks}
          indicatorPriceTicks={payload.indicatorPriceTicks}
          onReady={() => {
            window.__PINE_RENDER_READY__ = true
          }}
        />
      </Suspense>
    </div>
  )
}
