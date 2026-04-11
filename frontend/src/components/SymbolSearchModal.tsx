import { X } from 'lucide-react'
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { type SymbolMarketStat } from '../lib/api'
import { loadSymbolMarketStats, peekCachedSymbolMarketStats } from '../lib/marketMetadata'
import { readUserSettings, updateUserSettings } from '../lib/userSettings'
import { SymbolSearchFilters } from './symbolSearch/SymbolSearchFilters'
import { SymbolSearchResults } from './symbolSearch/SymbolSearchResults'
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
} from './symbolSearch/symbolSearchHelpers'
import {
  buildRecentSymbolItems,
  buildSymbolQuoteOptions,
  buildSymbolSearchItems,
  buildVirtualSymbolWindow,
  buildVisibleSymbolItems,
} from './symbolSearch/symbolSearchList'
import type { SortMode } from './symbolSearch/symbolSearchTypes'
import Button from './ui/Button'
import IconButton from './ui/IconButton'
import Modal from './ui/Modal'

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

const isMultiSymbolSearchModalProps = (
  props: SymbolSearchModalProps,
): props is SymbolSearchModalMultiProps => props.mode === 'multiple'

const isSingleSymbolSearchModalProps = (
  props: SymbolSearchModalProps,
): props is SymbolSearchModalSingleProps => props.mode !== 'multiple'

const initialSymbolSearchSettings = readUserSettings().symbolSearch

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
        isMulti: Boolean(multiProps),
        normalizedQuery,
        sortMode,
        recentOrder,
      }),
    [
      activeQuote,
      multiProps,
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
  const virtualWindow = buildVirtualSymbolWindow({
    items: visibleItems,
    scrollTop,
    viewportHeight,
  })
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

        <SymbolSearchFilters
          activeQuote={activeQuote}
          activeSymbol={singleProps?.activeSymbol}
          inputRef={inputRef}
          isMulti={Boolean(multiProps)}
          maxSpreadPercent={maxSpreadPercent}
          minQuoteVolumeMillions={minQuoteVolumeMillions}
          minVolatility={minVolatility}
          normalizedQuery={normalizedQuery}
          onChooseSymbol={handleChooseSymbol}
          onSearchKeyDown={handleSearchKeyDown}
          query={query}
          quoteOptions={quoteOptions}
          recentItems={recentItems}
          selectedSet={selectedSet}
          setActiveQuote={setActiveQuote}
          setMaxSpreadPercent={setMaxSpreadPercent}
          setMinQuoteVolumeMillions={setMinQuoteVolumeMillions}
          setMinVolatility={setMinVolatility}
          setQuery={setQuery}
        />
        <SymbolSearchResults
          activeIndex={activeIndex}
          activeQuote={activeQuote}
          activeSymbol={singleProps?.activeSymbol}
          isInitialStatsLoading={isInitialStatsLoading}
          isMulti={Boolean(multiProps)}
          listRef={listRef}
          normalizedQuery={normalizedQuery}
          onChooseSymbol={handleChooseSymbol}
          onClear={multiProps?.onClear}
          onScrollTopChange={setScrollTop}
          onSelectAll={multiProps?.onSelectAll}
          recentSet={recentSet}
          selectedSet={selectedSet}
          setSortMode={setSortMode}
          sortHeaderState={sortHeaderState}
          statsLoading={statsLoading}
          virtualWindow={virtualWindow}
          visibleItems={visibleItems}
        />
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

