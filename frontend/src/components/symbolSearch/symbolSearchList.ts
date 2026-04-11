import type { SymbolMarketStat } from '../../lib/api'
import {
  QUOTE_ORDER,
  SYMBOL_ROW_HEIGHT,
  SYMBOL_ROW_OVERSCAN,
  buildSearchScore,
  compareNullableNumbers,
} from './symbolSearchHelpers'
import type { SortMode, SymbolMeta } from './symbolSearchTypes'

export type SymbolSearchItem = {
  meta: SymbolMeta
  score: number
  stats: SymbolMarketStat | null
}

export type SymbolQuoteOption = {
  quote: string
  count: number
  rank: number
}

type BuildSymbolSearchItemsArgs = {
  symbolMetas: SymbolMeta[]
  normalizedQuery: string
  statsBySymbol: Map<string, SymbolMarketStat>
  minQuoteVolumeMillions: number
  minVolatility: number
  maxSpreadPercent: number
}

export const buildSymbolSearchItems = ({
  symbolMetas,
  normalizedQuery,
  statsBySymbol,
  minQuoteVolumeMillions,
  minVolatility,
  maxSpreadPercent,
}: BuildSymbolSearchItemsArgs): SymbolSearchItem[] =>
  symbolMetas
    .map((meta) => {
      const score = normalizedQuery ? buildSearchScore(meta, normalizedQuery) : 0
      return { meta, score, stats: statsBySymbol.get(meta.symbol) ?? null }
    })
    .filter((item) => {
      if (normalizedQuery && item.score < 0) return false
      if (minQuoteVolumeMillions > 0) {
        const quoteVolume = item.stats?.quote_volume ?? null
        if (quoteVolume === null || quoteVolume < minQuoteVolumeMillions * 1_000_000) return false
      }
      if (minVolatility > 0) {
        const volatility = item.stats?.volatility_percent ?? null
        if (volatility === null || volatility < minVolatility) return false
      }
      if (maxSpreadPercent > 0) {
        const spread = item.stats?.spread_percent ?? null
        if (spread !== null && spread > maxSpreadPercent) return false
      }
      return true
    })

export const buildSymbolQuoteOptions = (items: SymbolSearchItem[]): SymbolQuoteOption[] => {
  const counts = new Map<string, number>()
  items.forEach(({ meta }) => {
    counts.set(meta.quote, (counts.get(meta.quote) ?? 0) + 1)
  })

  const quotes = Array.from(counts.entries())
    .map(([quote, count]) => ({
      quote,
      count,
      rank: QUOTE_ORDER.get(quote) ?? Number.MAX_SAFE_INTEGER,
    }))
    .sort((left, right) => {
      if (left.rank !== right.rank) return left.rank - right.rank
      return left.quote.localeCompare(right.quote)
    })

  return [{ quote: 'ALL', count: items.length, rank: -1 }, ...quotes]
}

type BuildVisibleSymbolItemsArgs = {
  items: SymbolSearchItem[]
  activeQuote: string
  selectedSet: Set<string>
  activeSymbol?: string
  isMulti: boolean
  normalizedQuery: string
  sortMode: SortMode
  recentOrder: Map<string, number>
}

const isSelectedItem = (
  item: SymbolSearchItem,
  selectedSet: Set<string>,
  activeSymbol: string | undefined,
  isMulti: boolean,
) => (isMulti ? selectedSet.has(item.meta.symbol) : item.meta.symbol === activeSymbol)

