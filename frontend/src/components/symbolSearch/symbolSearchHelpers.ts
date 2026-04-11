import type { SortHeaderKey, SortHeaderState, SortMode, SymbolMeta } from './symbolSearchTypes'

const RECENT_SYMBOLS_STORAGE_KEY = 'pine_terminal_recent_symbols_v1'
const RECENT_SYMBOLS_LIMIT = 12

const QUOTE_SUFFIXES = [
  'USDT',
  'USDC',
  'FDUSD',
  'BUSD',
  'TUSD',
  'USDP',
  'DAI',
  'BTC',
  'ETH',
  'BNB',
  'EUR',
  'TRY',
  'GBP',
  'AUD',
  'BRL',
  'RUB',
  'UAH',
  'ZAR',
  'BIDR',
  'IDRT',
] as const

export const QUOTE_ORDER = new Map<string, number>(QUOTE_SUFFIXES.map((quote, index) => [quote, index]))

export const rowGridClassMulti =
  'grid-cols-[40px_minmax(0,1.95fr)_110px_98px_106px_114px_88px_84px_92px]'
export const rowGridClassSingle =
  'grid-cols-[minmax(0,2fr)_110px_98px_106px_114px_88px_84px_92px]'

export const SYMBOL_ROW_HEIGHT = 86
export const SYMBOL_ROW_OVERSCAN = 6
export const DEFAULT_ACTIVE_QUOTE = 'ALL'
export const DEFAULT_MIN_QUOTE_VOLUME_MILLIONS = 0
export const DEFAULT_MIN_VOLATILITY = 0
export const DEFAULT_MAX_SPREAD_PERCENT = 0.4
export const DEFAULT_SORT_MODE: SortMode = 'volume'

const resolveQuoteAsset = (symbol: string) => {
  for (const quote of QUOTE_SUFFIXES) {
    if (symbol.endsWith(quote)) return quote
  }
  return 'OTHER'
}

const resolveBaseAsset = (symbol: string, quote: string) =>
  quote === 'OTHER' ? symbol : symbol.slice(0, symbol.length - quote.length)

export const buildSymbolMeta = (symbol: string): SymbolMeta => {
  const quote = resolveQuoteAsset(symbol)
  return {
    symbol,
    base: resolveBaseAsset(symbol, quote),
    quote,
    quoteRank: QUOTE_ORDER.get(quote) ?? Number.MAX_SAFE_INTEGER,
  }
}

export const readRecentSymbols = () => {
  if (typeof window === 'undefined') return [] as string[]
  try {
    const raw = window.localStorage.getItem(RECENT_SYMBOLS_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
  } catch {
    return []
  }
}

const writeRecentSymbols = (symbols: string[]) => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      RECENT_SYMBOLS_STORAGE_KEY,
      JSON.stringify(symbols.slice(0, RECENT_SYMBOLS_LIMIT)),
    )
  } catch {
    // Ignore storage failures.
  }
}

export const storeRecentSymbols = (symbols: string[]) => {
  const next = symbols
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
  if (next.length === 0) return
  const previous = readRecentSymbols()
  const merged = [...next, ...previous.filter((item) => !next.includes(item))]
  writeRecentSymbols(merged)
}

export const buildSearchScore = (meta: SymbolMeta, normalizedQuery: string) => {
  if (!normalizedQuery) return 0
  const symbol = meta.symbol.toLowerCase()
  const base = meta.base.toLowerCase()
  const quote = meta.quote.toLowerCase()

  if (symbol === normalizedQuery) return 1200
  if (base === normalizedQuery) return 1100
  if (symbol.startsWith(normalizedQuery)) return 1000
  if (base.startsWith(normalizedQuery)) return 920
  if (quote === normalizedQuery) return 860
  if (quote.startsWith(normalizedQuery)) return 820

  const symbolIndex = symbol.indexOf(normalizedQuery)
  if (symbolIndex >= 0) return 700 - symbolIndex * 2

  const baseIndex = base.indexOf(normalizedQuery)
  if (baseIndex >= 0) return 620 - baseIndex * 2

  const quoteIndex = quote.indexOf(normalizedQuery)
  if (quoteIndex >= 0) return 540 - quoteIndex * 2

  return -1
}

