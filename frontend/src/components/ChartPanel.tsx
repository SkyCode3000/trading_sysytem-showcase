import { Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../lib/api'
import ChartCanvas from './ChartCanvas'
import { useAppStore } from '../store/appStore'
import { shallow } from 'zustand/shallow'
import type { OhlcvBar } from '../store/appStore'
import { DEFAULT_STYLE_SETTINGS } from '../store/appStore'
import { formatPriceValue, resolveMainPriceFormat, type SeriesPriceFormat } from './chartCanvas/priceFormat'
import { mergeSyminfo } from '../lib/syminfo'
import TimeframeSelector from './TimeframeSelector'
import Modal from './ui/Modal'

type HistoryRequest = {
  earliestTime: number
  range: { from: number; to: number }
}

const mergeBars = (existing: OhlcvBar[], incoming: OhlcvBar[]): OhlcvBar[] => {
  if (incoming.length === 0) return existing.slice()
  const map = new Map<number, OhlcvBar>()
  existing.forEach((bar) => map.set(bar.time, bar))
  incoming.forEach((bar) => map.set(bar.time, bar))
  return Array.from(map.values()).sort((a, b) => a.time - b.time)
}

const mergeBarsWithShift = (existing: OhlcvBar[], incoming: OhlcvBar[]) => {
  const previousFirstTime = existing[0]?.time ?? null
  const merged = mergeBars(existing, incoming)
  if (!previousFirstTime) {
    return { merged, shift: 0 }
  }
  const shiftIndex = merged.findIndex((bar) => bar.time === previousFirstTime)
  if (shiftIndex > 0) {
    return { merged, shift: shiftIndex }
  }
  const fallbackShift = Math.max(merged.length - existing.length, 0)
  return { merged, shift: fallbackShift }
}

type SymbolSearchModalProps = {
  open: boolean
  symbols: string[]
  activeSymbol: string
  onSelect: (symbol: string) => void
  onClose: () => void
}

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
]

const resolveQuoteAsset = (symbol: string) => {
  for (const quote of QUOTE_SUFFIXES) {
    if (symbol.endsWith(quote)) return quote
  }
  return 'OTHER'
}

