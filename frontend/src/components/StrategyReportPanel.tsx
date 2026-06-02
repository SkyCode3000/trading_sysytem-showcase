import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { shallow } from 'zustand/shallow'
import { useI18n } from '../i18n'
import { buildStrategyReportModel, formatRangeLabel, type ReportRangeKey } from '../lib/strategyReport'
import { mergeSyminfo } from '../lib/syminfo'
import {
  readUserSettings,
  updateUserSettings,
  type StrategyReportMetricsTab,
  type StrategyReportSubTab,
} from '../lib/userSettings'
import { useAppStore } from '../store/appStore'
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
  const { t } = useI18n()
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
    t,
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
  const scriptName = currentScript?.name || t('report.scriptFallback')
  const runStatusText = useMemo(
    () =>
      buildBacktestRunStatusText({
        isLoading,
        now,
        runBarsCount,
        runMode,
        runStartedAt,
        t,
      }),
    [isLoading, now, runBarsCount, runMode, runStartedAt, t]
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
      const focusRange = buildFocusedTradeChartRange(effectiveReportBars, entryIndex, exitIndex)
      if (!focusRange) return
      setChartViewRange(focusRange)
      setRangeKey('chart')
    },
    [effectiveReportBars, setChartViewRange]
  )

  const performanceRows = useMemo(() => buildPerformanceRows(report, t), [report, t])
  const benchmarkRows = useMemo(() => buildBenchmarkRows(report, t), [report, t])
  const riskRows = useMemo(() => buildRiskRows(report, t), [report, t])
  const tradeDetailRows = useMemo(() => buildTradeDetailRows(report, t), [report, t])
  const capitalUsageRows = useMemo(() => buildCapitalUsageRows(report, t), [report, t])
  const marginRows = useMemo(() => buildMarginRows(report, t), [report, t])
  const runupRows = useMemo(() => buildRunupRows(report, t), [report, t])
  const drawdownRows = useMemo(() => buildDrawdownRows(report, t), [report, t])

  const summaryCards = useMemo(() => buildStrategyReportSummaryCards(report, t), [report, t])
  const scriptKind = (scriptMetadata?.kind ?? '').toLowerCase()
  const isTradeableStrategy = !scriptKind || scriptKind === 'strategy'
  const showNoTradesNotice =
    isTradeableStrategy &&
    Boolean(result) &&
    !isLoading &&
    report.hasData &&
    report.summary.totalTrades === 0 &&
    (report.summary.openTradesCount ?? 0) === 0 &&
    Math.abs(report.summary.openPnl ?? 0) < 1e-9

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
        t={t}
      />

      {!isTradeableStrategy ? (
        <div className="flex flex-1 items-center justify-center px-6 text-center">
          <div className="max-w-[460px] rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.22)] px-5 py-5">
            <div className="text-base font-semibold text-foreground">{t('report.empty.indicatorTitle')}</div>
            <div className="mt-2 text-sm leading-6 text-muted-foreground">
              {t('report.empty.indicatorCopy')}
            </div>
          </div>
        </div>
      ) : !report.hasData ? (
        <div className="flex flex-1 items-center justify-center px-6 text-center">
          <div className="rounded-[18px] border border-dashed border-border/80 bg-[hsl(var(--surface-soft)/0.3)] px-8 py-10">
              <div className="text-lg font-semibold text-foreground">{t('report.empty.title')}</div>
          </div>
        </div>
      ) : subTab === 'metrics' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {showNoTradesNotice ? (
            <div className="mx-4 mt-3 rounded-lg border border-[hsl(var(--tv-amber)/0.28)] bg-[hsl(var(--tv-amber)/0.08)] px-4 py-3 text-xs leading-5 text-[hsl(var(--tv-amber))]">
              {t('report.empty.noTradesNotice')}
            </div>
          ) : null}
          <StrategyReportMetricsView
            benchmarkRows={benchmarkRows}
            capitalUsageRows={capitalUsageRows}
            drawdownRows={drawdownRows}
            marginRows={marginRows}
            metricsTab={metricsTab}
            performanceRows={performanceRows}
            report={report}
            riskRows={riskRows}
            runupRows={runupRows}
            summaryCards={summaryCards}
            t={t}
            tradeDetailRows={tradeDetailRows}
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-hidden p-3.5">
          <StrategyReportTradesTable
            bars={effectiveReportBars}
            baseCapital={report.baseCapital}
            currency={report.currency}
            onFocusTrade={handleFocusTrade}
            rangeLabel={rangeLabel}
            resultBarIndexContext={effectiveReportResult}
            trades={report.filteredTrades}
          />
        </div>
      )}
    </div>
  )
}