export const buildVisibleSymbolItems = ({
  items,
  activeQuote,
  selectedSet,
  activeSymbol,
  isMulti,
  normalizedQuery,
  sortMode,
  recentOrder,
}: BuildVisibleSymbolItemsArgs): SymbolSearchItem[] => {
  const filtered = items.filter(({ meta }) =>
    activeQuote === 'ALL' ? true : meta.quote === activeQuote,
  )

  return filtered
    .slice()
    .sort((left, right) => {
      const leftSelected = isSelectedItem(left, selectedSet, activeSymbol, isMulti)
      const rightSelected = isSelectedItem(right, selectedSet, activeSymbol, isMulti)
      if (leftSelected !== rightSelected) return leftSelected ? -1 : 1

      if (normalizedQuery && left.score !== right.score) {
        return right.score - left.score
      }

      if (sortMode === 'recent') {
        const leftRecentRank = recentOrder.get(left.meta.symbol) ?? Number.MAX_SAFE_INTEGER
        const rightRecentRank = recentOrder.get(right.meta.symbol) ?? Number.MAX_SAFE_INTEGER
        if (leftRecentRank !== rightRecentRank) return leftRecentRank - rightRecentRank
      }

      if (sortMode === 'volume' || sortMode === 'volume_asc') {
        const volumeComparison = compareNullableNumbers(
          left.stats?.quote_volume,
          right.stats?.quote_volume,
          sortMode === 'volume' ? 'desc' : 'asc',
        )
        if (volumeComparison !== 0) return volumeComparison
      }

      if (sortMode === 'volatility' || sortMode === 'volatility_asc') {
        const volatilityComparison = compareNullableNumbers(
          left.stats?.volatility_percent,
          right.stats?.volatility_percent,
          sortMode === 'volatility' ? 'desc' : 'asc',
        )
        if (volatilityComparison !== 0) return volatilityComparison
      }

      if (sortMode === 'change_desc') {
        const changeComparison = compareNullableNumbers(
          left.stats?.price_change_percent,
          right.stats?.price_change_percent,
        )
        if (changeComparison !== 0) return changeComparison
      }

      if (sortMode === 'change_asc') {
        const changeComparison = compareNullableNumbers(
          left.stats?.price_change_percent,
          right.stats?.price_change_percent,
          'asc',
        )
        if (changeComparison !== 0) return changeComparison
      }

      if (sortMode === 'spread_asc' || sortMode === 'spread_desc') {
        const spreadComparison = compareNullableNumbers(
          left.stats?.spread_percent,
          right.stats?.spread_percent,
          sortMode === 'spread_asc' ? 'asc' : 'desc',
        )
        if (spreadComparison !== 0) return spreadComparison
      }

      if (sortMode === 'last_desc' || sortMode === 'last_asc') {
        const lastComparison = compareNullableNumbers(
          left.stats?.last_price,
          right.stats?.last_price,
          sortMode === 'last_desc' ? 'desc' : 'asc',
        )
        if (lastComparison !== 0) return lastComparison
      }

      if (sortMode === 'tick_desc' || sortMode === 'tick_asc') {
        const tickComparison = compareNullableNumbers(
          left.stats?.tick_size,
          right.stats?.tick_size,
          sortMode === 'tick_desc' ? 'desc' : 'asc',
        )
        if (tickComparison !== 0) return tickComparison
      }

      if (sortMode === 'min_notional_desc' || sortMode === 'min_notional_asc') {
        const minNotionalComparison = compareNullableNumbers(
          left.stats?.min_notional,
          right.stats?.min_notional,
          sortMode === 'min_notional_desc' ? 'desc' : 'asc',
        )
        if (minNotionalComparison !== 0) return minNotionalComparison
      }

      if (sortMode === 'alphabetical' || sortMode === 'alphabetical_desc') {
        const symbolComparison = left.meta.symbol.localeCompare(right.meta.symbol)
        if (symbolComparison !== 0) {
          return sortMode === 'alphabetical' ? symbolComparison : -symbolComparison
        }
      }

      if (!normalizedQuery) {
        const leftRecentRank = recentOrder.get(left.meta.symbol) ?? Number.MAX_SAFE_INTEGER
        const rightRecentRank = recentOrder.get(right.meta.symbol) ?? Number.MAX_SAFE_INTEGER
        if (leftRecentRank !== rightRecentRank) return leftRecentRank - rightRecentRank
      }

      if (left.meta.quoteRank !== right.meta.quoteRank) return left.meta.quoteRank - right.meta.quoteRank
      if (left.meta.base !== right.meta.base) return left.meta.base.localeCompare(right.meta.base)
      return left.meta.symbol.localeCompare(right.meta.symbol)
    })
}

export const buildRecentSymbolItems = (
  recentSymbols: string[],
  symbolMetas: SymbolMeta[],
) =>
  recentSymbols
    .map((symbol) => symbolMetas.find((meta) => meta.symbol === symbol))
    .filter((item): item is SymbolMeta => Boolean(item))

type BuildVirtualSymbolWindowArgs = {
  items: SymbolSearchItem[]
  scrollTop: number
  viewportHeight: number
}

export const buildVirtualSymbolWindow = ({
  items,
  scrollTop,
  viewportHeight,
}: BuildVirtualSymbolWindowArgs) => {
  const visibleCount = viewportHeight > 0 ? Math.ceil(viewportHeight / SYMBOL_ROW_HEIGHT) : 8
  const startIndex = Math.max(0, Math.floor(scrollTop / SYMBOL_ROW_HEIGHT) - SYMBOL_ROW_OVERSCAN)
  const endIndex = Math.min(
    items.length,
    startIndex + visibleCount + SYMBOL_ROW_OVERSCAN * 2,
  )
  return {
    items: items.slice(startIndex, endIndex),
    startIndex,
    endIndex,
    paddingTop: startIndex * SYMBOL_ROW_HEIGHT,
    paddingBottom: Math.max(0, (items.length - endIndex) * SYMBOL_ROW_HEIGHT),
  }
}
