import { Search } from 'lucide-react'
import {
  Suspense,
  lazy,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { api } from '../lib/api'
import { mergePrependedHistory } from '../lib/historyPaging'
import { loadSymbols, peekCachedSymbols } from '../lib/marketMetadata'
import { runBacktest } from '../lib/backtestRunner'
import { timeframeToMs } from '../lib/timeframe'
import { useAppStore } from '../store/appStore'
import { shallow } from 'zustand/shallow'
import { DEFAULT_STYLE_SETTINGS } from '../store/appStore'
import { formatPriceValue, resolveMainPriceFormat, type SeriesPriceFormat } from './chartCanvas/priceFormat'
import { mergeSyminfo } from '../lib/syminfo'
import type { HistoryLoadResult, HistoryRequest } from './chartCanvas/types'
import TimeframeSelector from './TimeframeSelector'
import Modal from './ui/Modal'

const ChartCanvas = lazy(() => import('./ChartCanvas'))

const latestNonNullValueCache = new WeakMap<(number | null)[], number | null>()

const getLatestNonNullValue = (values: (number | null)[]) => {
  if (latestNonNullValueCache.has(values)) {
    return latestNonNullValueCache.get(values) ?? null
  }
  let latest: number | null = null
  for (let i = values.length - 1; i >= 0; i -= 1) {
    const value = values[i]
    if (value !== null && value !== undefined) {
      latest = value
      break
    }
  }
  latestNonNullValueCache.set(values, latest)
  return latest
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
  const deferredQuery = useDeferredValue(query)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setActiveQuote('ALL')
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [open])

  const normalizedQuery = deferredQuery.trim().toLowerCase()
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
  const [historyStatus, setHistoryStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle')
  const [historyStatusText, setHistoryStatusText] = useState('')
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
  const [symbolOptions, setSymbolOptions] = useState<string[]>(
    () => peekCachedSymbols() ?? ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT']
  )
  const [showSymbolModal, setShowSymbolModal] = useState(false)
  const historyContextVersionRef = useRef(0)
  const historyStatusTimerRef = useRef<number | null>(null)
  const historyRecomputeTimerRef = useRef<number | null>(null)
  const deferredInputValues = useDeferredValue(inputValues)
  const deferredPlotDefinitions = useDeferredValue(result?.plotDefinitions)
  const deferredPlots = useDeferredValue(result?.plots)

  const showHistoryStatus = useCallback(
    (
      status: 'idle' | 'loading' | 'done' | 'error',
      text: string,
      autoHideMs?: number
    ) => {
      setHistoryStatus(status)
      setHistoryStatusText(text)
      if (historyStatusTimerRef.current !== null) {
        window.clearTimeout(historyStatusTimerRef.current)
        historyStatusTimerRef.current = null
      }
      if (status !== 'idle' && autoHideMs && autoHideMs > 0) {
        historyStatusTimerRef.current = window.setTimeout(() => {
          historyStatusTimerRef.current = null
          setHistoryStatus('idle')
          setHistoryStatusText('')
        }, autoHideMs)
      }
    },
    []
  )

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
  const showInputValuesInStatusLine = effectiveStyleSettings.inputsInStatusLine
  const showPlotValuesInStatusLine = effectiveStyleSettings.valuesInStatusLine
  const statusLineInputs = useMemo(() => {
    if (!showInputValuesInStatusLine || !inputsSchema.length) return []
    const values = deferredInputValues
    if (!inputsSchema.length) return []
    return inputsSchema.map((input) => {
      const value = values[input.id] ?? input.default
      return {
        id: input.id,
        label: input.title || input.id,
        value: String(value),
      }
    })
  }, [deferredInputValues, inputsSchema, showInputValuesInStatusLine])
  const statusLineValues = useMemo(() => {
    if (!showPlotValuesInStatusLine) return []
    const plots = deferredPlotDefinitions || []
    const plotValues = deferredPlots || {}
    return plots
      .map((plot) => {
        const values = plotValues[plot.id]
        if (!values || values.length === 0) return null
        const latest = getLatestNonNullValue(values)
        if (latest === null || latest === undefined) return null
        return {
          id: plot.id,
          label: plot.title,
          value: formatValue(latest),
        }
      })
      .filter((item): item is { id: string; label: string; value: string } => Boolean(item))
  }, [deferredPlotDefinitions, deferredPlots, formatValue, showPlotValuesInStatusLine])
  const showStatusLine = showPlotValuesInStatusLine || showInputValuesInStatusLine
  const effectiveBarIndexOffset = useMemo(() => {
    const sourceOffset = result?.sourceBarIndexOffset ?? 0
    const resultBarsContextLength = result?.barsContextLength ?? bars.length
    const prependShift = Math.max(0, bars.length - resultBarsContextLength)
    return sourceOffset + prependShift
  }, [bars.length, result?.barsContextLength, result?.sourceBarIndexOffset])

  useEffect(() => {
    historyContextVersionRef.current += 1
    showHistoryStatus('idle', '')
    if (historyRecomputeTimerRef.current !== null) {
      window.clearTimeout(historyRecomputeTimerRef.current)
      historyRecomputeTimerRef.current = null
    }
  }, [symbol, timeframe, showHistoryStatus])

  useEffect(() => {
    return () => {
      if (historyStatusTimerRef.current !== null) {
        window.clearTimeout(historyStatusTimerRef.current)
      }
      if (historyRecomputeTimerRef.current !== null) {
        window.clearTimeout(historyRecomputeTimerRef.current)
      }
    }
  }, [])

  const scheduleHistoryRecompute = useCallback(
    (contextVersion: number, expectedSymbol: string, expectedTimeframe: string) => {
      if (realtimeSessionId) return
      if (historyRecomputeTimerRef.current !== null) {
        window.clearTimeout(historyRecomputeTimerRef.current)
      }
      historyRecomputeTimerRef.current = window.setTimeout(() => {
        historyRecomputeTimerRef.current = null
        const latestState = useAppStore.getState()
        if (
          historyContextVersionRef.current !== contextVersion ||
          latestState.symbol !== expectedSymbol ||
          latestState.timeframe !== expectedTimeframe
        ) {
          return
        }
        showHistoryStatus('loading', 'Recalculating loaded history...')
        void runBacktest({
          symbol: expectedSymbol,
          timeframe: expectedTimeframe,
          historyScope: 'loaded',
          silent: true,
          background: true,
        })
          .then((didRun) => {
            if (!didRun) {
              showHistoryStatus('idle', '')
              return
            }
            const afterState = useAppStore.getState()
            if (
              historyContextVersionRef.current !== contextVersion ||
              afterState.symbol !== expectedSymbol ||
              afterState.timeframe !== expectedTimeframe
            ) {
              return
            }
            showHistoryStatus('done', 'History recalculated', 1600)
          })
          .catch(() => {
            const afterState = useAppStore.getState()
            if (
              historyContextVersionRef.current !== contextVersion ||
              afterState.symbol !== expectedSymbol ||
              afterState.timeframe !== expectedTimeframe
            ) {
              return
            }
            showHistoryStatus('error', 'History recalculation failed. Retry Compile.', 2600)
          })
      }, 650)
    },
    [realtimeSessionId, showHistoryStatus]
  )

  useEffect(() => {
    if (!chartViewRange) return
    const timer = window.setTimeout(() => {
      setChartViewRange(null)
    }, 200)
    return () => window.clearTimeout(timer)
  }, [chartViewRange, setChartViewRange])

  useEffect(() => {
    const cached = peekCachedSymbols()
    if (cached && cached.length > 0) {
      setSymbolOptions(cached)
      if (!cached.includes(symbol)) {
        setSymbol(cached[0])
      }
    }

    if (!showSymbolModal) {
      return
    }

    let cancelled = false
    void loadSymbols({ maxAgeMs: 60 * 1000 })
      .then((next) => {
        if (cancelled || next.length === 0) return
        setSymbolOptions(next)
        if (!next.includes(useAppStore.getState().symbol)) {
          setSymbol(next[0])
        }
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [setSymbol, showSymbolModal, symbol])

  const handleRequestMoreHistory = useCallback(
    async ({ earliestTime }: HistoryRequest): Promise<HistoryLoadResult> => {
      const contextVersion = historyContextVersionRef.current
      const expectedSymbol = symbol
      const expectedTimeframe = timeframe
      const expectedSessionId = realtimeSessionId
      const endTime = earliestTime - 1
      const timeframeMs = timeframeToMs(expectedTimeframe)
      const requestHistoryBatch = async () => {
        const primaryRes = await api.getData(expectedSymbol, expectedTimeframe, undefined, endTime, 1000)
        const currentBars = useAppStore.getState().bars
        const primaryMerge = mergePrependedHistory(currentBars, primaryRes.bars || [], {
          timeframe: expectedTimeframe,
        })
        if (
          primaryMerge.status !== 'invalid' ||
          !timeframeMs ||
          expectedTimeframe.endsWith('M')
        ) {
          return primaryMerge
        }

        const startTime = endTime - timeframeMs * 1000
        const fallbackRes = await api.getData(
          expectedSymbol,
          expectedTimeframe,
          startTime,
          endTime,
          1000
        )
        return mergePrependedHistory(useAppStore.getState().bars, fallbackRes.bars || [], {
          timeframe: expectedTimeframe,
        })
      }
      try {
        showHistoryStatus('loading', 'Loading deeper history...')
        if (realtimeSessionId) {
          const mergeResult = await requestHistoryBatch()
          const latestState = useAppStore.getState()
          if (
            historyContextVersionRef.current !== contextVersion ||
            latestState.symbol !== expectedSymbol ||
            latestState.timeframe !== expectedTimeframe ||
            latestState.realtimeSessionId !== expectedSessionId
          ) {
            return { kind: 'rejected' }
          }
          if (mergeResult.status === 'invalid') {
            showHistoryStatus('error', 'History boundary mismatch. No contiguous older bars found.', 2600)
            return { kind: 'rejected' }
          }
          if (mergeResult.status === 'empty') {
            showHistoryStatus('done', 'No more history available', 1600)
            return { kind: 'exhausted' }
          }

          const historyRes = await api.realtimeHistory({
            session_id: realtimeSessionId,
            history: mergeResult.merged,
          })
          const afterHistoryState = useAppStore.getState()
          if (
            historyContextVersionRef.current !== contextVersion ||
            afterHistoryState.symbol !== expectedSymbol ||
            afterHistoryState.timeframe !== expectedTimeframe ||
            afterHistoryState.realtimeSessionId !== expectedSessionId
          ) {
            return { kind: 'rejected' }
          }

          setBars(mergeResult.merged)
          applyRealtimeSnapshot(historyRes.snapshot)
          const latest = useAppStore.getState().result
          if (latest) {
            useAppStore.getState().setResult({
              ...latest,
              sourceBarIndexOffset: 0,
              barsContextLength: mergeResult.merged.length,
              performance: {
                compile: historyRes.performance?.compile ?? latest.performance?.compile,
                runtime: historyRes.performance?.runtime ?? latest.performance?.runtime,
              },
            })
          }
          showHistoryStatus('done', `Loaded ${mergeResult.added} bars`, 1800)
          return { kind: 'loaded', added: mergeResult.added }
        }

        const mergeResult = await requestHistoryBatch()
        const latestState = useAppStore.getState()
        if (
          historyContextVersionRef.current !== contextVersion ||
          latestState.symbol !== expectedSymbol ||
          latestState.timeframe !== expectedTimeframe
        ) {
          return { kind: 'rejected' }
        }
        if (mergeResult.status === 'invalid') {
          showHistoryStatus('error', 'History boundary mismatch. No contiguous older bars found.', 2600)
          return { kind: 'rejected' }
        }
        if (mergeResult.status === 'loaded') {
          setBars(mergeResult.merged)
          showHistoryStatus('done', `Loaded ${mergeResult.added} bars`, 1200)
          scheduleHistoryRecompute(contextVersion, expectedSymbol, expectedTimeframe)
          return { kind: 'loaded', added: mergeResult.added }
        }
        showHistoryStatus('done', 'No more history available', 1600)
        return { kind: 'exhausted' }
      } catch {
        showHistoryStatus('error', 'History load failed. Retry scrolling.', 2600)
        return { kind: 'rejected' }
      }
    },
    [
      symbol,
      timeframe,
      setBars,
      realtimeSessionId,
      applyRealtimeSnapshot,
      showHistoryStatus,
      scheduleHistoryRecompute,
    ]
  )

  return (
    <div className="relative h-full w-full overflow-hidden rounded-[28px] bg-[hsl(var(--chart-bg))]">
      {showToolbar && (
        <div className="shell-panel absolute left-4 top-4 z-30 flex items-center gap-2 rounded-2xl px-3 py-2">
          <button
            type="button"
            onClick={() => setShowSymbolModal(true)}
            className="flex items-center gap-2 rounded-xl px-2 py-1.5 text-xs font-medium text-foreground transition hover:bg-secondary/80"
            aria-label="Select symbol"
          >
            <span>{symbol}</span>
            <Search size={12} className="text-muted-foreground" />
          </button>
          <div className="w-px h-4 bg-border" />
          <TimeframeSelector value={timeframe} onChange={setTimeframe} />
        </div>
      )}
      <Suspense
        fallback={
          <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
            Loading chart engine...
          </div>
        }
      >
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
          barIndexOffset={effectiveBarIndexOffset}
          onRequestMoreHistory={handleRequestMoreHistory}
        />
      </Suspense>
      {historyStatus !== 'idle' && (
        <div className="pointer-events-none absolute right-4 top-4 z-30">
          <div
            className={`shell-panel-soft rounded-2xl px-3 py-2 text-xs shadow-[0_10px_28px_hsl(var(--shadow)/0.2)] ${
              historyStatus === 'error'
                ? 'border border-[hsl(var(--tv-red)/0.35)] text-[hsl(var(--tv-red))]'
                : historyStatus === 'done'
                  ? 'border border-[hsl(var(--tv-blue)/0.35)] text-foreground'
                  : 'border border-[hsl(var(--primary)/0.35)] text-foreground'
            }`}
          >
            <div className="flex items-center gap-2">
              {historyStatus === 'loading' && (
                <span className="h-3.5 w-3.5 rounded-full border-2 border-primary/35 border-t-primary animate-spin" />
              )}
              {historyStatus === 'done' && (
                <span className="h-2.5 w-2.5 rounded-full bg-[hsl(var(--tv-blue))]" />
              )}
              {historyStatus === 'error' && (
                <span className="h-2.5 w-2.5 rounded-full bg-[hsl(var(--tv-red))]" />
              )}
              <span>{historyStatusText}</span>
            </div>
          </div>
        </div>
      )}
      {showStatusLine && (
        <div
          className={`shell-panel-soft absolute left-4 ${showToolbar ? 'top-[76px]' : 'top-4'} z-20 max-w-[72%] rounded-2xl px-3 py-2 text-[12px] text-foreground`}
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
