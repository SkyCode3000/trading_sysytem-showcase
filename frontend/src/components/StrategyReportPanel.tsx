import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { shallow } from 'zustand/shallow'
import { runStrategyReportBacktest } from '../lib/reportBacktest'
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
import {
  EMPTY_REPORT_RUN_STATE,
  buildBacktestRunStatusText,
  buildReportRunStatusText,
  type ReportRunState,
} from './strategyReport/reportPanelState'
import { buildStrategyReportSummaryCards } from './strategyReport/reportPanelSummary'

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
  const [reportRunState, setReportRunState] = useState<ReportRunState>(EMPTY_REPORT_RUN_STATE)
  const [now, setNow] = useState(() => Date.now())
  const rangeMenuRef = useRef<HTMLDivElement>(null)
  const reportRunControllerRef = useRef<AbortController | null>(null)

  const {
    backtestEngine,
    bars,
    chartViewRange,
    code,
    currentStrategy,
    inputValues,
    irId,
    isLoading,
    marketSyminfo,
    result,
    runBarsCount,
    runMode,
    runStartedAt,
    setChartViewRange,
    symbol,
    strategyProperties,
    timeframe,
  } = useAppStore(
    (state) => ({
      backtestEngine: state.backtestEngine,
      bars: state.bars,
      chartViewRange: state.chartViewRange,
      code: state.code,
      currentStrategy: state.currentStrategy,
      inputValues: state.inputValues,
      irId: state.irId,
      isLoading: state.isLoading,
      marketSyminfo: state.marketSyminfo,
      result: state.result,
      runBarsCount: state.runBarsCount,
      runMode: state.runMode,
      runStartedAt: state.runStartedAt,
      setChartViewRange: state.setChartViewRange,
      symbol: state.symbol,
      strategyProperties: state.strategyProperties,
      timeframe: state.timeframe,
    }),
    shallow
  )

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
    if (!isLoading && reportRunState.status !== 'running') return
    const timer = window.setInterval(() => {
      setNow(Date.now())
    }, 200)
    return () => window.clearInterval(timer)
  }, [isLoading, reportRunState.status])

  useEffect(() => {
    return () => {
      reportRunControllerRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    updateUserSettings({
      strategyReport: {
        subTab,
        metricsTab,
      },
    })
  }, [metricsTab, subTab])

  useEffect(() => {
    reportRunControllerRef.current?.abort()
    reportRunControllerRef.current = null
    setReportRunState(EMPTY_REPORT_RUN_STATE)
  }, [result?.runId, result?.runHash, symbol, timeframe])

  const syminfo = useMemo(
    () => mergeSyminfo(marketSyminfo ?? null, result?.syminfo ?? null),
    [marketSyminfo, result?.syminfo]
  )
  const currency = syminfo?.currency || strategyProperties?.baseCurrency || 'USD'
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
  const strategyName = currentStrategy?.name || 'Script Report'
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
  const reportRunStatusText = useMemo(
    () => buildReportRunStatusText(reportRunState, now),
    [now, reportRunState]
  )
  const runReportBacktestForSelection = useCallback(
    async (nextRangeKey: ReportRangeKey, nextCustomRange?: { from: number; to: number } | null) => {
      if (!bars.length || !result) {
        setReportRunState(EMPTY_REPORT_RUN_STATE)
        return
      }
      if (nextRangeKey === 'all') {
        reportRunControllerRef.current?.abort()
        reportRunControllerRef.current = null
        setReportRunState(EMPTY_REPORT_RUN_STATE)
        return
      }
      if (nextRangeKey === 'chart' && !chartViewRange) {
        setRangeKey('all')
        reportRunControllerRef.current?.abort()
        reportRunControllerRef.current = null
        setReportRunState(EMPTY_REPORT_RUN_STATE)
        return
      }

      const preview = buildStrategyReportModel({
        bars,
        chartViewRange,
        customRange: nextCustomRange ?? customRange,
        currency,
        rangeKey: nextRangeKey,
        result,
        strategyProperties,
      })
      if (!preview.range) {
        setReportRunState((prev) => ({
          ...prev,
          status: 'error',
          error: 'Selected range has no bars to backtest.',
          label: null,
          startedAt: null,
        }))
        return
      }
      const previewRange = preview.range

      const selectedBars = bars.slice(previewRange.fromIndex, previewRange.toIndex + 1)
      if (selectedBars.length === 0) {
        setReportRunState((prev) => ({
          ...prev,
          status: 'error',
          error: 'Selected range has no bars to backtest.',
          label: previewRange.label,
          startedAt: null,
        }))
        return
      }

      reportRunControllerRef.current?.abort()
      const controller = new AbortController()
      reportRunControllerRef.current = controller
      setReportRunState((prev) => ({
        ...prev,
        status: 'running',
        error: null,
        label: preview.range?.label ?? null,
        startedAt: Date.now(),
      }))

      try {
        const nextResult = await runStrategyReportBacktest({
          irId,
          code,
          symbol,
          timeframe,
          range: { from: previewRange.from, to: previewRange.to },
          bars: selectedBars,
          inputs: inputValues,
          engine: backtestEngine,
          strategyProperties,
          signal: controller.signal,
        })
        if (reportRunControllerRef.current !== controller) return
        setReportRunState({
          status: 'idle',
          bars: selectedBars,
          result: nextResult,
          label: previewRange.label,
          error: null,
          startedAt: null,
        })
      } catch (error) {
        if (
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          (error as { code?: string }).code === 'REQUEST_CANCELED'
        ) {
          return
        }
        if (reportRunControllerRef.current !== controller) return
        setReportRunState((prev) => ({
          ...prev,
          status: 'error',
          error: error instanceof Error ? error.message : 'Report recalculation failed.',
          startedAt: null,
        }))
      } finally {
        if (reportRunControllerRef.current === controller) {
          reportRunControllerRef.current = null
        }
      }
    },
    [
      backtestEngine,
      bars,
      chartViewRange,
      code,
      currency,
      customRange,
      inputValues,
      irId,
      result,
      strategyProperties,
      symbol,
      timeframe,
    ]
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
        strategyName={strategyName}
        subTab={subTab}
      />

      {!report.hasData ? (
        <div className="flex flex-1 items-center justify-center px-6 text-center">
          <div className="rounded-[18px] border border-dashed border-border/80 bg-[hsl(var(--surface-soft)/0.3)] px-8 py-10">
              <div className="text-lg font-semibold text-foreground">Script report is empty</div>
          </div>
        </div>
      ) : subTab === 'metrics' ? (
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
