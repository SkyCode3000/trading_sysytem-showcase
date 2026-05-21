import { createSeriesMarkers, type SeriesMarker, type Time } from 'lightweight-charts'
import { TV_THEME } from '../../chart/theme'
import type { BotChartOrderLevel, BotChartTradeMarker } from './types'
import type { ChartStructure } from './structure'
import { findBarIndexByTime } from './plotSeriesTrades'
import { toTimestamp } from './helpers'
import type { ChartRenderContext } from './renderTypes'

const LIVE_BUY = '#38BDF8'
const LIVE_SELL = '#F59E0B'
const LEVEL_COLORS: Record<BotChartOrderLevel['role'], string> = {
  entry: '#60A5FA',
  limit: '#60A5FA',
  stop: '#F59E0B',
  stop_loss: '#FB7185',
  take_profit: '#34D399',
  target: '#34D399',
}

const sourceKey = (items: readonly unknown[] | undefined) =>
  JSON.stringify(items ?? [])

const formatNumber = (value: number) => {
  if (!Number.isFinite(value)) return String(value)
  return value.toFixed(8).replace(/0+$/, '').replace(/\.$/, '')
}

type RenderBotTradeMarkersOptions = {
  bars: ChartRenderContext['bars']
  botTradeMarkers?: BotChartTradeMarker[]
  structure: ChartStructure
}

export const renderBotTradeMarkers = ({
  bars,
  botTradeMarkers,
  structure,
}: RenderBotTradeMarkersOptions) => {
  const key = sourceKey(botTradeMarkers)
  if (structure.botTradeMarkersSourceKey === key) return

  const markers: SeriesMarker<Time>[] = []
  for (const marker of botTradeMarkers ?? []) {
    const index = findBarIndexByTime(bars, marker.time)
    if (index === null) continue
    const isSell = marker.side === 'sell'
    const isUnknown = marker.side === 'unknown'
    markers.push({
      time: toTimestamp(bars[index].time),
      position: isSell ? 'aboveBar' : 'belowBar',
      color: isUnknown ? TV_THEME.textStrong : isSell ? LIVE_SELL : LIVE_BUY,
      shape: isUnknown ? 'circle' : isSell ? 'arrowDown' : 'arrowUp',
      text:
        marker.label ??
        `${isUnknown ? 'BOT FILL' : isSell ? 'BOT SELL' : 'BOT BUY'} ${formatNumber(marker.price)}`,
    })
  }

  if (markers.length > 0) {
    if (structure.botTradeMarkersPrimitive) {
      structure.botTradeMarkersPrimitive.setMarkers(markers)
    } else {
      structure.botTradeMarkersPrimitive = createSeriesMarkers(structure.candleSeries, markers)
    }
  } else if (structure.botTradeMarkersPrimitive) {
    structure.botTradeMarkersPrimitive.detach()
    structure.botTradeMarkersPrimitive = null
  }
  structure.botTradeMarkersSourceKey = key
}

type RenderBotOrderLevelsOptions = {
  botOrderLevels?: BotChartOrderLevel[]
  formatPrice?: ChartRenderContext['formatPrice']
  structure: ChartStructure
}

export const renderBotOrderLevels = ({
  botOrderLevels,
  formatPrice,
  structure,
}: RenderBotOrderLevelsOptions) => {
  const key = sourceKey(botOrderLevels)
  if (structure.botOrderLevelsSourceKey === key) return

  structure.botOrderPriceLines.forEach(({ series, line }) => {
    series.removePriceLine(line)
  })
  structure.botOrderPriceLines = []

  for (const level of botOrderLevels ?? []) {
    if (!Number.isFinite(level.price) || level.price <= 0) continue
    const color = LEVEL_COLORS[level.role] ?? TV_THEME.textStrong
    const label = `${level.label} ${formatPrice ? formatPrice(level.price) : formatNumber(level.price)}`
    const line = structure.candleSeries.createPriceLine({
      price: level.price,
      color,
      lineWidth: level.pending ? 3 : 2,
      lineStyle: level.pending ? 1 : 2,
      axisLabelVisible: true,
      title: label,
    })
    structure.botOrderPriceLines.push({ series: structure.candleSeries, line })
  }

  structure.botOrderLevelsSourceKey = key
}
