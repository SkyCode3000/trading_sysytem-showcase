import type { Syminfo } from './runtimeTypes'

export interface SymbolsResponse {
  symbols: string[]
}

export interface SymbolMarketStat {
  symbol: string
  open_price?: number | null
  high_price?: number | null
  low_price?: number | null
  last_price?: number | null
  price_change_percent?: number | null
  quote_volume?: number | null
  volatility_percent?: number | null
  bid_price?: number | null
  ask_price?: number | null
  spread_percent?: number | null
  tick_size?: number | null
  min_notional?: number | null
}

export interface SymbolMarketStatsResponse {
  stats: SymbolMarketStat[]
}

export interface TimeframesResponse {
  timeframes: string[]
}

export interface DataResponse {
  symbol: string
  timeframe: string
  bars: BarData[]
  syminfo?: Syminfo
}

export interface BarData {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface MarketTick {
  time: number
  price: number
  volume: number
}
