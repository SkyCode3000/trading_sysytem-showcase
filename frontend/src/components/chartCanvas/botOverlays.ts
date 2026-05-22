import { createSeriesMarkers, type SeriesMarker, type Time } from 'lightweight-charts'
import { TV_THEME } from '../../chart/theme'
import type { BotChartOrderLevel, BotChartTradeMarker } from './types'
import type { ChartStructure } from './structure'
import { findBarIndexByTime } from './plotSeriesTrades'
import { toTimestamp } from './helpers'
import type { ChartRenderContext } from './renderTypes'

const LIVE_BUY = '#38BDF8'
const LIVE_SELL = '#F59E0B'
const BOT_MARKER_TEXT_LIMIT = 48
const LEVEL_COLORS: Record<BotChartOrderLevel['role'], string> = {
  entry: '#60A5FA',
  limit: '#60A5FA',
  stop: '#F59E0B',
  stop_loss: '#FB7185',
  take_profit: '#34D399',
  target: '#34D399',
}
const MODIFY_STATE_STYLE = {
  pending: { color: '#F59E0B', lineWidth: 3, lineStyle: 1, suffix: 'PENDING' },
  accepted: { color: '#34D399', lineWidth: 3, lineStyle: 0, suffix: 'ACCEPTED' },
  rejected: { color: '#FB7185', lineWidth: 3, lineStyle: 2, suffix: 'REJECTED' },
} as const

const sourceKey = (items: readonly unknown[] | undefined) =>
  JSON.stringify(items ?? [])

const formatNumber = (value: number) => {
  if (!Number.isFinite(value)) return String(value)
  return value.toFixed(8).replace(/0+$/, '').replace(/\.$/, '')
}

const botMarkerText = (
  marker: BotChartTradeMarker,
  dense: boolean,
  isSell: boolean,
  isUnknown: boolean,
) => {
  if (dense) return undefined
  return marker.label ?? `${isUnknown ? 'BOT FILL' : isSell ? 'BOT SELL' : 'BOT BUY'} ${formatNumber(marker.price)}`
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
  const denseMarkers = (botTradeMarkers?.length ?? 0) > BOT_MARKER_TEXT_LIMIT
  const denseBuckets = new Set<string>()
  for (const marker of botTradeMarkers ?? []) {
    const index = findBarIndexByTime(bars, marker.time)
    if (index === null) continue
    const isSell = marker.side === 'sell'
    const isUnknown = marker.side === 'unknown'
    if (denseMarkers) {
      const bucketKey = `${index}:${marker.side}`
      if (denseBuckets.has(bucketKey)) continue
      denseBuckets.add(bucketKey)
    }
    markers.push({
      time: toTimestamp(bars[index].time),
      position: isSell ? 'aboveBar' : 'belowBar',
      color: isUnknown ? TV_THEME.textStrong : isSell ? LIVE_SELL : LIVE_BUY,
      shape: isUnknown ? 'circle' : isSell ? 'arrowDown' : 'arrowUp',
      text: botMarkerText(marker, denseMarkers, isSell, isUnknown),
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
    const stateStyle = level.modifyState ? MODIFY_STATE_STYLE[level.modifyState] : null
    const color = stateStyle?.color ?? LEVEL_COLORS[level.role] ?? TV_THEME.textStrong
    const statusSuffix = stateStyle ? ` - ${stateStyle.suffix}` : ''
    const label = `${level.label} ${formatPrice ? formatPrice(level.price) : formatNumber(level.price)}${statusSuffix}`
    const line = structure.candleSeries.createPriceLine({
      price: level.price,
      color,
      lineWidth: stateStyle?.lineWidth ?? 2,
      lineStyle: stateStyle?.lineStyle ?? 2,
      axisLabelVisible: true,
      title: label,
    })
    structure.botOrderPriceLines.push({ series: structure.candleSeries, line })
  }

  structure.botOrderLevelsSourceKey = key
}
