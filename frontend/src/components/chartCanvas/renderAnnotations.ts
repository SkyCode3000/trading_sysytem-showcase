import { createSeriesMarkers } from 'lightweight-charts'
import { TV_THEME } from '../../chart/theme'
import { colorFromRgba, toLineWidth, toTimestamp } from './helpers'
import { PlotMarkersPrimitive } from './markers'
import { recordChartPerf } from './perf'
import { buildTradeMarkers, resolveLineStyle, type TradeMarkerBarIndexContext } from './plotSeries'
import { resolveStrategyXRayHighlightIndex } from '../../lib/chartFocus'
import { isPlotPaneDisplayEnabled } from './renderPlotContext'
import type { ChartRenderContext } from './renderTypes'
import type { AnySeriesApi } from './seriesTypes'
import type { ChartStructure } from './structure'

type RenderHorizontalLinesOptions = {
  hlineSeries: AnySeriesApi
  lineObjectsVisible: boolean
  safeResult: ChartRenderContext['safeResult']
  showPriceScaleLabels: boolean
  structure: ChartStructure
}

export const renderHorizontalLines = ({
  hlineSeries,
  lineObjectsVisible,
  safeResult,
  showPriceScaleLabels,
  structure,
}: RenderHorizontalLinesOptions) => {
  if (
    structure.hlineSource === safeResult.hlines &&
    structure.hlineSeries === hlineSeries &&
    structure.hlineVisible === lineObjectsVisible &&
    structure.hlineShowLabels === showPriceScaleLabels
  ) {
    return
  }

  const t0 =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0
  structure.hlinePriceLines.forEach(({ series, line }) => {
    series.removePriceLine(line)
  })
  structure.hlinePriceLines = []

  if (lineObjectsVisible) {
    safeResult.hlines.forEach((hline) => {
      if (!isPlotPaneDisplayEnabled(hline.display)) return
      const line = hlineSeries.createPriceLine({
        price: hline.price,
        color: colorFromRgba(hline.color) ?? TV_THEME.text,
        lineWidth: toLineWidth(hline.linewidth),
        lineStyle: resolveLineStyle(hline.linestyle),
        axisLabelVisible: showPriceScaleLabels,
        title: showPriceScaleLabels ? hline.title : '',
      })
      structure.hlinePriceLines.push({ series: hlineSeries, line })
    })
  }

  structure.hlineSource = safeResult.hlines
  structure.hlineSeries = hlineSeries
  structure.hlineVisible = lineObjectsVisible
  structure.hlineShowLabels = showPriceScaleLabels
  if (t0 > 0) recordChartPerf('render_hlines_ms', performance.now() - t0)
}

type RenderTradeMarkersOptions = {
  barIndexOffset?: number
  bars: ChartRenderContext['bars']
  resultBarIndexContext?: ChartRenderContext['resultBarIndexContext']
  safeResult: ChartRenderContext['safeResult']
  showQuantity: boolean
  showTrades: boolean
  structure: ChartStructure
}

export const canReuseTradeMarkers = (
  structure: ChartStructure,
  trades: ChartRenderContext['safeResult']['trades'],
  bars: ChartRenderContext['bars'],
  barIndexOffset: number,
  resultBarIndexContext: TradeMarkerBarIndexContext,
  showTrades: boolean,
  showQuantity: boolean
): boolean =>
  structure.tradeMarkersSource === trades &&
  structure.tradeMarkersBarsSource === bars &&
  structure.tradeMarkersBarIndexOffset === barIndexOffset &&
  structure.tradeMarkersResultBarIndexOffset === (resultBarIndexContext?.sourceBarIndexOffset ?? null) &&
  structure.tradeMarkersResultBarsContextLength === (resultBarIndexContext?.barsContextLength ?? null) &&
  structure.tradeMarkersVisible === showTrades &&
  structure.tradeMarkersShowQuantity === showQuantity

