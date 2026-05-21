import type {
  BacktestResponse,
  MetricsResponse,
  TradeResponse,
} from './api'
import {
  normalizeArray,
  normalizeRecord,
  sameFills,
  sameObjectIds,
  samePlotDefinitions,
  samePrimitiveArray,
  sameSerializedArray,
} from './backtestRunnerResult'
import type { BacktestResult, Trade } from '../store/appStore.types'

interface BuildBacktestResultParams {
  response: BacktestResponse
  previousResult: BacktestResult | null
  sourceBarIndexOffset: number
  barsContextLength: number
}

const mapMetrics = (metrics: MetricsResponse | null): BacktestResult['metrics'] => {
  if (!metrics) return null
  return {
    netProfit: metrics.net_profit || 0,
    netProfitPercent: metrics.net_profit_percent || 0,
    grossProfit: metrics.gross_profit || 0,
    grossLoss: metrics.gross_loss || 0,
    totalTrades: metrics.total_trades || 0,
    winningTrades: metrics.winning_trades || 0,
    losingTrades: metrics.losing_trades || 0,
    winRate: metrics.win_rate || 0,
    profitFactor: metrics.profit_factor || 0,
    maxDrawdown: metrics.max_drawdown || 0,
    maxDrawdownPercent: metrics.max_drawdown_percent || 0,
    sharpeRatio: metrics.sharpe_ratio || 0,
  }
}

const mapTrade = (trade: TradeResponse): Trade => ({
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
})

export const buildBacktestResult = ({
  response,
  previousResult,
  sourceBarIndexOffset,
  barsContextLength,
}: BuildBacktestResultParams): BacktestResult => {
  const nextPlotDefinitions = normalizeArray(
    response.plot_definitions,
    previousResult?.plotDefinitions
  )
  const nextFills = normalizeArray(response.fills, previousResult?.fills)
  const nextPlotCandles = normalizeArray(
    response.plot_candles,
    previousResult?.plotCandles
  )
  const nextPlotBars = normalizeArray(response.plot_bars, previousResult?.plotBars)
  const nextHlines = normalizeArray(response.hlines, previousResult?.hlines)
  const nextLines = normalizeArray(response.lines, previousResult?.lines)
  const nextLabels = normalizeArray(response.labels, previousResult?.labels)
  const nextBoxes = normalizeArray(response.boxes, previousResult?.boxes)
  const nextTables = normalizeArray(response.tables, previousResult?.tables)
  const nextPolylines = normalizeArray(response.polylines, previousResult?.polylines)
  const nextLinefills = normalizeArray(response.linefills, previousResult?.linefills)
  const nextRuntimeLogs = normalizeArray(response.logs, previousResult?.runtimeLogs)

  return {
    runId: response.run_id || '',
    runHash: response.run_hash || '',
    pineVersion: response.pine_version ?? previousResult?.pineVersion ?? null,
    sourceBarIndexOffset,
    barsContextLength,
    engineUsed: response.engine_used,
    engineAttempted: response.engine_attempted,
    engineFallbackReason: response.engine_fallback_reason,
    syminfo: response.syminfo ?? null,
    performance: response.performance,
    metrics: mapMetrics(response.metrics),
    trades: (response.trades || []).map(mapTrade),
    equityCurve: normalizeArray(response.equity_curve, previousResult?.equityCurve),
    plots: normalizeRecord(response.plots, previousResult?.plots),
    plotColors: normalizeRecord(response.plot_colors, previousResult?.plotColors),
    plotDefinitions:
      previousResult?.plotDefinitions &&
      nextPlotDefinitions.length > 0 &&
      samePlotDefinitions(previousResult.plotDefinitions, nextPlotDefinitions)
        ? previousResult.plotDefinitions
        : nextPlotDefinitions,
    hlines:
      previousResult?.hlines &&
      nextHlines.length > 0 &&
      sameSerializedArray(previousResult.hlines, nextHlines)
        ? previousResult.hlines
        : nextHlines,
    fills:
      previousResult?.fills &&
      nextFills.length > 0 &&
      sameFills(previousResult.fills, nextFills)
        ? previousResult.fills
        : nextFills,
    bgcolors: normalizeArray(response.bgcolors, previousResult?.bgcolors),
    barcolors: normalizeArray(response.barcolors, previousResult?.barcolors),
    plotCandles:
      previousResult?.plotCandles &&
      nextPlotCandles.length > 0 &&
      sameObjectIds(previousResult.plotCandles, nextPlotCandles)
        ? previousResult.plotCandles
        : nextPlotCandles,
    plotBars:
      previousResult?.plotBars &&
      nextPlotBars.length > 0 &&
      sameObjectIds(previousResult.plotBars, nextPlotBars)
        ? previousResult.plotBars
        : nextPlotBars,
    lines:
      previousResult?.lines &&
      nextLines.length > 0 &&
      sameSerializedArray(previousResult.lines, nextLines)
        ? previousResult.lines
        : nextLines,
    labels:
      previousResult?.labels &&
      nextLabels.length > 0 &&
      sameSerializedArray(previousResult.labels, nextLabels)
        ? previousResult.labels
        : nextLabels,
    boxes:
      previousResult?.boxes &&
      nextBoxes.length > 0 &&
      sameSerializedArray(previousResult.boxes, nextBoxes)
        ? previousResult.boxes
        : nextBoxes,
    tables:
      previousResult?.tables &&
      nextTables.length > 0 &&
      sameSerializedArray(previousResult.tables, nextTables)
        ? previousResult.tables
        : nextTables,
    polylines:
      previousResult?.polylines &&
      nextPolylines.length > 0 &&
      sameSerializedArray(previousResult.polylines, nextPolylines)
        ? previousResult.polylines
        : nextPolylines,
    linefills:
      previousResult?.linefills &&
      nextLinefills.length > 0 &&
      sameSerializedArray(previousResult.linefills, nextLinefills)
        ? previousResult.linefills
        : nextLinefills,
    runtimeLogs:
      previousResult?.runtimeLogs &&
      nextRuntimeLogs.length > 0 &&
      samePrimitiveArray(previousResult.runtimeLogs, nextRuntimeLogs)
        ? previousResult.runtimeLogs
        : nextRuntimeLogs,
  }
}
