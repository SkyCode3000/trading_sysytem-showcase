import type { BacktestResult, OhlcvBar } from '../../store/appStore'
import type { ReportTranslate } from './reportShared'

export type ReportRunState = {
  status: 'idle' | 'running' | 'error'
  bars: OhlcvBar[] | null
  result: BacktestResult | null
  label: string | null
  error: string | null
  startedAt: number | null
}

export type BacktestRunStatusText = {
  label: string
  meta: string
}

export type ReportRunStatusText = {
  tone: 'running' | 'error' | 'ok'
  label: string
  meta: string
}

export const EMPTY_REPORT_RUN_STATE: ReportRunState = {
  status: 'idle',
  bars: null,
  result: null,
  label: null,
  error: null,
  startedAt: null,
}

export const buildBacktestRunStatusText = ({
  isLoading,
  now,
  runBarsCount,
  runMode,
  runStartedAt,
  t,
}: {
  isLoading: boolean
  now: number
  runBarsCount: number | null
  runMode: 'loaded' | null
  runStartedAt: number | null
  t: ReportTranslate
}): BacktestRunStatusText | null => {
  if (!isLoading) return null
  const elapsedSec =
    typeof runStartedAt === 'number' ? Math.max(0, (now - runStartedAt) / 1000) : 0
  const scopeLabel = runMode === 'loaded' ? t('report.status.loadedHistory') : t('report.status.history')
  const barsLabel =
    typeof runBarsCount === 'number' && runBarsCount > 0
      ? t('report.status.bars', { count: runBarsCount })
      : null
  return {
    label: t('report.status.runningBacktest', { scope: scopeLabel }),
    meta: `${elapsedSec.toFixed(1)}s${barsLabel ? ` | ${barsLabel}` : ''}`,
  }
}

export const buildReportRunStatusText = (
  reportRunState: ReportRunState,
  now: number,
  t: ReportTranslate,
): ReportRunStatusText | null => {
  if (reportRunState.status === 'running') {
    const elapsedSec =
      typeof reportRunState.startedAt === 'number'
        ? Math.max(0, (now - reportRunState.startedAt) / 1000)
        : 0
    return {
      tone: 'running',
      label: t('report.status.recalculating'),
      meta: `${reportRunState.label ?? t('report.status.selectedRange')} | ${elapsedSec.toFixed(1)}s`,
    }
  }
  if (reportRunState.status === 'error' && reportRunState.error) {
    return {
      tone: 'error',
      label: t('report.status.recalculationFailed'),
      meta: reportRunState.error,
    }
  }
  if (reportRunState.result && reportRunState.label) {
    return {
      tone: 'ok',
      label: t('report.status.backtestUpdated'),
      meta: reportRunState.label,
    }
  }
  return null
}
