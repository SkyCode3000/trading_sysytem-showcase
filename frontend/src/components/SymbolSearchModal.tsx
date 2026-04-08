import { ArrowDown, ArrowUp, ArrowUpDown, Clock3, Search, X } from 'lucide-react'
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { type SymbolMarketStat } from '../lib/api'
import { cn } from '../lib/cn'
import { loadSymbolMarketStats, peekCachedSymbolMarketStats } from '../lib/marketMetadata'
import {
  readUserSettings,
  updateUserSettings,
  type SymbolSearchSortMode,
} from '../lib/userSettings'
import { NumericInput } from './settings/SettingsControls'
import Button from './ui/Button'
import Checkbox from './ui/Checkbox'
import IconButton from './ui/IconButton'
import Input from './ui/Input'
import Modal from './ui/Modal'
import Select from './ui/Select'

type SymbolSearchModalSingleProps = {
  mode?: 'single'
  open: boolean
  symbols: string[]
  activeSymbol: string
  onSelect: (symbol: string) => void
  onClose: () => void
  title?: string
}

type SymbolSearchModalMultiProps = {
  mode: 'multiple'
  open: boolean
  symbols: string[]
  selectedSymbols: string[]
  onToggle: (symbol: string) => void
  onConfirm: () => void
  onClose: () => void
  onSelectAll?: () => void
  onClear?: () => void
  title?: string
}

type SymbolSearchModalProps = SymbolSearchModalSingleProps | SymbolSearchModalMultiProps

type SymbolMeta = {
  symbol: string
  base: string
  quote: string
  quoteRank: number
}

type SortMode = SymbolSearchSortMode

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

const QUOTE_ORDER = new Map<string, number>(QUOTE_SUFFIXES.map((quote, index) => [quote, index]))

const rowGridClassMulti =
  'grid-cols-[40px_minmax(0,1.95fr)_110px_98px_106px_114px_88px_84px_92px]'
const rowGridClassSingle =
  'grid-cols-[minmax(0,2fr)_110px_98px_106px_114px_88px_84px_92px]'

type SortHeaderKey =
  | 'symbol'
  | 'last'
  | 'change'
  | 'volatility'
  | 'quote_volume'
  | 'spread'
  | 'tick'
  | 'min_notional'

const isMultiSymbolSearchModalProps = (
  props: SymbolSearchModalProps,
): props is SymbolSearchModalMultiProps => props.mode === 'multiple'

const isSingleSymbolSearchModalProps = (
  props: SymbolSearchModalProps,
): props is SymbolSearchModalSingleProps => props.mode !== 'multiple'

const resolveQuoteAsset = (symbol: string) => {
  for (const quote of QUOTE_SUFFIXES) {
    if (symbol.endsWith(quote)) return quote
  }
  return 'OTHER'
}

const resolveBaseAsset = (symbol: string, quote: string) =>
  quote === 'OTHER' ? symbol : symbol.slice(0, symbol.length - quote.length)

const buildSymbolMeta = (symbol: string): SymbolMeta => {
  const quote = resolveQuoteAsset(symbol)
  return {
    symbol,
    base: resolveBaseAsset(symbol, quote),
    quote,
    quoteRank: QUOTE_ORDER.get(quote) ?? Number.MAX_SAFE_INTEGER,
  }
}

const SYMBOL_ROW_HEIGHT = 86
const SYMBOL_ROW_OVERSCAN = 6
const DEFAULT_ACTIVE_QUOTE = 'ALL'
const DEFAULT_MIN_QUOTE_VOLUME_MILLIONS = 0
const DEFAULT_MIN_VOLATILITY = 0
const DEFAULT_MAX_SPREAD_PERCENT = 0.4
const DEFAULT_SORT_MODE: SortMode = 'volume'
const initialSymbolSearchSettings = readUserSettings().symbolSearch

