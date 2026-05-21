import type { Trade } from './appStore.types'

type StrategyTradeLike = {
  entry_bar?: unknown
  entry_time?: unknown
  entry_price?: unknown
  entry_equity?: unknown
  exit_bar?: unknown
  exit_time?: unknown
  exit_price?: unknown
  qty?: unknown
  direction?: unknown
  pnl?: unknown
  commission?: unknown
  entry_id?: unknown
  exit_id?: unknown
  entry_comment?: unknown
  exit_comment?: unknown
  max_drawdown?: unknown
  max_drawdown_percent?: unknown
  max_runup?: unknown
  max_runup_percent?: unknown
}

export const asFiniteNumber = (value: unknown): number | null => {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

const tradeDirection = (trade: StrategyTradeLike, fallback = 'Long'): string =>
  typeof trade.direction === 'string' && trade.direction.length > 0
    ? trade.direction
    : String(trade.direction ?? fallback)

const tradeEntryId = (
  trade: StrategyTradeLike,
  entryBar: number,
  direction: string,
  exitBar?: number | null
): string =>
  typeof trade.entry_id === 'string' && trade.entry_id.length > 0
    ? trade.entry_id
    : `${Math.round(entryBar)}:${exitBar === null ? 'open' : Math.round(exitBar ?? entryBar)}:${direction}`

const nonEmptyString = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null

const mapClosedStrategyTrade = (raw: unknown): Trade | null => {
  const trade = raw as StrategyTradeLike
  const entryBar = asFiniteNumber(trade.entry_bar)
  const exitBar = asFiniteNumber(trade.exit_bar)
  const entryPrice = asFiniteNumber(trade.entry_price)
  const exitPrice = asFiniteNumber(trade.exit_price)
  if (entryBar === null || exitBar === null || entryPrice === null || exitPrice === null) {
    return null
  }

  const direction = tradeDirection(trade)
  const entryId = tradeEntryId(trade, entryBar, direction, exitBar)

  return {
    entryBar: Math.round(entryBar),
    entryTime: asFiniteNumber(trade.entry_time) ?? Number.NaN,
    entryPrice,
    entryEquity: asFiniteNumber(trade.entry_equity) ?? 0,
    exitBar: Math.round(exitBar),
    exitTime: asFiniteNumber(trade.exit_time) ?? Number.NaN,
    exitPrice,
    qty: asFiniteNumber(trade.qty) ?? 0,
    direction,
    pnl: asFiniteNumber(trade.pnl) ?? 0,
    commission: asFiniteNumber(trade.commission) ?? 0,
    entryId,
    exitId: nonEmptyString(trade.exit_id),
    entryComment: nonEmptyString(trade.entry_comment),
    exitComment: nonEmptyString(trade.exit_comment),
    maxDrawdown: asFiniteNumber(trade.max_drawdown) ?? 0,
    maxDrawdownPercent: asFiniteNumber(trade.max_drawdown_percent) ?? 0,
    maxRunup: asFiniteNumber(trade.max_runup) ?? 0,
    maxRunupPercent: asFiniteNumber(trade.max_runup_percent) ?? 0,
    id: entryId,
  }
}

const mapOpenStrategyTrade = (raw: unknown): Trade | null => {
  const trade = raw as StrategyTradeLike
  const entryBar = asFiniteNumber(trade.entry_bar)
  const entryPrice = asFiniteNumber(trade.entry_price)
  if (entryBar === null || entryPrice === null) return null

  const direction = tradeDirection(trade)
  const entryId = tradeEntryId(trade, entryBar, direction, null)

  return {
    entryBar: Math.round(entryBar),
    entryTime: asFiniteNumber(trade.entry_time) ?? Number.NaN,
    entryPrice,
    entryEquity: asFiniteNumber(trade.entry_equity) ?? 0,
    exitBar: Number.NaN,
    exitTime: Number.NaN,
    exitPrice: Number.NaN,
    qty: asFiniteNumber(trade.qty) ?? 0,
    direction,
    pnl: asFiniteNumber(trade.pnl) ?? 0,
    commission: asFiniteNumber(trade.commission) ?? 0,
    entryId,
    exitId: null,
    entryComment: nonEmptyString(trade.entry_comment),
    exitComment: null,
    maxDrawdown: asFiniteNumber(trade.max_drawdown) ?? 0,
    maxDrawdownPercent: asFiniteNumber(trade.max_drawdown_percent) ?? 0,
    maxRunup: asFiniteNumber(trade.max_runup) ?? 0,
    maxRunupPercent: asFiniteNumber(trade.max_runup_percent) ?? 0,
    id: `${entryId}:open`,
  }
}

export const mapStrategyTrades = (strategyState: unknown): Trade[] | null => {
  if (!strategyState || typeof strategyState !== 'object') return null
  const closedTrades = (strategyState as { trades?: unknown }).trades
  const openTrades = (strategyState as { open_trades?: unknown }).open_trades
  if (!Array.isArray(closedTrades) && !Array.isArray(openTrades)) return null

  return [
    ...(Array.isArray(closedTrades) ? closedTrades.map(mapClosedStrategyTrade) : []),
    ...(Array.isArray(openTrades) ? openTrades.map(mapOpenStrategyTrade) : []),
  ].filter((trade): trade is Trade => Boolean(trade))
}