export const renderTradeMarkers = ({
  barIndexOffset,
  bars,
  resultBarIndexContext,
  safeResult,
  showQuantity,
  showTrades,
  structure,
}: RenderTradeMarkersOptions) => {
  const normalizedBarIndexOffset = barIndexOffset ?? 0
  if (
    canReuseTradeMarkers(
      structure,
      safeResult.trades,
      bars,
      normalizedBarIndexOffset,
      resultBarIndexContext ?? null,
      showTrades,
      showQuantity
    )
  ) {
    return
  }

  const t0 =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0
  const detachTradeMarkers = () => {
    if (structure.tradeMarkersPrimitive) {
      structure.candleSeries.detachPrimitive(structure.tradeMarkersPrimitive)
      structure.tradeMarkersPrimitive = null
    }
  }

  if (!showTrades) {
    detachTradeMarkers()
  } else {
    const markers = buildTradeMarkers(
      bars,
      safeResult.trades,
      normalizedBarIndexOffset,
      {
        includeQuantity: showQuantity,
        resultBarIndexContext: resultBarIndexContext ?? null,
      }
    )
    if (markers.length > 0) {
      if (structure.tradeMarkersPrimitive) {
        structure.tradeMarkersPrimitive.setMarkers(markers)
      } else {
        const primitive = new PlotMarkersPrimitive(markers)
        structure.candleSeries.attachPrimitive(primitive)
        structure.tradeMarkersPrimitive = primitive
      }
    } else {
      detachTradeMarkers()
    }
  }

  structure.tradeMarkersSource = safeResult.trades
  structure.tradeMarkersBarsSource = bars
  structure.tradeMarkersBarIndexOffset = normalizedBarIndexOffset
  structure.tradeMarkersResultBarIndexOffset = resultBarIndexContext?.sourceBarIndexOffset ?? null
  structure.tradeMarkersResultBarsContextLength = resultBarIndexContext?.barsContextLength ?? null
  structure.tradeMarkersVisible = showTrades
  structure.tradeMarkersShowQuantity = showQuantity
  if (t0 > 0) recordChartPerf('render_trade_markers_ms', performance.now() - t0)
}

const xRayToneColor = (tone: string) => {
  if (tone === 'good') return TV_THEME.up
  if (tone === 'danger') return TV_THEME.down
  if (tone === 'warning') return '#e4b045'
  return TV_THEME.textStrong
}

type RenderStrategyXRayMarkersOptions = {
  bars: ChartRenderContext['bars']
  resultBarIndexContext?: ChartRenderContext['resultBarIndexContext']
  strategyXRay?: ChartRenderContext['strategyXRay']
  structure: ChartStructure
}

export const renderStrategyXRayMarkers = ({
  bars,
  resultBarIndexContext,
  strategyXRay,
  structure,
}: RenderStrategyXRayMarkersOptions) => {
  const sourceKey = strategyXRay
    ? [
        strategyXRay.id,
        strategyXRay.symbol,
        strategyXRay.timeframe,
        strategyXRay.highlights.map((highlight) => (
          `${highlight.id}:${highlight.tone}:${highlight.label}:${highlight.time ?? ''}:${highlight.barIndex ?? ''}:${highlight.absoluteBarIndex ?? ''}`
        )).join('|'),
      ].join(';')
    : null

  if (structure.xRayMarkersSourceKey === sourceKey) return

  const t0 =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0

  if (!strategyXRay) {
    if (structure.xRayMarkersPrimitive) {
      structure.xRayMarkersPrimitive.detach()
      structure.xRayMarkersPrimitive = null
    }
    structure.xRayMarkersSourceKey = null
    return
  }

  const markers = strategyXRay.highlights
    .map((highlight) => {
      const barIndex = resolveStrategyXRayHighlightIndex(bars, resultBarIndexContext ?? null, highlight)
      if (barIndex === null) return null
      return {
        time: toTimestamp(bars[barIndex].time),
        position: 'aboveBar' as const,
        color: xRayToneColor(highlight.tone),
        shape: 'circle' as const,
        text: `AI ${highlight.label}`,
      }
    })
    .filter((marker): marker is NonNullable<typeof marker> => Boolean(marker))

  if (markers.length > 0) {
    if (structure.xRayMarkersPrimitive) {
      structure.xRayMarkersPrimitive.setMarkers(markers)
    } else {
      structure.xRayMarkersPrimitive = createSeriesMarkers(structure.candleSeries, markers)
    }
  } else if (structure.xRayMarkersPrimitive) {
    structure.xRayMarkersPrimitive.detach()
    structure.xRayMarkersPrimitive = null
  }

  structure.xRayMarkersSourceKey = sourceKey
  if (t0 > 0) recordChartPerf('render_xray_markers_ms', performance.now() - t0)
}