const SymbolSearchModal = ({
  open,
  symbols,
  activeSymbol,
  onSelect,
  onClose,
}: SymbolSearchModalProps) => {
  const [query, setQuery] = useState('')
  const [activeQuote, setActiveQuote] = useState('ALL')
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setActiveQuote('ALL')
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [open])

  const normalizedQuery = query.trim().toLowerCase()
  const filteredSymbols = useMemo(() => {
    if (!normalizedQuery) return symbols
    return symbols.filter((item) => item.toLowerCase().includes(normalizedQuery))
  }, [symbols, normalizedQuery])
  const grouped = useMemo(() => {
    const buckets = new Map<string, string[]>()
    filteredSymbols.forEach((symbol) => {
      const quote = resolveQuoteAsset(symbol)
      const bucket = buckets.get(quote)
      if (bucket) {
        bucket.push(symbol)
      } else {
        buckets.set(quote, [symbol])
      }
    })
    const order = new Map(QUOTE_SUFFIXES.map((quote, index) => [quote, index]))
    return Array.from(buckets.entries())
      .map(([quote, items]) => ({
        quote,
        items: items.slice().sort(),
      }))
      .sort((a, b) => {
        const rankA = order.has(a.quote) ? order.get(a.quote)! : Number.MAX_SAFE_INTEGER
        const rankB = order.has(b.quote) ? order.get(b.quote)! : Number.MAX_SAFE_INTEGER
        if (rankA !== rankB) return rankA - rankB
        return a.quote.localeCompare(b.quote)
      })
  }, [filteredSymbols])

  useEffect(() => {
    if (activeQuote === 'ALL') return
    if (!grouped.some((group) => group.quote === activeQuote)) {
      setActiveQuote('ALL')
    }
  }, [activeQuote, grouped])

  const visibleGroups = activeQuote === 'ALL'
    ? grouped
    : grouped.filter((group) => group.quote === activeQuote)
  const visibleCount = visibleGroups.reduce((sum, group) => sum + group.items.length, 0)

  if (!open) return null

  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabel="Symbol search"
      panelClassName="w-[560px] max-w-[92vw] h-[520px] p-0 overflow-hidden"
    >
      <div className="flex h-full flex-col">
        <div className="px-4 py-3 border-b border-[hsl(var(--panel-border))]">
          <div className="text-sm font-semibold text-foreground">Symbol search</div>
          <div className="text-[11px] text-muted-foreground">
            Type to filter all spot pairs
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="flex items-center gap-2 border border-[hsl(var(--panel-border))] rounded-md px-3 py-2 bg-background/70">
            <Search size={16} className="text-muted-foreground" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search symbol"
              className="w-full bg-transparent text-sm text-foreground outline-none"
              aria-label="Search symbol"
            />
          </div>
        </div>
        <div className="px-4 pb-2">
          <div className="flex items-center gap-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveQuote('ALL')}
              className={`rounded-full border px-3 py-1 text-[11px] ${
                activeQuote === 'ALL'
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border text-muted-foreground hover:text-foreground'
              }`}
            >
              All ({filteredSymbols.length})
            </button>
            {grouped.map((group) => (
              <button
                key={group.quote}
                type="button"
                onClick={() => setActiveQuote(group.quote)}
                className={`rounded-full border px-3 py-1 text-[11px] ${
                  activeQuote === group.quote
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border text-muted-foreground hover:text-foreground'
                }`}
              >
                {group.quote} ({group.items.length})
              </button>
            ))}
          </div>
        </div>
        <div className="flex-1 min-h-0 px-4 pb-3">
          <div className="h-full overflow-y-auto rounded-md border border-[hsl(var(--panel-border))] relative">
            {filteredSymbols.length === 0 ? (
              <div className="px-3 py-4 text-sm text-muted-foreground">No matches.</div>
            ) : (
              visibleGroups.map((group) => (
                <div key={group.quote} className="border-b border-border/60 last:border-b-0">
                  <div className="sticky top-0 z-10 flex items-center justify-between bg-[hsl(var(--panel-bg))] px-3 py-2 text-[11px] uppercase tracking-wide text-muted-foreground border-b border-border/60">
                    <span>{group.quote}</span>
                    <span>{group.items.length}</span>
                  </div>
                  {group.items.map((item) => {
                    const isActive = item === activeSymbol
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => onSelect(item)}
                        className={`w-full text-left px-3 py-2 text-sm ${
                          isActive
                            ? 'bg-primary text-primary-foreground'
                            : 'hover:bg-secondary/70 text-foreground'
                        }`}
                      >
                        {item}
                      </button>
                    )
                  })}
                </div>
              ))
            )}
          </div>
        </div>
        <div className="px-4 pb-4 text-[11px] text-muted-foreground">
          {visibleCount} shown of {symbols.length} symbols
        </div>
      </div>
    </Modal>
  )
}

type ChartPanelProps = {
  showToolbar?: boolean
}

