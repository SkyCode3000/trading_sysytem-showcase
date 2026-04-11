import type { BacktestResult, OhlcvBar } from '../../store/appStore'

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
}: {
  isLoading: boolean
  now: number
  runBarsCount: number | null
  runMode: 'loaded' | null
  runStartedAt: number | null
}): BacktestRunStatusText | null => {
  if (!isLoading) return null
  const elapsedSec =
    typeof runStartedAt === 'number' ? Math.max(0, (now - runStartedAt) / 1000) : 0
  const scopeLabel = runMode === 'loaded' ? 'loaded history' : 'history'
  const barsLabel =
    typeof runBarsCount === 'number' && runBarsCount > 0 ? `${runBarsCount} bars` : null
  return {
    label: `Running backtest on ${scopeLabel}`,
    meta: `${elapsedSec.toFixed(1)}s${barsLabel ? ` | ${barsLabel}` : ''}`,
  }
}

export const buildReportRunStatusText = (
  reportRunState: ReportRunState,
  now: number,
): ReportRunStatusText | null => {
  if (reportRunState.status === 'running') {
    const elapsedSec =
      typeof reportRunState.startedAt === 'number'
        ? Math.max(0, (now - reportRunState.startedAt) / 1000)
        : 0
    return {
      tone: 'running',
      label: 'Recalculating report',
      meta: `${reportRunState.label ?? 'Selected range'} | ${elapsedSec.toFixed(1)}s`,
    }
  }
  if (reportRunState.status === 'error' && reportRunState.error) {
    return {
      tone: 'error',
      label: 'Report recalculation failed',
      meta: reportRunState.error,
    }
  }
  if (reportRunState.result && reportRunState.label) {
    return {
      tone: 'ok',
      label: 'Report backtest updated',
      meta: reportRunState.label,
    }
  }
  return null
}
