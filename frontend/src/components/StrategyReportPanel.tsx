import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { shallow } from 'zustand/shallow'
import { BarChart3, Calendar, ChevronDown, ListOrdered, RefreshCw } from 'lucide-react'
import { cn } from '../lib/cn'
import { runStrategyReportBacktest } from '../lib/reportBacktest'
import { buildStrategyReportModel, formatRangeLabel, type ReportRangeKey } from '../lib/strategyReport'
import { mergeSyminfo } from '../lib/syminfo'
import {
  readUserSettings,
  updateUserSettings,
  type StrategyReportMetricsTab,
  type StrategyReportSubTab,
} from '../lib/userSettings'
import { useAppStore, type BacktestResult, type OhlcvBar } from '../store/appStore'
import {
  LayerChip,
  PanelCard,
  SectionTable,
} from './strategyReport/reportFormatting'
import {
  formatSignedNumber,
  formatSignedPercent,
  metricTone,
  toneClassName,
} from './strategyReport/reportShared'
import {
  BenchmarkingCard,
  DistributionChart,
  OverviewChart,
  type OverviewLayers,
  ProfitStructureChart,
  WinLossDonut,
} from './strategyReport/StrategyReportCharts'
import StrategyReportTradesTable from './strategyReport/StrategyReportTradesTable'
import Input from './ui/Input'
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

type ReportRunState = {
  status: 'idle' | 'running' | 'error'
  bars: OhlcvBar[] | null
  result: BacktestResult | null
  label: string | null
  error: string | null
  startedAt: number | null
}

const initialStrategyReportSettings = readUserSettings().strategyReport

const EMPTY_REPORT_RUN_STATE: ReportRunState = {
  status: 'idle',
  bars: null,
  result: null,
  label: null,
  error: null,
  startedAt: null,
}

const RANGE_OPTIONS: Array<{ key: ReportRangeKey; label: string }> = [
  { key: 'chart', label: 'Range from chart' },
  { key: '7d', label: 'Last 7 days' },
  { key: '30d', label: 'Last 30 days' },
  { key: '90d', label: 'Last 90 days' },
  { key: '365d', label: 'Last 365 days' },
  { key: 'all', label: 'Entire history' },
]

const normalizeTimeMs = (value?: number | null) => {
  if (!Number.isFinite(value) || (value ?? 0) <= 0) return null
  const next = Number(value)
  return next < 1_000_000_000_000 ? next * 1000 : next
}

