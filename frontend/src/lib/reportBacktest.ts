import { api, type BacktestResponse } from './api'
import { detectPineVersion } from './pineVersion'
import { buildStrategySettingsPayload } from './strategySettingsPayload'
import type { BacktestResult, OhlcvBar, StrategyProperties } from '../store/appStore'

export const mapReportBacktestResponse = (response: BacktestResponse): BacktestResult => ({
  runId: response.run_id || '',
  runHash: response.run_hash || '',
  sourceBarIndexOffset: 0,
  barsContextLength: 0,
  engineUsed: response.engine_used,
  engineAttempted: response.engine_attempted,
  engineFallbackReason: response.engine_fallback_reason,
  syminfo: response.syminfo ?? null,
  performance: response.performance,
  metrics: response.metrics
    ? {
        netProfit: response.metrics.net_profit || 0,
        netProfitPercent: response.metrics.net_profit_percent || 0,
        grossProfit: response.metrics.gross_profit || 0,
        grossLoss: response.metrics.gross_loss || 0,
        totalTrades: response.metrics.total_trades || 0,
        winningTrades: response.metrics.winning_trades || 0,
        losingTrades: response.metrics.losing_trades || 0,
        winRate: response.metrics.win_rate || 0,
        profitFactor: response.metrics.profit_factor || 0,
        maxDrawdown: response.metrics.max_drawdown || 0,
        maxDrawdownPercent: response.metrics.max_drawdown_percent || 0,
        sharpeRatio: response.metrics.sharpe_ratio || 0,
      }
    : null,
  trades: (response.trades || []).map((trade) => ({
    entryBar: trade.entry_bar || 0,
    entryTime: trade.entry_time || 0,
    entryPrice: trade.entry_price || 0,
    entryEquity: trade.entry_equity || 0,
    exitBar: trade.exit_bar || 0,
    exitTime: trade.exit_time || 0,
    exitPrice: trade.exit_price || 0,
    qty: trade.qty || 0,
    direction: trade.direction || 'Long',
    pnl: trade.pnl || 0,
    commission: trade.commission || 0,
    entryId: trade.entry_id || trade.id || '',
    exitId: trade.exit_id ?? null,
    entryComment: trade.entry_comment ?? null,
    exitComment: trade.exit_comment ?? null,
    maxDrawdown: trade.max_drawdown || 0,
    maxDrawdownPercent: trade.max_drawdown_percent || 0,
    maxRunup: trade.max_runup || 0,
    maxRunupPercent: trade.max_runup_percent || 0,
    id: trade.id || '',
  })),
  equityCurve: response.equity_curve || [],
  plots: response.plots || {},
  plotColors: response.plot_colors || {},
  plotDefinitions: response.plot_definitions || [],
  hlines: response.hlines || [],
  fills: response.fills || [],
  bgcolors: response.bgcolors || [],
  barcolors: response.barcolors || [],
  plotCandles: response.plot_candles || [],
  plotBars: response.plot_bars || [],
  lines: response.lines || [],
  labels: response.labels || [],
  boxes: response.boxes || [],
  tables: response.tables || [],
  polylines: response.polylines || [],
  linefills: response.linefills || [],
  runtimeLogs: response.logs || [],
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
