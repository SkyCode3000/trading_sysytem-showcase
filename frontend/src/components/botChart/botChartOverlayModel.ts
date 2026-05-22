import type { BotFillRecord, BotOrderRecord } from '../../lib/api'
import type { OhlcvBar } from '../../store/appStore'
import type { BotChartOrderLevel, BotChartTradeMarker } from '../chartCanvas/types'
import { findBarIndexByTime } from '../chartCanvas/plotSeriesTrades'

const activeStatuses = new Set(['new', 'partiallyfilled'])

const normalizeStatus = (status?: string | null) =>
  (status ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

export type BotOrderLevelEditState = 'pending' | 'accepted' | 'rejected'

const normalizeSide = (side?: string | null): 'buy' | 'sell' | 'unknown' => {
  const normalized = (side ?? '').toLowerCase()
  if (normalized === 'buy') return 'buy'
  if (normalized === 'sell') return 'sell'
  return 'unknown'
}

const isClosingSide = (positionQty: number | null | undefined, side: 'buy' | 'sell' | 'unknown') => {
  if (!positionQty || Math.abs(positionQty) < 1e-12) return false
  return (positionQty > 0 && side === 'sell') || (positionQty < 0 && side === 'buy')
}

const levelLabel = (role: BotChartOrderLevel['role'], orderType: string) => {
  if (role === 'stop_loss') return 'SL'
  if (role === 'take_profit') return 'TP'
  if (role === 'stop') return 'Stop'
  if (role === 'entry') return 'Entry'
  if (role === 'target') return 'Target'
  return orderType.toUpperCase()
}

const levelRole = (
  order: BotOrderRecord,
  valueKind: BotChartOrderLevel['valueKind'],
  positionQty: number | null | undefined,
): BotChartOrderLevel['role'] => {
  const side = normalizeSide(order.side)
  const closing = isClosingSide(positionQty, side)
  const orderType = order.order_type.toLowerCase()
  if (valueKind === 'stop_price' || orderType === 'stop') {
    return closing ? 'stop_loss' : 'stop'
  }
  if (orderType.includes('limit')) {
    return closing ? 'take_profit' : 'entry'
  }
  return closing ? 'target' : 'entry'
}

export const alignBotBoundaryTime = (bars: OhlcvBar[], boundaryTime?: number | null) => {
  if (!boundaryTime || bars.length === 0) return null
  if (boundaryTime <= bars[0].time) return bars[0].time
  const index = findBarIndexByTime(bars, boundaryTime, { clampAfterLast: true })
  return index === null ? null : bars[index].time
}

export const filterBacktestTradesBeforeBoundary = <
  TTrade extends { entryTime: number; exitTime: number },
>(
  trades: TTrade[],
  boundaryTime?: number | null,
) => {
  if (!boundaryTime) return trades
  return trades.filter((trade) => {
    const entryTime = Number(trade.entryTime)
    const exitTime = Number(trade.exitTime)
    const latestTradeTime = Math.max(
      Number.isFinite(entryTime) ? entryTime : Number.NEGATIVE_INFINITY,
      Number.isFinite(exitTime) ? exitTime : Number.NEGATIVE_INFINITY,
    )
    return latestTradeTime < boundaryTime
  })
}

export const buildBotTradeMarkers = (
  fills: BotFillRecord[],
  orders: BotOrderRecord[],
): BotChartTradeMarker[] => {
  const orderSideById = new Map(
    orders
      .filter((order) => order.order_id)
      .map((order) => [order.order_id as string, normalizeSide(order.side)]),
  )
  return fills
    .slice()
    .sort((a, b) => a.timestamp - b.timestamp)
    .map((fill) => {
      const side = fill.order_id ? orderSideById.get(fill.order_id) ?? 'unknown' : 'unknown'
      const label =
        side === 'unknown'
          ? 'BOT FILL'
          : side === 'sell' ? 'BOT SELL' : 'BOT BUY'
      return {
        id: fill.id,
        time: fill.timestamp,
        price: fill.price,
        side,
        qty: fill.qty,
        label,
      }
    })
}

export const buildBotOrderLevels = (
  orders: BotOrderRecord[],
  positionQty: number | null | undefined,
  levelEditStates?: Record<string, BotOrderLevelEditState> | null,
): BotChartOrderLevel[] => {
  const levels: BotChartOrderLevel[] = []
  for (const order of orders) {
    const status = normalizeStatus(order.status)
    if (!activeStatuses.has(status) || !order.order_id) continue
    const side = normalizeSide(order.side)
    const orderType = order.order_type.toLowerCase()
    const editable = true

    const pushLevel = (
      valueKind: BotChartOrderLevel['valueKind'],
      price: number | null | undefined,
    ) => {
      if (!Number.isFinite(price) || !price || price <= 0) return
      const role = levelRole(order, valueKind, positionQty)
      const id = `${order.order_id}:${valueKind}`
      const modifyState = levelEditStates?.[id]
      levels.push({
        id,
        orderId: order.order_id as string,
        valueKind,
        price,
        side,
        orderType,
        status,
        role,
        label: levelLabel(role, orderType),
        editable,
        pending: modifyState === 'pending',
        modifyState,
      })
    }

    pushLevel('price', order.price)
    if (orderType === 'stop' && !order.stop_price) {
      pushLevel('stop_price', order.price)
    } else {
      pushLevel('stop_price', order.stop_price)
    }
  }
  return levels
}
