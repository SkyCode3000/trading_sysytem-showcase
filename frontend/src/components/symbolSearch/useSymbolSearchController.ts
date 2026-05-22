import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { type SymbolMarketStat } from '../../lib/api'
import { useI18n } from '../../i18n'
import { loadSymbolMarketStats, peekCachedSymbolMarketStats } from '../../lib/marketMetadata'
import { readUserSettings, updateUserSettings } from '../../lib/userSettings'
import {
  DEFAULT_ACTIVE_QUOTE,
  DEFAULT_MAX_SPREAD_PERCENT,
  DEFAULT_MIN_QUOTE_VOLUME_MILLIONS,
  DEFAULT_MIN_VOLATILITY,
  DEFAULT_SORT_MODE,
  SYMBOL_ROW_HEIGHT,
  buildSymbolMeta,
  getSortHeaderState,
  readRecentSymbols,
  storeRecentSymbols,
} from './symbolSearchHelpers'
import {
  buildRecentSymbolItems,
  buildSymbolQuoteOptions,
  buildSymbolSearchItems,
  buildVirtualSymbolWindow,
  buildVisibleSymbolItems,
} from './symbolSearchList'
import type {
  SymbolSearchModalMultiProps,
  SymbolSearchModalSingleProps,
} from './SymbolSearchModalTypes'
import type { SortMode } from './symbolSearchTypes'

type UseSymbolSearchControllerParams = {
  multiProps: SymbolSearchModalMultiProps | null
  onClose: () => void
  open: boolean
  singleProps: SymbolSearchModalSingleProps | null
  symbols: string[]
}

const initialSymbolSearchSettings = readUserSettings().symbolSearch

export default function useSymbolSearchController({
  multiProps,
  onClose,
  open,
  singleProps,
  symbols,
}: UseSymbolSearchControllerParams) {
  const { t } = useI18n()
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
  const normalizedQuery = deferredQuery.trim().toLowerCase()
  const isMulti = Boolean(multiProps)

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

  const queryMatched = useMemo(
    () =>
      buildSymbolSearchItems({
        symbolMetas,
        normalizedQuery,
        statsBySymbol,
        minQuoteVolumeMillions,
        minVolatility,
        maxSpreadPercent,
      }),
    [
      maxSpreadPercent,
      minQuoteVolumeMillions,
      minVolatility,
      normalizedQuery,
      statsBySymbol,
      symbolMetas,
    ],
  )

  const sortHeaderState = useMemo(() => getSortHeaderState(sortMode), [sortMode])
  const quoteOptions = useMemo(() => buildSymbolQuoteOptions(queryMatched), [queryMatched])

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

  const visibleItems = useMemo(
    () =>
      buildVisibleSymbolItems({
        items: queryMatched,
        activeQuote,
        selectedSet,
        activeSymbol: singleProps?.activeSymbol,
        isMulti,
        normalizedQuery,
        sortMode,
        recentOrder,
      }),
    [
      activeQuote,
      isMulti,
      normalizedQuery,
      queryMatched,
      recentOrder,
      selectedSet,
      singleProps?.activeSymbol,
      sortMode,
    ],
  )

  const recentItems = useMemo(
    () => buildRecentSymbolItems(recentSymbols, symbolMetas),
    [recentSymbols, symbolMetas],
  )

  const virtualWindow = useMemo(
    () =>
      buildVirtualSymbolWindow({
        items: visibleItems,
        scrollTop,
        viewportHeight,
      }),
    [scrollTop, viewportHeight, visibleItems],
  )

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

  return {
    filterProps: {
      activeQuote,
      activeSymbol: singleProps?.activeSymbol,
      inputRef,
      isMulti,
      maxSpreadPercent,
      minQuoteVolumeMillions,
      minVolatility,
      normalizedQuery,
      onChooseSymbol: handleChooseSymbol,
      onSearchKeyDown: handleSearchKeyDown,
      query,
      quoteOptions,
      recentItems,
      selectedSet,
      setActiveQuote,
      setMaxSpreadPercent,
      setMinQuoteVolumeMillions,
      setMinVolatility,
      setQuery,
    },
    footerProps: multiProps
      ? {
          marketCount: symbols.length,
          onCancel: onClose,
          onConfirm: handleConfirm,
          selectedCount: multiProps.selectedSymbols.length,
        }
      : null,
    headerCountLabel: multiProps
      ? t('symbolSearch.selectedAcrossMarkets', {
          selected: multiProps.selectedSymbols.length,
          markets: symbols.length,
        })
      : t('symbolSearch.marketCount', { count: symbols.length }),
    resultsProps: {
      activeIndex,
      activeQuote,
      activeSymbol: singleProps?.activeSymbol,
      isInitialStatsLoading,
      isMulti,
      listRef,
      normalizedQuery,
      onChooseSymbol: handleChooseSymbol,
      onClear: multiProps?.onClear,
      onScrollTopChange: setScrollTop,
      onSelectAll: multiProps?.onSelectAll,
      recentSet,
      selectedSet,
      setSortMode,
      sortHeaderState,
      statsLoading,
      virtualWindow,
      visibleItems,
    },
  }
}
