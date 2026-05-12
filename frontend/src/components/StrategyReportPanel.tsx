import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { shallow } from 'zustand/shallow'
import { buildStrategyReportModel, formatRangeLabel, type ReportRangeKey } from '../lib/strategyReport'
import { mergeSyminfo } from '../lib/syminfo'
import {
  readUserSettings,
  updateUserSettings,
  type StrategyReportMetricsTab,
  type StrategyReportSubTab,
} from '../lib/userSettings'
import { useAppStore } from '../store/appStore'
import type { OverviewLayers } from './strategyReport/StrategyReportCharts'
import StrategyReportTradesTable from './strategyReport/StrategyReportTradesTable'
import StrategyReportHeader from './strategyReport/StrategyReportHeader'
import StrategyReportMetricsView from './strategyReport/StrategyReportMetricsView'
import {
  buildBenchmarkRows,
  buildCapitalUsageRows,
  buildDrawdownRows,
  buildMarginRows,
  buildPerformanceRows,
  buildRiskRows,
  buildRunupRows,
  buildTradeDetailRows,
} from './strategyReport/buildReportRows'
import {
  formatDateInputValue,
  normalizeTimeMs,
  parseDateInputRange,
} from './strategyReport/reportPanelRange'
import { buildFocusedTradeChartRange } from './strategyReport/reportPanelFocus'
import { buildBacktestRunStatusText } from './strategyReport/reportPanelState'
import { buildStrategyReportSummaryCards } from './strategyReport/reportPanelSummary'
import { useStrategyReportBacktest } from './strategyReport/useStrategyReportBacktest'

const initialStrategyReportSettings = readUserSettings().strategyReport

