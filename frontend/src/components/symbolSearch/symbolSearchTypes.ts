import type { SymbolSearchSortMode } from '../../lib/userSettings'

export type SymbolMeta = {
  symbol: string
  base: string
  quote: string
  quoteRank: number
}

export type SortMode = SymbolSearchSortMode

export type SortHeaderKey =
  | 'symbol'
  | 'last'
  | 'change'
  | 'volatility'
  | 'quote_volume'
  | 'spread'
  | 'tick'
  | 'min_notional'

export type SortHeaderState = {
  key: SortHeaderKey | 'recent'
  direction: 'asc' | 'desc'
}
