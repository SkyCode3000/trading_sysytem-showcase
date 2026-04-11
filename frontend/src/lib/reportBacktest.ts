import { api, type BacktestResponse } from './api'
import { buildBacktestResult } from './backtestRunnerResponse'
import { detectPineVersion } from './pineVersion'
import { buildStrategySettingsPayload } from './strategySettingsPayload'
import type { BacktestResult, OhlcvBar, StrategyProperties } from '../store/appStore'

export const mapReportBacktestResponse = (response: BacktestResponse): BacktestResult =>
  buildBacktestResult({
    response,
    previousResult: null,
    sourceBarIndexOffset: 0,
    barsContextLength: 0,
  })

export const runStrategyReportBacktest = async ({
  irId,
  code,
  symbol,
  timeframe,
  range,
  bars,
  inputs,
  engine,
  strategyProperties,
  signal,
}: {
  irId: string | null
  code: string
  symbol: string
  timeframe: string
  range: { from: number; to: number }
  bars: OhlcvBar[]
  inputs?: Record<string, unknown>
  engine: 'cpu' | 'gpu' | 'auto'
  strategyProperties: StrategyProperties | null
  signal?: AbortSignal
}): Promise<BacktestResult> => {
  let effectiveIrId = irId
  if (!effectiveIrId) {
    const compileRes = await api.compile(code, detectPineVersion(code), { signal })
    effectiveIrId = compileRes.ir_id
  }

  const response = await api.backtest(
    effectiveIrId,
    symbol,
    timeframe,
    range,
    inputs,
    engine,
    buildStrategySettingsPayload(strategyProperties),
    bars,
    { include_alerts: false, include_logs: false },
    { signal }
  )

  return mapReportBacktestResponse(response)
}