export default function StrategyReportPanel() {
  const [subTab, setSubTab] = useState<StrategyReportSubTab>(
    () => initialStrategyReportSettings?.subTab ?? 'metrics'
  )
  const [metricsTab, setMetricsTab] = useState<StrategyReportMetricsTab>(
    () => initialStrategyReportSettings?.metricsTab ?? 'overview'
  )
  const [rangeKey, setRangeKey] = useState<ReportRangeKey>('chart')
  const [isRangeMenuOpen, setIsRangeMenuOpen] = useState(false)
  const [isCustomRangeOpen, setIsCustomRangeOpen] = useState(false)
  const [customRange, setCustomRange] = useState<{ from: number; to: number } | null>(null)
  const [customRangeDraft, setCustomRangeDraft] = useState({ from: '', to: '' })
  const [chartLayers, setChartLayers] = useState<OverviewLayers>({
    equity: true,
    buyHold: false,
    pnlBars: true,
    drawdown: true,
  })
  const rangeMenuRef = useRef<HTMLDivElement>(null)

  const {
    backtestEngine,
    bars,
    chartViewRange,
    code,
    currentScript,
    inputValues,
    irId,
    isLoading,
    marketSyminfo,
    result,
    runBarsCount,
    runMode,
    runStartedAt,
    setAiBacktestContext,
    setChartViewRange,
    scriptMetadata,
    symbol,
    strategyProperties,
    timeframe,
  } = useAppStore(
    (state) => ({
      backtestEngine: state.backtestEngine,
      bars: state.bars,
      chartViewRange: state.chartViewRange,
      code: state.code,
      currentScript: state.currentScript,
      inputValues: state.inputValues,
      irId: state.irId,
      isLoading: state.isLoading,
      marketSyminfo: state.marketSyminfo,
      result: state.result,
      runBarsCount: state.runBarsCount,
      runMode: state.runMode,
      runStartedAt: state.runStartedAt,
      setAiBacktestContext: state.setAiBacktestContext,
      setChartViewRange: state.setChartViewRange,
      scriptMetadata: state.scriptMetadata,
      symbol: state.symbol,
      strategyProperties: state.strategyProperties,
      timeframe: state.timeframe,
    }),
    shallow
  )

  const syminfo = useMemo(
    () => mergeSyminfo(marketSyminfo ?? null, result?.syminfo ?? null),
    [marketSyminfo, result?.syminfo]
  )
  const currency = syminfo?.currency || strategyProperties?.baseCurrency || 'USD'
  const {
    now,
    reportRunState,
    reportRunStatusText,
    runReportBacktestForSelection,
  } = useStrategyReportBacktest({
    backtestEngine,
    bars,
    chartViewRange,
    code,
    currency,
    customRange,
    inputValues,
    irId,
    isLoading,
    result,
    setRangeKey,
    strategyProperties,
    symbol,
    timeframe,
  })

  useEffect(() => {
    if (!isRangeMenuOpen) return
    const handlePointerDown = (event: MouseEvent) => {
      if (!rangeMenuRef.current?.contains(event.target as Node)) {
        setIsRangeMenuOpen(false)
      }
    }
    window.addEventListener('mousedown', handlePointerDown)
    return () => window.removeEventListener('mousedown', handlePointerDown)
  }, [isRangeMenuOpen])

  useEffect(() => {
    if (rangeKey === 'chart' && !chartViewRange && bars.length > 0 && !reportRunState.result) {
      setRangeKey('all')
    }
  }, [bars.length, chartViewRange, rangeKey, reportRunState.result])

  useEffect(() => {
    updateUserSettings({
      strategyReport: {
        subTab,
        metricsTab,
      },
    })
  }, [metricsTab, subTab])
  const effectiveReportBars = reportRunState.bars ?? bars
  const effectiveReportResult = reportRunState.result ?? result
  const availableRange = useMemo(() => {
    const first = bars[0] ? normalizeTimeMs(bars[0].time) : null
    const last = bars.length > 0 ? normalizeTimeMs(bars[bars.length - 1].time) : null
    return { first, last }
  }, [bars])
  const report = useMemo(
    () =>
      buildStrategyReportModel({
        bars: effectiveReportBars,
        chartViewRange: reportRunState.result ? null : chartViewRange,
        customRange,
        currency,
        rangeKey,
        result: effectiveReportResult,
        strategyProperties,
      }),
    [
      chartViewRange,
      customRange,
      currency,
      effectiveReportBars,
      effectiveReportResult,
      rangeKey,
      reportRunState.result,
      strategyProperties,
    ]
  )

  const rangeLabel = useMemo(() => formatRangeLabel(report.range), [report.range])
  useEffect(() => {
    setAiBacktestContext(
      effectiveReportResult
        ? {
            result: effectiveReportResult,
            symbol,
            timeframe,
            rangeLabel,
            updatedAt: Date.now(),
          }
        : null
    )
  }, [
    effectiveReportResult,
    rangeLabel,
    setAiBacktestContext,
    symbol,
    timeframe,
  ])
  const scriptName = currentScript?.name || 'Script Report'
  const runStatusText = useMemo(
    () =>
      buildBacktestRunStatusText({
        isLoading,
        now,
        runBarsCount,
        runMode,
        runStartedAt,
      }),
    [isLoading, now, runBarsCount, runMode, runStartedAt]
  )
  const applyRangeSelection = useCallback(
    (nextRangeKey: ReportRangeKey, nextCustomRange?: { from: number; to: number } | null) => {
      setRangeKey(nextRangeKey)
      setIsCustomRangeOpen(false)
      setIsRangeMenuOpen(false)
      void runReportBacktestForSelection(nextRangeKey, nextCustomRange)
    },
    [runReportBacktestForSelection]
  )

  const openCustomRangeEditor = useCallback(() => {
    const fallbackFrom = customRange?.from ?? report.range?.from ?? availableRange.first ?? Date.now()
    const fallbackTo = customRange?.to ?? report.range?.to ?? availableRange.last ?? fallbackFrom
    setCustomRangeDraft({
      from: formatDateInputValue(fallbackFrom),
      to: formatDateInputValue(fallbackTo),
    })
    setIsCustomRangeOpen(true)
  }, [availableRange.first, availableRange.last, customRange?.from, customRange?.to, report.range?.from, report.range?.to])

  const applyCustomRange = useCallback(() => {
    const nextRange = parseDateInputRange(customRangeDraft)
    if (!nextRange) return
    setCustomRange(nextRange)
    applyRangeSelection('custom', nextRange)
  }, [applyRangeSelection, customRangeDraft])

  const handleFocusTrade = useCallback(
    (entryIndex: number | null, exitIndex: number | null) => {
      const focusRange = buildFocusedTradeChartRange(bars, entryIndex, exitIndex)
      if (!focusRange) return
      setChartViewRange(focusRange)
      setRangeKey('chart')
    },
    [bars, setChartViewRange]
  )

  const performanceRows = useMemo(() => buildPerformanceRows(report), [report])
  const benchmarkRows = useMemo(() => buildBenchmarkRows(report), [report])
  const riskRows = useMemo(() => buildRiskRows(report), [report])
  const tradeDetailRows = useMemo(() => buildTradeDetailRows(report), [report])
  const capitalUsageRows = useMemo(() => buildCapitalUsageRows(report), [report])
  const marginRows = useMemo(() => buildMarginRows(report), [report])
  const runupRows = useMemo(() => buildRunupRows(report), [report])
  const drawdownRows = useMemo(() => buildDrawdownRows(report), [report])

  const summaryCards = useMemo(() => buildStrategyReportSummaryCards(report), [report])
  const scriptKind = (scriptMetadata?.kind ?? '').toLowerCase()
  const isTradeableStrategy = !scriptKind || scriptKind === 'strategy'
  const showNoTradesNotice =
    isTradeableStrategy &&
    Boolean(result) &&
    !isLoading &&
    report.hasData &&
    report.summary.totalTrades === 0

  return (
    <div className="flex h-full flex-col bg-transparent">
      <StrategyReportHeader
        applyCustomRange={applyCustomRange}
        applyRangeSelection={applyRangeSelection}
        customRangeDraft={customRangeDraft}
        isCustomRangeOpen={isCustomRangeOpen}
        isRangeMenuOpen={isRangeMenuOpen}
        metricsTab={metricsTab}
        openCustomRangeEditor={openCustomRangeEditor}
        rangeKey={rangeKey}
        rangeLabel={rangeLabel}
        rangeMenuRef={rangeMenuRef}
        reportRunStatusText={reportRunStatusText}
        runStatusText={runStatusText}
        setCustomRangeDraft={setCustomRangeDraft}
        setIsCustomRangeOpen={setIsCustomRangeOpen}
        setIsRangeMenuOpen={setIsRangeMenuOpen}
        setMetricsTab={setMetricsTab}
        setSubTab={setSubTab}
        scriptName={scriptName}
        subTab={subTab}
      />

      {!isTradeableStrategy ? (
        <div className="flex flex-1 items-center justify-center px-6 text-center">
          <div className="max-w-xl rounded-[18px] border border-border/80 bg-[hsl(var(--surface-soft)/0.3)] px-8 py-10">
            <div className="text-lg font-semibold text-foreground">This script is an indicator</div>
            <div className="mt-2 text-sm leading-6 text-muted-foreground">
              Indicator scripts can draw plots on the chart, but they do not create strategy trades,
              P&L, drawdown, or profit factor. Open a script declared with strategy() to run a
              performance backtest.
            </div>
          </div>
        </div>
      ) : !report.hasData ? (
        <div className="flex flex-1 items-center justify-center px-6 text-center">
          <div className="rounded-[18px] border border-dashed border-border/80 bg-[hsl(var(--surface-soft)/0.3)] px-8 py-10">
              <div className="text-lg font-semibold text-foreground">Script report is empty</div>
          </div>
        </div>
      ) : subTab === 'metrics' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {showNoTradesNotice ? (
            <div className="mx-4 mt-3 rounded-lg border border-[hsl(var(--tv-amber)/0.28)] bg-[hsl(var(--tv-amber)/0.08)] px-4 py-3 text-xs leading-5 text-[hsl(var(--tv-amber))]">
              No strategy trades were generated for the selected symbol, timeframe and inputs.
              The script compiled and ran, but its entry conditions did not fire in this history window.
            </div>
          ) : null}
          <StrategyReportMetricsView
            benchmarkRows={benchmarkRows}
            capitalUsageRows={capitalUsageRows}
            chartLayers={chartLayers}
            drawdownRows={drawdownRows}
            marginRows={marginRows}
            metricsTab={metricsTab}
            performanceRows={performanceRows}
            report={report}
            riskRows={riskRows}
            runupRows={runupRows}
            setChartLayers={setChartLayers}
            summaryCards={summaryCards}
            tradeDetailRows={tradeDetailRows}
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-hidden p-3.5">
          <StrategyReportTradesTable
            bars={bars}
            baseCapital={report.baseCapital}
            currency={report.currency}
            onFocusTrade={handleFocusTrade}
            rangeLabel={rangeLabel}
            trades={report.filteredTrades}
          />
        </div>
      )}
    </div>
  )
}
