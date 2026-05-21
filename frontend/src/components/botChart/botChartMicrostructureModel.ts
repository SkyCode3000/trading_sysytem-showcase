import type { SymbolMarketStat } from '../../lib/api'

export type BotMicrostructureTone = 'neutral' | 'bid' | 'ask' | 'warning' | 'muted'

export type BotMicrostructureItem = {
  key: 'bid' | 'ask' | 'spread' | 'liquidity' | 'tick'
  label: string
  value: string
  tone: BotMicrostructureTone
  title: string
}

const priceFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 8,
})

const compactFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 2,
  notation: 'compact',
})

const finiteNumber = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const formatPrice = (value: number | null) => {
  if (value === null) return '--'
  return priceFormatter.format(value)
}

const formatPercent = (value: number | null) => {
  if (value === null) return '--'
  const digits = Math.abs(value) >= 1 ? 2 : 3
  return `${value.toFixed(digits)}%`
}

const formatLiquidity = (value: number | null) => {
  if (value === null) return '--'
  return compactFormatter.format(value)
}

const computeSpreadPercent = (
  bid: number | null,
  ask: number | null,
  fallbackMid: number | null,
) => {
  if (bid === null || ask === null || ask < bid) return null
  const mid = bid > 0 && ask > 0 ? (bid + ask) / 2 : fallbackMid
  if (mid === null || mid <= 0) return null
  return ((ask - bid) / mid) * 100
}

export const buildBotMicrostructureItems = (
  marketStat: SymbolMarketStat | null,
  lastPrice?: number | null,
): BotMicrostructureItem[] => {
  const bid = finiteNumber(marketStat?.bid_price)
  const ask = finiteNumber(marketStat?.ask_price)
  const last = finiteNumber(marketStat?.last_price) ?? finiteNumber(lastPrice)
  const spread = finiteNumber(marketStat?.spread_percent) ?? computeSpreadPercent(bid, ask, last)
  const liquidity = finiteNumber(marketStat?.quote_volume)
  const tick = finiteNumber(marketStat?.tick_size)

  return [
    {
      key: 'bid',
      label: 'Bid',
      value: formatPrice(bid),
      tone: bid === null ? 'muted' : 'bid',
      title: 'Best bid',
    },
    {
      key: 'ask',
      label: 'Ask',
      value: formatPrice(ask),
      tone: ask === null ? 'muted' : 'ask',
      title: 'Best ask',
    },
    {
      key: 'spread',
      label: 'Spr',
      value: formatPercent(spread),
      tone: spread === null ? 'muted' : spread > 0.25 ? 'warning' : 'neutral',
      title: 'Bid/ask spread',
    },
    {
      key: 'liquidity',
      label: 'Liq',
      value: formatLiquidity(liquidity),
      tone: liquidity === null ? 'muted' : 'neutral',
      title: 'Quote-volume liquidity proxy',
    },
    {
      key: 'tick',
      label: 'Tick',
      value: formatPrice(tick),
      tone: tick === null ? 'muted' : 'neutral',
      title: 'Minimum price increment',
    },
  ]
}
