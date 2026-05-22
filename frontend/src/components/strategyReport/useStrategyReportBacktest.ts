import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { runStrategyReportBacktest } from '../../lib/reportBacktest'
import { buildStrategyReportModel, type ReportRangeKey } from '../../lib/strategyReport'
import type {
  BacktestResult,
  ChartViewRange,
  OhlcvBar,
  StrategyProperties,
} from '../../store/appStore'
import {
  EMPTY_REPORT_RUN_STATE,
  buildReportRunStatusText,
  type ReportRunState,
} from './reportPanelState'
import type { ReportTranslate } from './reportShared'

interface UseStrategyReportBacktestParams {
  backtestEngine: 'cpu' | 'gpu' | 'auto'
  bars: OhlcvBar[]
  chartViewRange: ChartViewRange | null
  code: string
  currency: string
  customRange: { from: number; to: number } | null
  inputValues: Record<string, unknown>
  irId: string | null
  isLoading: boolean
  result: BacktestResult | null
  setRangeKey: (rangeKey: ReportRangeKey) => void
  strategyProperties: StrategyProperties | null
  symbol: string
  t: ReportTranslate
  timeframe: string
}

const isRequestCanceled = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  (error as { code?: string }).code === 'REQUEST_CANCELED'

export const useStrategyReportBacktest = ({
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
}: UseStrategyReportBacktestParams) => {
  const [reportRunState, setReportRunState] =
    useState<ReportRunState>(EMPTY_REPORT_RUN_STATE)
  const [now, setNow] = useState(() => Date.now())
  const reportRunControllerRef = useRef<AbortController | null>(null)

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
    reportRunControllerRef.current?.abort()
    reportRunControllerRef.current = null
    setReportRunState(EMPTY_REPORT_RUN_STATE)
  }, [result?.runId, result?.runHash, symbol, timeframe])

  const runReportBacktestForSelection = useCallback(
    async (
      nextRangeKey: ReportRangeKey,
      nextCustomRange?: { from: number; to: number } | null
    ) => {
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
          error: t('report.error.emptyRange'),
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
          error: t('report.error.emptyRange'),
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
        if (isRequestCanceled(error)) return
        if (reportRunControllerRef.current !== controller) return
        setReportRunState((prev) => ({
          ...prev,
          status: 'error',
          error: error instanceof Error ? error.message : t('report.error.recalculationFailed'),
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
      setRangeKey,
      strategyProperties,
      symbol,
      t,
      timeframe,
    ]
  )

  const reportRunStatusText = useMemo(
    () => buildReportRunStatusText(reportRunState, now, t),
    [now, reportRunState, t]
  )

  return {
    now,
    reportRunState,
    reportRunStatusText,
    runReportBacktestForSelection,
    setReportRunState,
  }
}