const formatCompactNumber = (value: number) => {
  if (!Number.isFinite(value)) return '--'
  const absolute = Math.abs(value)
  if (absolute >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(absolute >= 10_000_000_000 ? 0 : 1)}B`
  }
  if (absolute >= 1_000_000) return `${(value / 1_000_000).toFixed(absolute >= 10_000_000 ? 0 : 1)}M`
  if (absolute >= 1_000) return `${(value / 1_000).toFixed(absolute >= 10_000 ? 0 : 1)}K`
  return value.toFixed(0)
}

export const formatPrice = (value?: number | null) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--'
  if (Math.abs(value) >= 1000) return value.toLocaleString(undefined, { maximumFractionDigits: 2 })
  if (Math.abs(value) >= 1) {
    return value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })
  }
  return value.toLocaleString(undefined, { minimumFractionDigits: 4, maximumFractionDigits: 8 })
}

export const formatPercent = (value?: number | null, withSign = false) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--'
  const prefix = withSign && value > 0 ? '+' : ''
  return `${prefix}${value.toFixed(2)}%`
}

export const formatQuoteVolume = (value?: number | null) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--'
  return formatCompactNumber(value)
}

export const formatMetricNumber = (value?: number | null, digits = 4) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--'
  return value.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  })
}

export const getSignedToneClass = (value?: number | null) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'text-muted-foreground'
  if (value > 0) return 'text-emerald-400'
  if (value < 0) return 'text-rose-400'
  return 'text-foreground/88'
}

export const compareNullableNumbers = (
  left: number | null | undefined,
  right: number | null | undefined,
  direction: 'asc' | 'desc' = 'desc',
) => {
  const leftValue = Number.isFinite(left) ? (left as number) : null
  const rightValue = Number.isFinite(right) ? (right as number) : null
  if (leftValue === null && rightValue === null) return 0
  if (leftValue === null) return 1
  if (rightValue === null) return -1
  return direction === 'desc' ? rightValue - leftValue : leftValue - rightValue
}

export const getSortHeaderState = (sortMode: SortMode): SortHeaderState => {
  switch (sortMode) {
    case 'alphabetical':
      return { key: 'symbol', direction: 'asc' }
    case 'alphabetical_desc':
      return { key: 'symbol', direction: 'desc' }
    case 'last_desc':
      return { key: 'last', direction: 'desc' }
    case 'last_asc':
      return { key: 'last', direction: 'asc' }
    case 'change_desc':
      return { key: 'change', direction: 'desc' }
    case 'change_asc':
      return { key: 'change', direction: 'asc' }
    case 'volatility':
      return { key: 'volatility', direction: 'desc' }
    case 'volatility_asc':
      return { key: 'volatility', direction: 'asc' }
    case 'volume':
      return { key: 'quote_volume', direction: 'desc' }
    case 'volume_asc':
      return { key: 'quote_volume', direction: 'asc' }
    case 'spread_asc':
      return { key: 'spread', direction: 'asc' }
    case 'spread_desc':
      return { key: 'spread', direction: 'desc' }
    case 'tick_asc':
      return { key: 'tick', direction: 'asc' }
    case 'tick_desc':
      return { key: 'tick', direction: 'desc' }
    case 'min_notional_desc':
      return { key: 'min_notional', direction: 'desc' }
    case 'min_notional_asc':
      return { key: 'min_notional', direction: 'asc' }
    case 'recent':
      return { key: 'recent', direction: 'desc' }
  }
}

export const toggleSortMode = (current: SortMode, key: SortHeaderKey): SortMode => {
  switch (key) {
    case 'symbol':
      return current === 'alphabetical' ? 'alphabetical_desc' : 'alphabetical'
    case 'last':
      return current === 'last_desc' ? 'last_asc' : 'last_desc'
    case 'change':
      return current === 'change_desc' ? 'change_asc' : 'change_desc'
    case 'volatility':
      return current === 'volatility' ? 'volatility_asc' : 'volatility'
    case 'quote_volume':
      return current === 'volume' ? 'volume_asc' : 'volume'
    case 'spread':
      return current === 'spread_asc' ? 'spread_desc' : 'spread_asc'
    case 'tick':
      return current === 'tick_desc' ? 'tick_asc' : 'tick_desc'
    case 'min_notional':
      return current === 'min_notional_desc' ? 'min_notional_asc' : 'min_notional_desc'
  }
}
