import { createSeriesMarkers, type SeriesMarker, type Time } from 'lightweight-charts'
import { TV_THEME } from '../../chart/theme'
import type { BotChartOrderLevel, BotChartTradeMarker } from './types'
import type { ChartStructure } from './structure'
import { findBarIndexByTime } from './plotSeriesTrades'
import { toTimestamp } from './helpers'
import type { ChartRenderContext } from './renderTypes'
import { BotOrderLevelsPrimitive, botOrderLevelColor } from './botOrderLevels'

const LIVE_BUY = '#38BDF8'
const LIVE_SELL = '#F59E0B'
const BOT_MARKER_TEXT_LIMIT = 48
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

  const levels = (botOrderLevels ?? []).filter((level) => Number.isFinite(level.price) && level.price > 0)
  if (levels.length === 0) {
    if (structure.botOrderLevelsPrimitive) {
      structure.candleSeries.detachPrimitive(structure.botOrderLevelsPrimitive)
      structure.botOrderLevelsPrimitive = null
    }
    structure.botOrderLevelsSourceKey = key
    return
  }

  if (structure.botOrderLevelsPrimitive) {
    structure.botOrderLevelsPrimitive.setLevels(levels, formatPrice)
  } else {
    structure.botOrderLevelsPrimitive = new BotOrderLevelsPrimitive()
    structure.candleSeries.attachPrimitive(structure.botOrderLevelsPrimitive)
    structure.botOrderLevelsPrimitive.setLevels(levels, formatPrice)
  }

  for (const level of levels) {
    if (!Number.isFinite(level.price) || level.price <= 0) continue
    const stateStyle = level.modifyState ? MODIFY_STATE_STYLE[level.modifyState] : null
    const color = stateStyle?.color ?? botOrderLevelColor(level) ?? TV_THEME.textStrong
    const label = `${level.label}${stateStyle ? ` ${stateStyle.suffix}` : ''}`
    const line = structure.candleSeries.createPriceLine({
      price: level.price,
      color,
      lineWidth: stateStyle?.lineWidth ?? 1,
      lineStyle: stateStyle?.lineStyle ?? 2,
      lineVisible: false,
      axisLabelVisible: true,
      axisLabelColor: color,
      axisLabelTextColor: '#F8FAFC',
      title: label,
    })
    structure.botOrderPriceLines.push({ series: structure.candleSeries, line, levelId: level.id })
  }

  structure.botOrderLevelsSourceKey = key
}