const readRecentSymbols = () => {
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

const storeRecentSymbols = (symbols: string[]) => {
  const next = symbols
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
  if (next.length === 0) return
  const previous = readRecentSymbols()
  const merged = [...next, ...previous.filter((item) => !next.includes(item))]
  writeRecentSymbols(merged)
}

const buildSearchScore = (meta: SymbolMeta, normalizedQuery: string) => {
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

const highlightMatch = (text: string, normalizedQuery: string) => {
  if (!normalizedQuery) return text
  const lower = text.toLowerCase()
  const index = lower.indexOf(normalizedQuery)
  if (index < 0) return text

  const before = text.slice(0, index)
  const match = text.slice(index, index + normalizedQuery.length)
  const after = text.slice(index + normalizedQuery.length)

  return (
    <>
      {before}
      <span className="text-foreground">{match}</span>
      {after}
    </>
  )
}

const formatCompactNumber = (value: number) => {
  if (!Number.isFinite(value)) return '--'
  const absolute = Math.abs(value)
  if (absolute >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(absolute >= 10_000_000_000 ? 0 : 1)}B`
  if (absolute >= 1_000_000) return `${(value / 1_000_000).toFixed(absolute >= 10_000_000 ? 0 : 1)}M`
  if (absolute >= 1_000) return `${(value / 1_000).toFixed(absolute >= 10_000 ? 0 : 1)}K`
  return value.toFixed(0)
}

const formatPrice = (value?: number | null) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--'
  if (Math.abs(value) >= 1000) return value.toLocaleString(undefined, { maximumFractionDigits: 2 })
  if (Math.abs(value) >= 1) {
    return value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })
  }
  return value.toLocaleString(undefined, { minimumFractionDigits: 4, maximumFractionDigits: 8 })
}

const formatPercent = (value?: number | null, withSign = false) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--'
  const prefix = withSign && value > 0 ? '+' : ''
  return `${prefix}${value.toFixed(2)}%`
}

const formatQuoteVolume = (value?: number | null) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--'
  return formatCompactNumber(value)
}

const formatMetricNumber = (value?: number | null, digits = 4) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--'
  return value.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  })
}

const getSignedToneClass = (value?: number | null) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'text-muted-foreground'
  if (value > 0) return 'text-emerald-400'
  if (value < 0) return 'text-rose-400'
  return 'text-foreground/88'
}

const compareNullableNumbers = (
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

const getSortHeaderState = (
  sortMode: SortMode,
): { key: SortHeaderKey | 'recent'; direction: 'asc' | 'desc' } => {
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

const toggleSortMode = (current: SortMode, key: SortHeaderKey): SortMode => {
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

export default function SymbolSearchModal(props: SymbolSearchModalProps) {
  const { open, symbols, onClose } = props
  const title = props.title ?? 'Symbol search'
  const multiProps = isMultiSymbolSearchModalProps(props) ? props : null
  const singleProps = isSingleSymbolSearchModalProps(props) ? props : null
  const [query, setQuery] = useState('')
  const [activeQuote, setActiveQuote] = useState(
    () => initialSymbolSearchSettings?.activeQuote ?? DEFAULT_ACTIVE_QUOTE,
  )
  const [recentSymbols, setRecentSymbols] = useState<string[]>([])
  const [activeIndex, setActiveIndex] = useState(0)
  const [minQuoteVolumeMillions, setMinQuoteVolumeMillions] = useState(
    () => initialSymbolSearchSettings?.minQuoteVolumeMillions ?? DEFAULT_MIN_QUOTE_VOLUME_MILLIONS,
  )
  const [minVolatility, setMinVolatility] = useState(
    () => initialSymbolSearchSettings?.minVolatility ?? DEFAULT_MIN_VOLATILITY,
  )
  const [maxSpreadPercent, setMaxSpreadPercent] = useState(
    () => initialSymbolSearchSettings?.maxSpreadPercent ?? DEFAULT_MAX_SPREAD_PERCENT,
  )
  const [sortMode, setSortMode] = useState<SortMode>(
    () => initialSymbolSearchSettings?.sortMode ?? DEFAULT_SORT_MODE,
  )
  const [marketStats, setMarketStats] = useState<SymbolMarketStat[]>(() => peekCachedSymbolMarketStats() ?? [])
  const [statsLoading, setStatsLoading] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const keyboardNavigationRef = useRef(false)
  const deferredQuery = useDeferredValue(query)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(0)

  useEffect(() => {
    if (!open) return
    const savedSearchSettings = readUserSettings().symbolSearch
    setQuery('')
    setActiveQuote(savedSearchSettings?.activeQuote ?? DEFAULT_ACTIVE_QUOTE)
    setMinQuoteVolumeMillions(
      savedSearchSettings?.minQuoteVolumeMillions ?? DEFAULT_MIN_QUOTE_VOLUME_MILLIONS,
    )
    setMinVolatility(savedSearchSettings?.minVolatility ?? DEFAULT_MIN_VOLATILITY)
    setMaxSpreadPercent(savedSearchSettings?.maxSpreadPercent ?? DEFAULT_MAX_SPREAD_PERCENT)
    setSortMode(savedSearchSettings?.sortMode ?? DEFAULT_SORT_MODE)
    setRecentSymbols(readRecentSymbols())
    setMarketStats(peekCachedSymbolMarketStats() ?? [])
    setScrollTop(0)
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [open])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setStatsLoading(true)
    loadSymbolMarketStats()
      .then((stats) => {
        if (cancelled) return
        setMarketStats(stats)
      })
      .catch(() => {
        // Keep modal usable even if market stats fail to load.
      })
      .finally(() => {
        if (cancelled) return
        setStatsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open])

  const symbolMetas = useMemo(() => symbols.map(buildSymbolMeta), [symbols])
  const normalizedQuery = deferredQuery.trim().toLowerCase()
  const selectedSet = useMemo(() => new Set(multiProps?.selectedSymbols ?? []), [multiProps?.selectedSymbols])
  const recentSet = useMemo(() => new Set(recentSymbols), [recentSymbols])
  const recentOrder = useMemo(
    () => new Map(recentSymbols.map((symbol, index) => [symbol, index])),
    [recentSymbols],
  )
  const statsBySymbol = useMemo(
    () => new Map(marketStats.map((stat) => [stat.symbol, stat])),
    [marketStats],
  )

  const queryMatched = useMemo(() => {
    return symbolMetas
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
  }, [
    maxSpreadPercent,
    minQuoteVolumeMillions,
    minVolatility,
    normalizedQuery,
    statsBySymbol,
    symbolMetas,
  ])

  const quoteCounts = useMemo(() => {
    const counts = new Map<string, number>()
    queryMatched.forEach(({ meta }) => {
      counts.set(meta.quote, (counts.get(meta.quote) ?? 0) + 1)
    })
    return counts
  }, [queryMatched])

  const sortHeaderState = useMemo(() => getSortHeaderState(sortMode), [sortMode])

  const quoteOptions = useMemo(() => {
    const items = Array.from(quoteCounts.entries())
      .map(([quote, count]) => ({
        quote,
        count,
        rank: QUOTE_ORDER.get(quote) ?? Number.MAX_SAFE_INTEGER,
      }))
      .sort((a, b) => {
        if (a.rank !== b.rank) return a.rank - b.rank
        return a.quote.localeCompare(b.quote)
      })

    return [{ quote: 'ALL', count: queryMatched.length, rank: -1 }, ...items]
  }, [queryMatched.length, quoteCounts])

  useEffect(() => {
    if (activeQuote === 'ALL') return
    if (!quoteOptions.some((item) => item.quote === activeQuote)) {
      setActiveQuote(DEFAULT_ACTIVE_QUOTE)
    }
  }, [activeQuote, quoteOptions])

  useEffect(() => {
    updateUserSettings({
      symbolSearch: {
        activeQuote,
        minQuoteVolumeMillions,
        minVolatility,
        maxSpreadPercent,
        sortMode,
      },
    })
  }, [activeQuote, maxSpreadPercent, minQuoteVolumeMillions, minVolatility, sortMode])

  useEffect(() => {
    if (!open) return
    const node = listRef.current
    if (!node) return

    const syncViewportHeight = () => setViewportHeight(node.clientHeight)
    syncViewportHeight()

    const observer = new ResizeObserver(() => syncViewportHeight())
    observer.observe(node)

    return () => observer.disconnect()
  }, [open])

  const visibleItems = useMemo(() => {
    const filtered = queryMatched.filter(({ meta }) =>
      activeQuote === 'ALL' ? true : meta.quote === activeQuote,
    )

    return filtered
      .slice()
      .sort((left, right) => {
        const leftSelected = multiProps
          ? selectedSet.has(left.meta.symbol)
          : left.meta.symbol === singleProps?.activeSymbol
        const rightSelected = multiProps
          ? selectedSet.has(right.meta.symbol)
          : right.meta.symbol === singleProps?.activeSymbol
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
  }, [
    activeQuote,
    multiProps,
    normalizedQuery,
    queryMatched,
    recentOrder,
    selectedSet,
    singleProps?.activeSymbol,
    sortMode,
  ])

  const recentItems = useMemo(
    () =>
      recentSymbols
        .map((symbol) => symbolMetas.find((meta) => meta.symbol === symbol))
        .filter((item): item is SymbolMeta => Boolean(item)),
    [recentSymbols, symbolMetas],
  )

  const visibleCount = viewportHeight > 0 ? Math.ceil(viewportHeight / SYMBOL_ROW_HEIGHT) : 8
  const virtualStartIndex = Math.max(0, Math.floor(scrollTop / SYMBOL_ROW_HEIGHT) - SYMBOL_ROW_OVERSCAN)
  const virtualEndIndex = Math.min(
    visibleItems.length,
    virtualStartIndex + visibleCount + SYMBOL_ROW_OVERSCAN * 2,
  )
  const virtualItems = visibleItems.slice(virtualStartIndex, virtualEndIndex)
  const virtualPaddingTop = virtualStartIndex * SYMBOL_ROW_HEIGHT
  const virtualPaddingBottom = Math.max(0, (visibleItems.length - virtualEndIndex) * SYMBOL_ROW_HEIGHT)
  const isInitialStatsLoading = statsLoading && marketStats.length === 0

  useEffect(() => {
    const node = listRef.current
    if (!node) return
    node.scrollTop = 0
    setScrollTop(0)
  }, [activeQuote, maxSpreadPercent, minQuoteVolumeMillions, minVolatility, normalizedQuery, sortMode])

  useEffect(() => {
    if (!open) return
    if (visibleItems.length === 0) {
      setActiveIndex(-1)
      return
    }
    setActiveIndex((previous) => {
      if (previous >= 0 && previous < visibleItems.length) return previous
      const preferredIndex = visibleItems.findIndex(({ meta }) =>
        multiProps ? selectedSet.has(meta.symbol) : meta.symbol === singleProps?.activeSymbol,
      )
      return preferredIndex >= 0 ? preferredIndex : 0
    })
  }, [open, visibleItems, multiProps, selectedSet, singleProps?.activeSymbol])

  useEffect(() => {
    if (!open || !keyboardNavigationRef.current || activeIndex < 0 || activeIndex >= visibleItems.length) return
    const node = listRef.current
    if (!node) return

    const itemTop = activeIndex * SYMBOL_ROW_HEIGHT
    const itemBottom = itemTop + SYMBOL_ROW_HEIGHT
    const viewportTop = node.scrollTop
    const viewportBottom = viewportTop + node.clientHeight

    if (itemTop < viewportTop) {
      node.scrollTop = itemTop
    } else if (itemBottom > viewportBottom) {
      node.scrollTop = itemBottom - node.clientHeight
    }

    keyboardNavigationRef.current = false
  }, [activeIndex, open, visibleItems])

  const handleChooseSymbol = (symbol: string) => {
    if (multiProps) {
      multiProps.onToggle(symbol)
      return
    }
    storeRecentSymbols([symbol])
    setRecentSymbols(readRecentSymbols())
    singleProps?.onSelect(symbol)
  }

  const handleConfirm = () => {
    if (!multiProps) return
    storeRecentSymbols(multiProps.selectedSymbols)
    setRecentSymbols(readRecentSymbols())
    multiProps.onConfirm()
  }

  const handleSearchKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (visibleItems.length === 0) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      keyboardNavigationRef.current = true
      setActiveIndex((previous) => Math.min(visibleItems.length - 1, Math.max(previous + 1, 0)))
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      keyboardNavigationRef.current = true
      setActiveIndex((previous) => Math.max(previous - 1, 0))
      return
    }
    if (event.key === 'Home') {
      event.preventDefault()
      keyboardNavigationRef.current = true
      setActiveIndex(0)
      return
    }
    if (event.key === 'End') {
      event.preventDefault()
      keyboardNavigationRef.current = true
      setActiveIndex(visibleItems.length - 1)
      return
    }
    if (event.key === 'Enter' && activeIndex >= 0) {
      event.preventDefault()
      const activeItem = visibleItems[activeIndex]
      if (activeItem) handleChooseSymbol(activeItem.meta.symbol)
    }
  }

  const renderSortHeader = (key: SortHeaderKey, label: string, align: 'left' | 'right' = 'right') => {
    const active = sortHeaderState.key === key
    const direction = active ? sortHeaderState.direction : null
    const SortIcon = active ? (direction === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown
    return (
      <button
        type="button"
        onClick={() => setSortMode((current) => toggleSortMode(current, key))}
        className={cn(
          'inline-flex w-full items-center gap-1.5 transition hover:text-foreground',
          align === 'right' ? 'justify-end text-right' : 'justify-start text-left',
          active ? 'text-foreground' : 'text-muted-foreground',
        )}
      >
        <span>{label}</span>
        <SortIcon size={11} className="shrink-0 opacity-80" />
      </button>
    )
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabel={title}
      overlayClassName="items-start overflow-y-auto px-3 py-4 md:px-5 md:py-6"
      panelClassName="my-auto h-[min(740px,86vh)] w-[min(1240px,95vw)] overflow-hidden p-0"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-border/60 px-5 py-4">
          <div className="min-w-0">
            <div className="truncate text-[18px] font-semibold text-foreground">{title}</div>
          </div>
          <div className="flex items-center gap-2">
            <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-2.5 py-1 text-[11px] text-muted-foreground">
              {multiProps ? `${multiProps.selectedSymbols.length} selected` : `${symbols.length} markets`}
            </div>
            <IconButton
              icon={<X size={15} />}
              onClick={onClose}
              title="Close"
              className="h-9 w-9 rounded-[11px]"
            />
          </div>
        </div>

        <div className="space-y-3 border-b border-border/50 px-5 py-4">
          <div className="relative">
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search symbol, base or quote"
              className="pl-9 pr-9"
              aria-label="Search symbol"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition hover:text-foreground"
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            ) : null}
          </div>

          {recentItems.length > 0 && !normalizedQuery ? (
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              <div className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-medium text-muted-foreground">
                <Clock3 size={12} />
                Recent
              </div>
              {recentItems.slice(0, 8).map((item) => {
                const selected = multiProps
                  ? selectedSet.has(item.symbol)
                  : item.symbol === singleProps?.activeSymbol
                return (
                  <button
                    key={`recent-${item.symbol}`}
                    type="button"
                    onClick={() => handleChooseSymbol(item.symbol)}
                    className={cn(
                      'inline-flex items-center gap-2 rounded-[11px] border px-2.5 py-1.5 text-xs transition',
                      selected
                        ? 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]'
                        : 'border-border/75 bg-[hsl(var(--surface-soft)/0.38)] text-foreground/88 hover:border-primary/18 hover:bg-[hsl(var(--surface-soft)/0.56)] hover:text-foreground',
                    )}
                  >
                    <span className="font-mono">{item.symbol}</span>
                    <span className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                      {item.quote}
                    </span>
                  </button>
                )
              })}
            </div>
          ) : null}

          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[260px] flex-[1.15]">
              <Select
                value={activeQuote}
                onChange={(event) => setActiveQuote(event.target.value)}
                aria-label="Quote filter"
                className="h-10"
              >
                {quoteOptions.map((group) => (
                  <option key={group.quote} value={group.quote}>
                    {group.quote === 'ALL' ? `All quotes (${group.count})` : `${group.quote} (${group.count})`}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex min-w-[248px] flex-1 items-center gap-3">
              <div className="whitespace-nowrap text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                Min quote vol (M)
              </div>
              <NumericInput
                value={minQuoteVolumeMillions}
                onChange={setMinQuoteVolumeMillions}
                min={0}
                step={0.1}
                fallbackValue={0}
                size="md"
                stepperVisibility="always"
                align="right"
                className="h-10 min-w-[132px] flex-1"
                inputClassName="px-3 text-sm"
              />
            </div>

            <div className="flex min-w-[228px] flex-1 items-center gap-3">
              <div className="whitespace-nowrap text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                Min vol 24h (%)
              </div>
              <NumericInput
                value={minVolatility}
                onChange={setMinVolatility}
                min={0}
                step={0.1}
                fallbackValue={0}
                size="md"
                stepperVisibility="always"
                align="right"
                className="h-10 min-w-[124px] flex-1"
                inputClassName="px-3 text-sm"
              />
            </div>

            <div className="flex min-w-[220px] flex-1 items-center gap-3">
              <div className="whitespace-nowrap text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                Max spread (%)
              </div>
              <NumericInput
                value={maxSpreadPercent}
                onChange={setMaxSpreadPercent}
                min={0}
                step={0.01}
                fallbackValue={0.4}
                size="md"
                stepperVisibility="always"
                align="right"
                className="h-10 min-w-[118px] flex-1"
                inputClassName="px-3 text-sm"
              />
            </div>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col px-5 py-4">
          <div className="mb-2 flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <div className="tabular-nums">
              {isInitialStatsLoading ? (
                'Loading markets...'
              ) : (
                <>
                  {visibleItems.length} market{visibleItems.length === 1 ? '' : 's'}
                  {activeQuote !== 'ALL' ? ` in ${activeQuote}` : ''}
                </>
              )}
            </div>
            <div className="flex items-center gap-3">
              {statsLoading ? <span className="text-[11px] text-muted-foreground/80">Syncing 24h market stats...</span> : null}
              {multiProps ? (
                <>
                  <button
                    type="button"
                    onClick={multiProps.onSelectAll}
                    className="transition hover:text-foreground"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={multiProps.onClear}
                    className="transition hover:text-foreground"
                  >
                    Clear
                  </button>
                </>
              ) : null}
            </div>
          </div>

          <div className="min-h-0 overflow-hidden rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.12)]">
            <div
              className={cn(
                'grid items-center border-b border-border/55 bg-[hsl(var(--surface-soft)/0.24)] px-5 py-2.5 text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground',
                multiProps ? rowGridClassMulti : rowGridClassSingle,
              )}
            >
              {multiProps ? <span /> : null}
              {renderSortHeader('symbol', 'Symbol', 'left')}
              {renderSortHeader('last', 'Last')}
              {renderSortHeader('change', '24h')}
              {renderSortHeader('volatility', 'Vol 24h')}
              {renderSortHeader('quote_volume', 'Quote vol')}
              {renderSortHeader('spread', 'Spread')}
              {renderSortHeader('tick', 'Tick')}
              {renderSortHeader('min_notional', 'Min $')}
            </div>

            <div
              ref={listRef}
              className="h-full max-h-full overflow-y-auto"
              onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
            >
              {visibleItems.length === 0 ? (
                <div className="flex h-full min-h-[280px] items-center justify-center px-6 text-center">
                  <div>
                    {isInitialStatsLoading ? (
                      <>
                        <div className="text-sm font-medium text-foreground">Loading market data...</div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          Preparing symbol statistics and applying your filters.
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="text-sm font-medium text-foreground">No matching symbols</div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          Try another ticker or loosen the market filters.
                        </div>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div style={{ paddingTop: virtualPaddingTop, paddingBottom: virtualPaddingBottom }}>
                  {virtualItems.map(({ meta, stats }, offset) => {
                    const index = virtualStartIndex + offset
                    const isCurrent = singleProps ? meta.symbol === singleProps.activeSymbol : false
                    const isSelected = multiProps ? selectedSet.has(meta.symbol) : isCurrent
                    const isKeyboardActive = index === activeIndex

                    return (
                      <div
                        key={meta.symbol}
                        onClick={() => handleChooseSymbol(meta.symbol)}
                        role="button"
                        tabIndex={-1}
                        className={cn(
                          'grid min-h-[86px] w-full items-center border-b border-border/40 px-5 py-2 text-left transition last:border-b-0',
                          multiProps ? rowGridClassMulti : rowGridClassSingle,
                          isSelected
                            ? 'bg-[hsl(var(--surface-soft)/0.34)]'
                            : 'hover:bg-[hsl(var(--surface-soft)/0.26)]',
                          isKeyboardActive &&
                            'relative z-[1] bg-[hsl(var(--surface-soft)/0.4)] outline outline-1 outline-[hsl(var(--primary)/0.22)]',
                        )}
                      >
                        {multiProps ? (
                          <div className="flex items-center justify-center">
                            <Checkbox
                              checked={isSelected}
                              onChange={() => handleChooseSymbol(meta.symbol)}
                              aria-label={meta.symbol}
                              className="pointer-events-none"
                              boxClassName="h-[17px] w-[17px]"
                            />
                          </div>
                        ) : null}

                        <div className="min-w-0">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="truncate text-sm font-semibold tracking-[0.01em] text-foreground">
                              {highlightMatch(meta.symbol, normalizedQuery)}
                            </span>
                            {isCurrent ? (
                              <span className="rounded-full border border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[hsl(var(--primary)/0.92)]">
                                Current
                              </span>
                            ) : null}
                            {!isCurrent && recentSet.has(meta.symbol) ? (
                              <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.34)] px-1.5 py-0.5 text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                                Recent
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-0.5 truncate text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
                            {highlightMatch(meta.base, normalizedQuery)} / {highlightMatch(meta.quote, normalizedQuery)}
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-muted-foreground/75">
                            H {formatPrice(stats?.high_price)} / L {formatPrice(stats?.low_price)}
                          </div>
                        </div>

                        <div className="text-right text-sm tabular-nums text-foreground/88">
                          {formatPrice(stats?.last_price)}
                        </div>

                        <div className={cn('text-right text-sm font-medium tabular-nums', getSignedToneClass(stats?.price_change_percent))}>
                          {formatPercent(stats?.price_change_percent, true)}
                        </div>

                        <div className="text-right text-sm tabular-nums text-foreground/88">
                          {formatPercent(stats?.volatility_percent)}
                        </div>

                        <div className="text-right text-sm tabular-nums text-foreground/88">
                          {formatQuoteVolume(stats?.quote_volume)}
                        </div>

                        <div className="text-right text-sm tabular-nums text-foreground/88">
                          {formatPercent(stats?.spread_percent)}
                        </div>

                        <div className="text-right text-sm tabular-nums text-foreground/88">
                          {formatMetricNumber(stats?.tick_size, 6)}
                        </div>

                        <div className="text-right text-sm tabular-nums text-foreground/88">
                          {formatMetricNumber(stats?.min_notional, 2)}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {multiProps ? (
          <div className="flex items-center justify-between gap-3 border-t border-border/60 px-5 py-3">
            <div className="text-xs text-muted-foreground">
              {multiProps.selectedSymbols.length} selected across {symbols.length} markets
            </div>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" onClick={handleConfirm}>
                Apply selection
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  )
}