export default function ChartPanel({ showToolbar = false }: ChartPanelProps) {
  const {
    bars,
    result,
    scriptMetadata,
    symbol,
    timeframe,
    setBars,
    setSymbol,
    setTimeframe,
    marketSyminfo,
    realtimeSessionId,
    applyRealtimeSnapshot,
    styleSettings,
    plotStyles,
    visibilitySettings,
    inputValues,
    inputsSchema,
    chartViewRange,
    setChartViewRange,
  } = useAppStore(
    (state) => ({
      bars: state.bars,
      result: state.result,
      scriptMetadata: state.scriptMetadata,
      symbol: state.symbol,
      timeframe: state.timeframe,
      setBars: state.setBars,
      setSymbol: state.setSymbol,
      setTimeframe: state.setTimeframe,
      marketSyminfo: state.marketSyminfo,
      realtimeSessionId: state.realtimeSessionId,
      applyRealtimeSnapshot: state.applyRealtimeSnapshot,
      styleSettings: state.styleSettings,
      plotStyles: state.plotStyles,
      visibilitySettings: state.visibilitySettings,
      inputValues: state.inputValues,
      inputsSchema: state.inputsSchema,
      chartViewRange: state.chartViewRange,
      setChartViewRange: state.setChartViewRange,
    }),
    shallow
  )
  const [symbolOptions, setSymbolOptions] = useState<string[]>([
    'BTCUSDT',
    'ETHUSDT',
    'BNBUSDT',
    'SOLUSDT',
  ])
  const [showSymbolModal, setShowSymbolModal] = useState(false)
  const historyContextVersionRef = useRef(0)

  const effectiveStyleSettings = styleSettings || DEFAULT_STYLE_SETTINGS
  const syminfo = useMemo(
    () => mergeSyminfo(marketSyminfo ?? null, result?.syminfo ?? null),
    [marketSyminfo, result?.syminfo]
  )
  const mainPriceFormat = useMemo(
    () => resolveMainPriceFormat(syminfo, bars),
    [syminfo, bars]
  )
  const precisionOverride =
    effectiveStyleSettings.precision === 'Default'
      ? null
      : Number(effectiveStyleSettings.precision)
  const statusLineFormat = useMemo<SeriesPriceFormat | null>(() => {
    if (precisionOverride === null || !Number.isFinite(precisionOverride)) {
      return mainPriceFormat
    }
    const precision = Math.max(0, Math.min(10, Math.round(precisionOverride)))
    return { minMove: Math.pow(10, -precision), precision }
  }, [mainPriceFormat, precisionOverride])
  const formatValue = useCallback(
    (value: number) => formatPriceValue(value, statusLineFormat),
    [statusLineFormat]
  )
  const statusLineInputs = useMemo(() => {
    if (!inputsSchema.length) return []
    return inputsSchema.map((input) => {
      const value = inputValues[input.id] ?? input.default
      return {
        id: input.id,
        label: input.title || input.id,
        value: String(value),
      }
    })
  }, [inputsSchema, inputValues])
  const statusLineValues = useMemo(() => {
    const plots = result?.plotDefinitions || []
    const plotValues = result?.plots || {}
    return plots
      .map((plot) => {
        const values = plotValues[plot.id]
        if (!values || values.length === 0) return null
        let latest: number | null = null
        for (let i = values.length - 1; i >= 0; i -= 1) {
          const value = values[i]
          if (value !== null && value !== undefined) {
            latest = value
            break
          }
        }
        if (latest === null || latest === undefined) return null
        return {
          id: plot.id,
          label: plot.title,
          value: formatValue(latest),
        }
      })
      .filter((item): item is { id: string; label: string; value: string } => Boolean(item))
  }, [result, formatValue])
  const showStatusLine =
    effectiveStyleSettings.valuesInStatusLine || effectiveStyleSettings.inputsInStatusLine

  useEffect(() => {
    historyContextVersionRef.current += 1
  }, [symbol, timeframe])

  useEffect(() => {
    if (!chartViewRange) return
    const timer = window.setTimeout(() => {
      setChartViewRange(null)
    }, 200)
    return () => window.clearTimeout(timer)
  }, [chartViewRange, setChartViewRange])

  useEffect(() => {
    api
      .getSymbols()
      .then((res) => {
        if (res.symbols && res.symbols.length > 0) {
          const next = res.symbols.slice()
          setSymbolOptions(next)
          if (!next.includes(symbol)) {
            setSymbol(next[0])
          }
        }
      })
      .catch(() => {})
  }, [setSymbol, symbol])

  const handleRequestMoreHistory = useCallback(
    async ({ earliestTime }: HistoryRequest) => {
      const contextVersion = historyContextVersionRef.current
      const expectedSymbol = symbol
      const expectedTimeframe = timeframe
      const expectedSessionId = realtimeSessionId
      const endTime = earliestTime - 1
      try {
        if (realtimeSessionId) {
          const historyRes = await api.realtimeHistory({
            session_id: realtimeSessionId,
            end_time: endTime,
            limit: 1000,
          })
          const latestState = useAppStore.getState()
          if (
            historyContextVersionRef.current !== contextVersion ||
            latestState.symbol !== expectedSymbol ||
            latestState.timeframe !== expectedTimeframe ||
            latestState.realtimeSessionId !== expectedSessionId
          ) {
            return 0
          }
          const newBars = historyRes.bars || []
          if (historyRes.performance) {
            const latest = useAppStore.getState().result
            if (latest) {
              useAppStore.getState().setResult({
                ...latest,
                performance: {
                  compile: historyRes.performance.compile ?? latest.performance?.compile,
                  runtime: historyRes.performance.runtime ?? latest.performance?.runtime,
                },
              })
            }
          }
          if (newBars.length > 0) {
            const currentBars = useAppStore.getState().bars
            const { merged, shift } = mergeBarsWithShift(currentBars, newBars)
            setBars(merged)
            applyRealtimeSnapshot(historyRes.snapshot)
            return shift
          }
          return 0
        }

        const dataRes = await api.getData(symbol, timeframe, undefined, endTime, 1000)
        const latestState = useAppStore.getState()
        if (
          historyContextVersionRef.current !== contextVersion ||
          latestState.symbol !== expectedSymbol ||
          latestState.timeframe !== expectedTimeframe
        ) {
          return 0
        }
        const newBars = dataRes.bars || []
        if (newBars.length > 0) {
          const currentBars = useAppStore.getState().bars
          const { merged, shift } = mergeBarsWithShift(currentBars, newBars)
          setBars(merged)
          return shift
        }
        return 0
      } catch {
        return 0
      }
    },
    [symbol, timeframe, setBars, realtimeSessionId, applyRealtimeSnapshot]
  )

  return (
    <div className="relative h-full w-full">
      {showToolbar && (
        <div className="absolute left-3 top-2 z-30 flex items-center gap-2 rounded-md border border-[hsl(var(--panel-border))] bg-[hsl(var(--panel-bg))]/90 px-2 py-1 shadow-lg">
          <button
            type="button"
            onClick={() => setShowSymbolModal(true)}
            className="flex items-center gap-2 rounded px-2 py-1 text-xs font-medium text-foreground hover:bg-secondary/80"
            aria-label="Select symbol"
          >
            <span>{symbol}</span>
            <Search size={12} className="text-muted-foreground" />
          </button>
          <div className="w-px h-4 bg-border" />
          <TimeframeSelector value={timeframe} onChange={setTimeframe} />
        </div>
      )}
      <ChartCanvas
        bars={bars}
        result={result}
        marketSyminfo={marketSyminfo}
        scriptMetadata={scriptMetadata}
        contextKey={`${symbol}:${timeframe}`}
        timeframe={timeframe}
        viewRange={chartViewRange ?? undefined}
        plotStyles={plotStyles}
        styleSettings={styleSettings}
        visibilitySettings={visibilitySettings}
        onRequestMoreHistory={handleRequestMoreHistory}
      />
      {showStatusLine && (
        <div
          className={`absolute left-3 ${showToolbar ? 'top-12' : 'top-2'} z-20 max-w-[70%] rounded-[6px] bg-background/80 px-2 py-1 text-[12px] text-foreground shadow-[0_6px_16px_hsl(var(--shadow)/0.35)]`}
        >
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {effectiveStyleSettings.inputsInStatusLine &&
              statusLineInputs.map((item) => (
                <span key={`input-${item.id}`} className="flex items-center gap-1">
                  <span className="text-muted-foreground">{item.label}:</span>
                  <span>{item.value}</span>
                </span>
              ))}
            {effectiveStyleSettings.valuesInStatusLine &&
              statusLineValues.map((item) => (
                <span key={`plot-${item.id}`} className="flex items-center gap-1">
                  <span className="text-muted-foreground">{item.label}:</span>
                  <span>{item.value}</span>
                </span>
              ))}
          </div>
        </div>
      )}
      <SymbolSearchModal
        open={showToolbar && showSymbolModal}
        symbols={symbolOptions}
        activeSymbol={symbol}
        onSelect={(next) => {
          setSymbol(next)
          setShowSymbolModal(false)
        }}
        onClose={() => setShowSymbolModal(false)}
      />
    </div>
  )
}
