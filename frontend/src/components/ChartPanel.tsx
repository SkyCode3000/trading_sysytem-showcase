import {
  Suspense,
  lazy,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { useI18n } from '../i18n'
import { loadSymbols, peekCachedSymbols } from '../lib/marketMetadata'
import { useAppStore } from '../store/appStore'
import { shallow } from 'zustand/shallow'
import { DEFAULT_STYLE_SETTINGS } from '../store/appStore'
import { formatPriceValue, resolveMainPriceFormat } from './chartCanvas/priceFormat'
import { mergeSyminfo } from '../lib/syminfo'
import SymbolSearchModal from './SymbolSearchModal'
import {
  buildStatusLineInputs,
  buildStatusLineValues,
  resolveStatusLineFormat,
} from './chartPanelStatusLine'
import { ChartHistoryStatusToast, ChartPanelToolbar, ChartStatusLineOverlay } from './ChartPanelOverlays'
import { StrategyXRayChartOverlay } from './StrategyXRayChartOverlay'
import { useChartHistoryPaging } from './useChartHistoryPaging'

const ChartCanvas = lazy(() => import('./ChartCanvas'))

type ChartPanelProps = {
  showToolbar?: boolean
}

export default function ChartPanel({ showToolbar = false }: ChartPanelProps) {
  const { t } = useI18n()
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
    strategyXRay,
    setStrategyXRay,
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
      strategyXRay: state.strategyXRay,
      setStrategyXRay: state.setStrategyXRay,
    }),
    shallow
  )
  const [symbolOptions, setSymbolOptions] = useState<string[]>(
    () => peekCachedSymbols() ?? ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT']
  )
  const [showSymbolModal, setShowSymbolModal] = useState(false)
  const deferredInputValues = useDeferredValue(inputValues)
  const deferredPlotDefinitions = useDeferredValue(result?.plotDefinitions)
  const deferredPlots = useDeferredValue(result?.plots)
  const { historyStatus, historyStatusText, handleRequestMoreHistory } = useChartHistoryPaging({
    symbol,
    timeframe,
    realtimeSessionId,
    setBars,
    applyRealtimeSnapshot,
  })

  const effectiveStyleSettings = styleSettings || DEFAULT_STYLE_SETTINGS
  const syminfo = useMemo(
    () => mergeSyminfo(marketSyminfo ?? null, result?.syminfo ?? null),
    [marketSyminfo, result?.syminfo]
  )
  const mainPriceFormat = useMemo(
    () => resolveMainPriceFormat(syminfo, bars),
    [syminfo, bars]
  )
  const statusLineFormat = useMemo(
    () => resolveStatusLineFormat(mainPriceFormat, effectiveStyleSettings.precision),
    [effectiveStyleSettings.precision, mainPriceFormat]
  )
  const formatValue = useCallback(
    (value: number) => formatPriceValue(value, statusLineFormat),
    [statusLineFormat]
  )
  const showInputValuesInStatusLine = effectiveStyleSettings.inputsInStatusLine
  const showPlotValuesInStatusLine = effectiveStyleSettings.valuesInStatusLine
  const statusLineInputs = useMemo(
    () => buildStatusLineInputs(showInputValuesInStatusLine, inputsSchema, deferredInputValues),
    [deferredInputValues, inputsSchema, showInputValuesInStatusLine]
  )
  const statusLineValues = useMemo(
    () => buildStatusLineValues(showPlotValuesInStatusLine, deferredPlotDefinitions, deferredPlots, formatValue),
    [deferredPlotDefinitions, deferredPlots, formatValue, showPlotValuesInStatusLine]
  )
  const effectiveBarIndexOffset = useMemo(() => {
    const sourceOffset = result?.sourceBarIndexOffset ?? 0
    const resultBarsContextLength = result?.barsContextLength ?? bars.length
    const prependShift = Math.max(0, bars.length - resultBarsContextLength)
    return sourceOffset + prependShift
  }, [bars.length, result?.barsContextLength, result?.sourceBarIndexOffset])

  useEffect(() => {
    if (!chartViewRange) return
    const timer = window.setTimeout(() => {
      setChartViewRange(null)
    }, 650)
    return () => window.clearTimeout(timer)
  }, [chartViewRange, setChartViewRange])

  useEffect(() => {
    const cached = peekCachedSymbols()
    if (cached && cached.length > 0) {
      setSymbolOptions(cached)
      if (!cached.includes(useAppStore.getState().symbol)) {
        setSymbol(cached[0])
      }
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
  }, [setSymbol])

  return (
    <div className="relative h-full w-full overflow-hidden rounded-lg bg-[hsl(var(--chart-bg))]">
      {showToolbar && (
        <ChartPanelToolbar
          symbol={symbol}
          timeframe={timeframe}
          onOpenSymbolModal={() => setShowSymbolModal(true)}
          onTimeframeChange={setTimeframe}
        />
      )}
      <Suspense
        fallback={
          <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
            {t('chart.loadingEngine')}
          </div>
        }
      >
        <ChartCanvas
          key={`${symbol}:${timeframe}`}
          bars={bars}
          result={result}
          strategyXRay={strategyXRay}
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
      <ChartHistoryStatusToast status={historyStatus} text={historyStatusText} />
      <ChartStatusLineOverlay
        showToolbar={showToolbar}
        showInputs={effectiveStyleSettings.inputsInStatusLine}
        showValues={effectiveStyleSettings.valuesInStatusLine}
        inputs={statusLineInputs}
        values={statusLineValues}
      />
      <StrategyXRayChartOverlay
        snapshot={strategyXRay}
        symbol={symbol}
        timeframe={timeframe}
        onClose={() => setStrategyXRay(null)}
      />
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
