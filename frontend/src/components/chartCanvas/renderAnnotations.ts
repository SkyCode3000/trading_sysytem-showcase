import { createSeriesMarkers } from 'lightweight-charts'
import { TV_THEME } from '../../chart/theme'
import { colorFromRgba, toLineWidth } from './helpers'
import { recordChartPerf } from './perf'
import { buildTradeMarkers, resolveLineStyle } from './plotSeries'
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
  structure.hlineVisible = lineObjectsVisible
  structure.hlineShowLabels = showPriceScaleLabels
  if (t0 > 0) recordChartPerf('render_hlines_ms', performance.now() - t0)
}

type RenderTradeMarkersOptions = {
  barIndexOffset?: number
  bars: ChartRenderContext['bars']
  formatPrice?: ChartRenderContext['formatPrice']
  safeResult: ChartRenderContext['safeResult']
  showQuantity: boolean
  showTrades: boolean
  structure: ChartStructure
}

export const renderTradeMarkers = ({
  barIndexOffset,
  bars,
  formatPrice,
  safeResult,
  showQuantity,
  showTrades,
  structure,
}: RenderTradeMarkersOptions) => {
  if (
    structure.tradeMarkersSource === safeResult.trades &&
    structure.tradeMarkersVisible === showTrades &&
    structure.tradeMarkersShowQuantity === showQuantity
  ) {
    return
  }

  const t0 =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0
  if (!showTrades) {
    if (structure.tradeMarkersPrimitive) {
      structure.tradeMarkersPrimitive.detach()
      structure.tradeMarkersPrimitive = null
    }
  } else {
    const markers = buildTradeMarkers(bars, safeResult.trades, barIndexOffset, formatPrice, {
      includeQuantity: showQuantity,
    })
    if (markers.length > 0) {
      if (structure.tradeMarkersPrimitive) {
        structure.tradeMarkersPrimitive.setMarkers(markers)
      } else {
        structure.tradeMarkersPrimitive = createSeriesMarkers(structure.candleSeries, markers)
      }
    } else if (structure.tradeMarkersPrimitive) {
      structure.tradeMarkersPrimitive.detach()
      structure.tradeMarkersPrimitive = null
    }
  }

  structure.tradeMarkersSource = safeResult.trades
  structure.tradeMarkersVisible = showTrades
  structure.tradeMarkersShowQuantity = showQuantity
  if (t0 > 0) recordChartPerf('render_trade_markers_ms', performance.now() - t0)
}
