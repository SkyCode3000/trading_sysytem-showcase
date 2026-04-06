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
      label: `Backtest is running on ${scopeLabel}`,
      meta: `${elapsedSec.toFixed(1)}s${barsLabel ? ` | ${barsLabel}` : ''}`,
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
        label: 'Recalculating report backtest',
        meta: `${reportRunState.label ?? 'Selected range'} | ${elapsedSec.toFixed(1)}s`,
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

  const activeTabButtonClass = 'bg-background text-foreground shadow-[0_1px_0_hsl(var(--foreground)/0.08)]'
  const inactiveTabButtonClass = 'text-muted-foreground hover:text-foreground hover:bg-background/55'
  const metricsTabs: Array<{ key: StrategyReportMetricsTab; label: string }> = [
    { key: 'overview', label: 'Overview' },
    { key: 'performance', label: 'Performance' },
    { key: 'tradesAnalysis', label: 'Trades analysis' },
    { key: 'capital', label: 'Capital efficiency' },
    { key: 'runups', label: 'Run-ups' },
  ]

  return (
    <div className="flex h-full flex-col bg-transparent">
      <div className="border-b border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.72),transparent)] px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-2">
              <div className="rounded-2xl border border-border/70 bg-background/60 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Strategy Report
              </div>
            </div>
            <div className="truncate text-lg font-semibold text-foreground">{strategyName}</div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              {report.hasData
                ? 'Metrics are derived from the loaded backtest result. Intrabar-only report fields use close-to-close equity until the engine exposes deeper intrabar equity.'
                : 'Run a backtest to populate the strategy report.'}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {runStatusText ? (
                <div className="inline-flex items-center gap-2 rounded-full border border-[hsl(var(--primary)/0.38)] bg-[hsl(var(--primary)/0.12)] px-3 py-1.5 text-[11px] font-medium text-[hsl(var(--primary))]">
                  <RefreshCw size={12} className="animate-spin" />
                  <span>{runStatusText.label}</span>
                  <span className="rounded-full border border-current/15 bg-background/35 px-2 py-0.5 text-[10px] leading-none text-current/80">
                    {runStatusText.meta}
                  </span>
                </div>
              ) : null}
              {reportRunStatusText ? (
                <div
                  className={cn(
                    'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-medium',
                    reportRunStatusText.tone === 'running'
                      ? 'border-[hsl(var(--tv-blue)/0.35)] bg-[hsl(var(--tv-blue)/0.12)] text-[hsl(var(--tv-blue))]'
                      : reportRunStatusText.tone === 'error'
                        ? 'border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.12)] text-[hsl(var(--tv-red))]'
                        : 'border-border/70 bg-background/45 text-foreground'
                  )}
                >
                  {reportRunStatusText.tone === 'running' ? (
                    <RefreshCw size={12} className="animate-spin" />
                  ) : null}
                  <span>{reportRunStatusText.label}</span>
                  <span className="rounded-full border border-current/15 bg-background/35 px-2 py-0.5 text-[10px] leading-none text-current/80">
                    {reportRunStatusText.meta}
                  </span>
                </div>
              ) : (
                <div className="rounded-full border border-border/70 bg-background/45 px-3 py-1.5 text-[11px] text-muted-foreground">
                  Selecting a report range recalculates Strategy Report for that window. Toolbar Run still updates chart overlays.
                </div>
              )}
            </div>
          </div>

          <div className="relative" ref={rangeMenuRef}>
            <button
              type="button"
              onClick={() => setIsRangeMenuOpen((prev) => !prev)}
              className="flex min-w-[228px] items-center justify-between gap-3 rounded-[20px] border border-border/80 bg-background/60 px-3 py-2.5 text-left transition hover:border-primary/30"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-2xl border border-border/70 bg-[hsl(var(--surface-soft)/0.52)] text-muted-foreground">
                  <Calendar size={15} />
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Report range</div>
                  <div className="text-xs font-medium text-foreground">{rangeLabel}</div>
                </div>
              </div>
              <ChevronDown size={16} className={cn('text-muted-foreground transition', isRangeMenuOpen && 'rotate-180')} />
            </button>

            {isRangeMenuOpen ? (
              <div className="absolute right-0 top-[calc(100%+10px)] z-30 w-[280px] rounded-[24px] border border-border/80 bg-[hsl(var(--panel-bg))] p-2 shadow-[0_20px_40px_hsl(var(--background)/0.42)]">
                <div className="px-3 pb-2 pt-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                  Other ranges
                </div>
                {RANGE_OPTIONS.map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => applyRangeSelection(option.key)}
                    className={cn(
                      'flex w-full items-center justify-between rounded-[18px] px-3 py-3 text-left text-sm transition',
                      option.key === rangeKey
                        ? 'bg-background text-foreground'
                        : 'text-muted-foreground hover:bg-background/50 hover:text-foreground'
                    )}
                  >
                    <span>{option.label}</span>
                    {option.key === rangeKey ? (
                      <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.62)] px-2 py-1 text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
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
                    'flex w-full items-center justify-between rounded-[18px] px-3 py-3 text-left text-sm transition',
                    rangeKey === 'custom'
                      ? 'bg-background text-foreground'
                      : 'text-muted-foreground hover:bg-background/50 hover:text-foreground'
                  )}
                >
                  <span>Custom date range...</span>
                  {rangeKey === 'custom' ? (
                    <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.62)] px-2 py-1 text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                      Active
                    </span>
                  ) : null}
                </button>

                {isCustomRangeOpen ? (
                  <div className="mt-2 rounded-[18px] border border-border/70 bg-background/55 p-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="flex flex-col gap-1 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                        From
                        <input
                          type="date"
                          value={customRangeDraft.from}
                          onChange={(event) =>
                            setCustomRangeDraft((prev) => ({ ...prev, from: event.target.value }))
                          }
                          className="rounded-xl border border-border/80 bg-background px-3 py-2 text-sm text-foreground outline-none transition focus:border-primary/35"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                        To
                        <input
                          type="date"
                          value={customRangeDraft.to}
                          onChange={(event) =>
                            setCustomRangeDraft((prev) => ({ ...prev, to: event.target.value }))
                          }
                          className="rounded-xl border border-border/80 bg-background px-3 py-2 text-sm text-foreground outline-none transition focus:border-primary/35"
                        />
                      </label>
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={applyCustomRange}
                        disabled={!customRangeDraft.from || !customRangeDraft.to}
                        className="rounded-xl border border-primary/30 bg-primary/12 px-3 py-2 text-xs font-medium text-primary transition disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Apply custom range
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsCustomRangeOpen(false)}
                        className="rounded-xl border border-border/80 bg-background px-3 py-2 text-xs font-medium text-muted-foreground transition hover:text-foreground"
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
      </div>

      <div className="border-b border-border/70 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('metrics')}
            className={cn(
              'inline-flex items-center gap-2 rounded-full border border-border/80 px-3.5 py-2 text-sm font-medium transition',
              subTab === 'metrics' ? activeTabButtonClass : inactiveTabButtonClass
            )}
          >
            <BarChart3 size={16} />
            Metrics
          </button>
          <button
            type="button"
            onClick={() => setSubTab('trades')}
            className={cn(
              'inline-flex items-center gap-2 rounded-full border border-border/80 px-3.5 py-2 text-sm font-medium transition',
              subTab === 'trades' ? activeTabButtonClass : inactiveTabButtonClass
            )}
          >
            <ListOrdered size={16} />
            List of trades
          </button>

          {subTab === 'metrics' ? (
            <>
              <div className="mx-1 h-5 w-px shrink-0 bg-border/80" />
              {metricsTabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setMetricsTab(tab.key)}
                  className={cn(
                    'inline-flex items-center rounded-full border border-border/70 px-3 py-1.5 text-xs font-medium transition',
                    metricsTab === tab.key
                      ? 'bg-primary/12 text-primary border-primary/30'
                      : 'text-muted-foreground hover:bg-background/55 hover:text-foreground'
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
          <div className="rounded-[28px] border border-dashed border-border/80 bg-[hsl(var(--surface-soft)/0.38)] px-8 py-10">
            <div className="text-lg font-semibold text-foreground">Strategy report is empty</div>
            <div className="mt-2 text-sm text-muted-foreground">
              Run `Compile & Run` from the toolbar to populate metrics, equity curve, trades, and Pine logs.
            </div>
          </div>
        </div>
      ) : subTab === 'metrics' ? (
        <div className="flex-1 overflow-auto px-4 py-4">
          {metricsTab === 'overview' ? (
            <div className="space-y-4">
              <div className="grid gap-3 xl:grid-cols-5">
                {summaryCards.map((card) => (
                  <div key={card.label} className="rounded-[22px] border border-border/70 bg-[hsl(var(--surface-soft)/0.34)] p-4">
                    <div className="text-[12px] text-muted-foreground">{card.label}</div>
                    <div className={cn('mt-2 text-[1.45rem] font-semibold leading-none', toneClassName[card.tone])}>
                      {card.value}
                    </div>
                    {card.secondary ? <div className="mt-2 text-[12px] text-muted-foreground">{card.secondary}</div> : null}
                  </div>
                ))}
              </div>

              <div className="rounded-[26px] border border-border/70 bg-[hsl(var(--surface-soft)/0.24)] p-4">
                <div className="mb-3 flex flex-wrap items-center gap-2">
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
        <div className="flex-1 min-h-0 overflow-hidden p-4">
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