const formatDateInputValue = (value?: number | null) => {
  const normalized = normalizeTimeMs(value)
  if (!normalized) return ''
  const date = new Date(normalized)
  const year = date.getFullYear()
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${year}-${month}-${day}`
}

const parseDateInputRange = (draft: { from: string; to: string }) => {
  if (!draft.from || !draft.to) return null
  const from = new Date(`${draft.from}T00:00:00`).getTime()
  const to = new Date(`${draft.to}T23:59:59.999`).getTime()
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null
  return from <= to ? { from, to } : { from: to, to: from }
}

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
  const rangeMenuRef = useRef<HTMLDivElement | null>(null)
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
  const strategyName = currentStrategy?.name || 'Strategy Report'
  const runStatusText = useMemo(() => {
    if (!isLoading) return null
    const elapsedSec =
      typeof runStartedAt === 'number' ? Math.max(0, (now - runStartedAt) / 1000) : 0
    const scopeLabel = runMode === 'loaded' ? 'loaded history' : 'history'
    const barsLabel =
      typeof runBarsCount === 'number' && runBarsCount > 0 ? `${runBarsCount} bars` : null
    return {
      label: `Running backtest on ${scopeLabel}`,
      meta: `${elapsedSec.toFixed(1)}s${barsLabel ? ` • ${barsLabel}` : ''}`,
    }
  }, [isLoading, now, runBarsCount, runMode, runStartedAt])
  const reportRunStatusText = useMemo(() => {
    if (reportRunState.status === 'running') {
      const elapsedSec =
        typeof reportRunState.startedAt === 'number'
          ? Math.max(0, (now - reportRunState.startedAt) / 1000)
          : 0
      return {
        tone: 'running' as const,
        label: 'Recalculating report',
        meta: `${reportRunState.label ?? 'Selected range'} • ${elapsedSec.toFixed(1)}s`,
      }
    }
    if (reportRunState.status === 'error' && reportRunState.error) {
      return {
        tone: 'error' as const,
        label: 'Report recalculation failed',
        meta: reportRunState.error,
      }
    }
    if (reportRunState.result && reportRunState.label) {
      return {
        tone: 'ok' as const,
        label: 'Report backtest updated',
        meta: reportRunState.label,
      }
    }
    return null
  }, [now, reportRunState.error, reportRunState.label, reportRunState.result, reportRunState.startedAt, reportRunState.status])
  const profitableTradesSecondary =
    report.summary.winRate === null
      ? null
      : `${report.summary.winningTrades}/${report.summary.totalTrades}`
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
      if (!bars.length) return
      const anchorIndex = entryIndex ?? exitIndex
      if (anchorIndex === null) return
      const start = entryIndex !== null && exitIndex !== null ? Math.min(entryIndex, exitIndex) : anchorIndex
      const end = entryIndex !== null && exitIndex !== null ? Math.max(entryIndex, exitIndex) : anchorIndex
      const padding = Math.max(8, Math.round((end - start) * 0.2))
      const fromIndex = Math.max(0, start - padding)
      const toIndex = Math.min(bars.length - 1, end + padding)

      let minLow = Infinity
      let maxHigh = -Infinity
      for (let index = fromIndex; index <= toIndex; index += 1) {
        const bar = bars[index]
        if (bar.low < minLow) minLow = bar.low
        if (bar.high > maxHigh) maxHigh = bar.high
      }

      const pad = Number.isFinite(minLow) && Number.isFinite(maxHigh) ? (maxHigh - minLow) * 0.08 : 0
      setChartViewRange({
        from: bars[fromIndex].time,
        to: bars[toIndex].time,
        fromIndex,
        toIndex,
        priceRange:
          Number.isFinite(minLow) && Number.isFinite(maxHigh) && minLow !== maxHigh
            ? { min: minLow - pad, max: maxHigh + pad }
            : undefined,
      })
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

  const summaryCards = useMemo(
    () => [
      {
        label: 'Total P&L',
        value: `${formatSignedNumber(report.summary.netProfit)} ${report.currency}`,
        secondary: formatSignedPercent(report.summary.netProfitPercent),
        tone: metricTone(report.summary.netProfit),
      },
      {
        label: 'Max equity drawdown',
        value: `${report.summary.maxDrawdown.toFixed(2)} ${report.currency}`,
        secondary: formatSignedPercent(-report.summary.maxDrawdownPercent),
        tone: 'loss' as const,
      },
      {
        label: 'Total trades',
        value: report.summary.totalTrades.toLocaleString('en-US'),
        secondary: report.summary.openTradesCount > 0 ? `${report.summary.openTradesCount} open` : null,
        tone: 'default' as const,
      },
      {
        label: 'Profitable trades',
        value: report.summary.winRate === null ? '--' : `${report.summary.winRate.toFixed(2)}%`,
        secondary: profitableTradesSecondary,
        tone: 'default' as const,
      },
      {
        label: 'Profit factor',
        value: report.summary.profitFactor === null ? '--' : report.summary.profitFactor.toFixed(3),
        secondary:
          report.summary.buyHoldPercent === 0 ? null : `vs buy & hold ${formatSignedPercent(report.summary.buyHoldPercent)}`,
        tone: 'default' as const,
      },
    ],
    [profitableTradesSecondary, report]
  )

  const activeTabButtonClass =
    'border-border/80 bg-[hsl(var(--surface-soft)/0.76)] text-foreground shadow-[inset_0_1px_0_hsl(0_0%_100%/0.03)]'
  const inactiveTabButtonClass =
    'border-transparent text-muted-foreground hover:border-border/70 hover:bg-[hsl(var(--surface-soft)/0.38)] hover:text-foreground'
  const metricsTabs: Array<{ key: StrategyReportMetricsTab; label: string }> = [
    { key: 'overview', label: 'Overview' },
    { key: 'performance', label: 'Performance' },
    { key: 'tradesAnalysis', label: 'Trades analysis' },
    { key: 'capital', label: 'Capital efficiency' },
    { key: 'runups', label: 'Run-ups' },
  ]

  return (
    <div className="flex h-full flex-col bg-transparent">
      <div className="border-b border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.54),transparent)] px-4 py-3">
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <div className="rounded-[11px] border border-border/70 bg-[hsl(var(--surface-soft)/0.45)] px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Report
              </div>
              <div className="truncate text-[17px] font-semibold text-foreground">{strategyName}</div>
            </div>
          </div>

          <div className="relative shrink-0 lg:justify-self-end" ref={rangeMenuRef}>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {runStatusText ? (
                <div className="inline-flex h-8 max-w-[190px] shrink-0 items-center gap-1.5 rounded-full border border-[hsl(var(--primary)/0.18)] bg-[hsl(var(--surface-soft)/0.56)] px-2.5 text-[10px] font-medium text-[hsl(var(--primary)/0.9)]">
                  <RefreshCw size={11} className="shrink-0 animate-spin" />
                  <span className="shrink-0 uppercase tracking-[0.08em] text-current/75">Backtest</span>
                  <span className="truncate text-[10px] text-current/72">{runStatusText.meta}</span>
                </div>
              ) : null}
              {reportRunStatusText ? (
                <div
                  className={cn(
                    'inline-flex h-8 max-w-[220px] shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[10px] font-medium',
                    reportRunStatusText.tone === 'running'
                      ? 'border-[hsl(var(--tv-blue)/0.18)] bg-[hsl(var(--surface-soft)/0.56)] text-[hsl(var(--tv-blue)/0.9)]'
                      : reportRunStatusText.tone === 'error'
                        ? 'border-[hsl(var(--tv-red)/0.2)] bg-[hsl(var(--surface-soft)/0.56)] text-[hsl(var(--tv-red)/0.92)]'
                        : 'border-border/70 bg-[hsl(var(--surface-soft)/0.56)] text-foreground'
                  )}
                >
                  {reportRunStatusText.tone === 'running' ? (
                    <RefreshCw size={11} className="shrink-0 animate-spin" />
                  ) : null}
                  <span className="shrink-0 uppercase tracking-[0.08em] text-current/75">
                    {reportRunStatusText.tone === 'error' ? 'Error' : reportRunStatusText.tone === 'ok' ? 'Ready' : 'Report'}
                  </span>
                  <span className="truncate text-[10px] text-current/72">{reportRunStatusText.meta}</span>
                </div>
              ) : null}
              <button
                type="button"
                onClick={() => setIsRangeMenuOpen((prev) => !prev)}
                className="flex h-9 min-w-[214px] items-center justify-between gap-3 rounded-[12px] border border-border/80 bg-[hsl(var(--surface-soft)/0.45)] px-3 text-left transition hover:border-primary/24 hover:bg-[hsl(var(--surface-soft)/0.62)]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[9px] border border-border/70 bg-[hsl(var(--surface-soft)/0.45)] text-muted-foreground">
                    <Calendar size={13} />
                  </div>
                  <div className="min-w-0 truncate whitespace-nowrap text-[12px] font-medium text-foreground">
                    {rangeLabel}
                  </div>
                </div>
                <ChevronDown
                  size={14}
                  className={cn('shrink-0 text-muted-foreground transition', isRangeMenuOpen && 'rotate-180')}
                />
              </button>
            </div>

            {isRangeMenuOpen ? (
              <div className="absolute right-0 top-[calc(100%+8px)] z-30 w-[272px] rounded-[14px] border border-border/80 bg-[hsl(var(--panel-bg))] p-2 shadow-[0_16px_34px_hsl(var(--background)/0.34)]">
                {RANGE_OPTIONS.map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => applyRangeSelection(option.key)}
                    className={cn(
                      'flex w-full items-center justify-between rounded-[11px] px-3 py-2.5 text-left text-[13px] transition',
                      option.key === rangeKey
                        ? 'bg-[hsl(var(--surface-soft)/0.82)] text-foreground'
                        : 'text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.42)] hover:text-foreground'
                    )}
                  >
                    <span>{option.label}</span>
                    {option.key === rangeKey ? (
                      <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.45)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                        Active
                      </span>
                    ) : null}
                  </button>
                ))}

                <div className="my-2 border-t border-border/70" />
                <button
                  type="button"
                  onClick={() => {
                    if (isCustomRangeOpen) {
                      setIsCustomRangeOpen(false)
                      return
                    }
                    openCustomRangeEditor()
                  }}
                  className={cn(
                    'flex w-full items-center justify-between rounded-[11px] px-3 py-2.5 text-left text-[13px] transition',
                    rangeKey === 'custom'
                      ? 'bg-[hsl(var(--surface-soft)/0.82)] text-foreground'
                      : 'text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.42)] hover:text-foreground'
                  )}
                >
                  <span>Custom date range...</span>
                  {rangeKey === 'custom' ? (
                    <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.45)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                      Active
                    </span>
                  ) : null}
                </button>

                {isCustomRangeOpen ? (
                  <div className="mt-2 rounded-[12px] border border-border/70 bg-[hsl(var(--surface-soft)/0.5)] p-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="flex flex-col gap-1 text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                        From
                        <Input
                          type="date"
                          value={customRangeDraft.from}
                          onChange={(event) =>
                            setCustomRangeDraft((prev) => ({ ...prev, from: event.target.value }))
                          }
                          size="sm"
                            className="bg-[hsl(var(--surface-soft)/0.55)]"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                        To
                        <Input
                          type="date"
                          value={customRangeDraft.to}
                          onChange={(event) =>
                            setCustomRangeDraft((prev) => ({ ...prev, to: event.target.value }))
                          }
                          size="sm"
                            className="bg-[hsl(var(--surface-soft)/0.55)]"
                        />
                      </label>
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={applyCustomRange}
                        disabled={!customRangeDraft.from || !customRangeDraft.to}
                        className="rounded-[10px] border border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] px-3 py-2 text-xs font-medium text-[hsl(var(--primary)/0.92)] transition disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Apply custom range
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsCustomRangeOpen(false)}
                        className="rounded-[10px] border border-border/80 bg-[hsl(var(--surface-soft)/0.42)] px-3 py-2 text-xs font-medium text-muted-foreground transition hover:bg-[hsl(var(--surface-soft)/0.56)] hover:text-foreground"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('metrics')}
            className={cn(
              'inline-flex items-center gap-2 rounded-[11px] border px-3 py-1.5 text-[13px] font-medium transition',
              subTab === 'metrics' ? activeTabButtonClass : inactiveTabButtonClass
            )}
          >
            <BarChart3 size={14} />
            Metrics
          </button>
          <button
            type="button"
            onClick={() => setSubTab('trades')}
            className={cn(
              'inline-flex items-center gap-2 rounded-[11px] border px-3 py-1.5 text-[13px] font-medium transition',
              subTab === 'trades' ? activeTabButtonClass : inactiveTabButtonClass
            )}
          >
            <ListOrdered size={14} />
            List of trades
          </button>

          {subTab === 'metrics' ? (
            <>
              <div className="mx-1 h-4 w-px shrink-0 bg-border/80" />
              {metricsTabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setMetricsTab(tab.key)}
                  className={cn(
                    'inline-flex items-center rounded-[10px] border px-2.5 py-1 text-[11px] font-medium transition',
                    metricsTab === tab.key
                      ? 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]'
                      : 'border-transparent text-muted-foreground hover:border-border/70 hover:bg-[hsl(var(--surface-soft)/0.38)] hover:text-foreground'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </>
          ) : null}
        </div>
      </div>

      {!report.hasData ? (
        <div className="flex flex-1 items-center justify-center px-6 text-center">
          <div className="rounded-[18px] border border-dashed border-border/80 bg-[hsl(var(--surface-soft)/0.3)] px-8 py-10">
            <div className="text-lg font-semibold text-foreground">Strategy report is empty</div>
          </div>
        </div>
      ) : subTab === 'metrics' ? (
        <div className="flex-1 overflow-auto px-4 py-3.5">
          {metricsTab === 'overview' ? (
            <div className="space-y-3.5">
              <div className="grid gap-3 xl:grid-cols-5">
                {summaryCards.map((card) => (
                  <div key={card.label} className="rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.26)] px-3.5 py-3">
                    <div className="text-[11px] font-medium text-muted-foreground">{card.label}</div>
                    <div className={cn('mt-1.5 text-[1.3rem] font-semibold leading-none', toneClassName[card.tone])}>
                      {card.value}
                    </div>
                    {card.secondary ? <div className="mt-1.5 text-[11px] text-muted-foreground">{card.secondary}</div> : null}
                  </div>
                ))}
              </div>

              <div className="rounded-[16px] border border-border/70 bg-[hsl(var(--surface-soft)/0.2)] p-3.5">
                <div className="mb-3 flex flex-wrap items-center gap-1.5">
                  <LayerChip active={chartLayers.equity} label="Equity" accent="text-[hsl(var(--tv-green))]" onClick={() => setChartLayers((prev) => ({ ...prev, equity: !prev.equity }))} />
                  <LayerChip active={chartLayers.buyHold} label="Buy & hold" accent="text-foreground/70" onClick={() => setChartLayers((prev) => ({ ...prev, buyHold: !prev.buyHold }))} />
                  <LayerChip active={chartLayers.pnlBars} label="Trades executions" accent="text-[hsl(var(--tv-blue))]" onClick={() => setChartLayers((prev) => ({ ...prev, pnlBars: !prev.pnlBars }))} />
                  <LayerChip active={chartLayers.drawdown} label="Run-up / Drawdowns" accent="text-[hsl(var(--tv-red))]" onClick={() => setChartLayers((prev) => ({ ...prev, drawdown: !prev.drawdown }))} />
                </div>
                <OverviewChart
                  layers={chartLayers}
                  times={report.chart.times}
                  equityPercent={report.chart.equityPercent}
                  buyHoldPercent={report.chart.buyHoldPercent}
                  drawdownPercent={report.chart.drawdownPercent}
                  pnlDeltaPercent={report.chart.pnlDeltaPercent}
                />
              </div>
            </div>
          ) : null}

          {metricsTab === 'performance' ? (
            <div className="space-y-4">
              <div className="grid gap-5 xl:grid-cols-2">
                <PanelCard title="Profit structure">
                  <ProfitStructureChart
                    items={[
                      { label: 'Total profit', value: report.summary.grossProfit, tone: 'profit' },
                      { label: 'Total loss', value: -report.summary.grossLossAbs, tone: 'loss' },
                      { label: 'Open P&L', value: report.summary.openPnl, tone: metricTone(report.summary.openPnl) },
                      { label: 'Commission', value: -report.summary.estimatedCommission, tone: 'loss' },
                      { label: 'Total P&L', value: report.summary.netProfit, tone: metricTone(report.summary.netProfit) },
                    ]}
                  />
                </PanelCard>
                <PanelCard title="Benchmarking">
                  <BenchmarkingCard benchmark={report.benchmark} />
                </PanelCard>
              </div>
              <SectionTable title="Returns" columns={['all', 'long', 'short']} rows={performanceRows} />
              <SectionTable title="Benchmark comparison" columns={['all']} rows={benchmarkRows} />
              <SectionTable title="Risk-adjusted performance" columns={['all']} rows={riskRows} />
            </div>
          ) : null}

          {metricsTab === 'tradesAnalysis' ? (
            <div className="space-y-4">
              <div className="grid gap-5 xl:grid-cols-2">
                <PanelCard title="P&L distribution">
                  <DistributionChart
                    buckets={report.tradeDistribution.buckets}
                    averageLossPercent={report.tradeDistribution.averageLossPercent}
                    averageProfitPercent={report.tradeDistribution.averageProfitPercent}
                  />
                </PanelCard>
                <PanelCard title="Win/loss ratio">
                  <WinLossDonut
                    wins={report.tradeDistribution.winCount}
                    losses={report.tradeDistribution.lossCount}
                    breakeven={report.tradeDistribution.breakevenCount}
                    total={report.summary.totalTrades}
                  />
                </PanelCard>
              </div>
              <SectionTable title="Details" columns={['all', 'long', 'short']} rows={tradeDetailRows} />
            </div>
          ) : null}

          {metricsTab === 'capital' ? (
            <div className="space-y-4">
              <SectionTable title="Capital usage" columns={['all', 'long', 'short']} rows={capitalUsageRows} />
              <SectionTable title="Margin usage" columns={['all']} rows={marginRows} />
            </div>
          ) : null}

          {metricsTab === 'runups' ? (
            <div className="space-y-4">
              <SectionTable title="Run-ups" columns={['all']} rows={runupRows} />
              <SectionTable title="Drawdowns" columns={['all']} rows={drawdownRows} />
            </div>
          ) : null}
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
