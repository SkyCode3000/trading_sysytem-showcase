import type { BacktestResult, OhlcvBar } from '../../store/appStore'

export type ReportRangeKey = 'chart' | '7d' | '30d' | '90d' | '365d' | 'all' | 'custom'

export type Trade = BacktestResult['trades'][number]
export type Direction = 'long' | 'short'

export type ReportRange = {
  key: ReportRangeKey
  label: string
  from: number
  to: number
  fromIndex: number
  toIndex: number
}

export type BenchmarkTriplet = {
  max: number | null
  current: number | null
  min: number | null
}

export type DistributionBucket = {
  from: number
  to: number
  label: string
  lossCount: number
  profitCount: number
}

export type TradeBreakdown = {
  totalTrades: number
  winningTrades: number
  losingTrades: number
  grossProfit: number
  grossLossAbs: number
  netProfit: number
  winRate: number | null
  profitFactor: number | null
  avgPnl: number | null
  avgWinningTrade: number | null
  avgLosingTrade: number | null
  avgWinLossRatio: number | null
  largestWinningTrade: number | null
  largestWinningTradePercent: number | null
  largestWinnerShareOfGrossProfit: number | null
  largestLosingTrade: number | null
  largestLosingTradePercent: number | null
  largestLoserShareOfGrossLoss: number | null
  avgBarsInTrades: number | null
  avgBarsInWinningTrades: number | null
  avgBarsInLosingTrades: number | null
  avgPositionValue: number | null
  maxPositionValue: number | null
}

export type StrategyReportModel = {
  hasData: boolean
  range: ReportRange | null
  baseCapital: number
  currentEquity: number | null
  currency: string
  filteredTrades: Trade[]
  filteredBars: OhlcvBar[]
  summary: {
    netProfit: number
    netProfitPercent: number
    grossProfit: number
    grossLossAbs: number
    totalTrades: number
    winningTrades: number
    losingTrades: number
    winRate: number | null
    profitFactor: number | null
    maxDrawdown: number
    maxDrawdownPercent: number
    openPnl: number
    estimatedCommission: number
    buyHoldReturn: number
    buyHoldPercent: number
    outperformance: number
    openTradesCount: number
    openTradeDirection: Direction | null
    openLongTradesCount: number
    openShortTradesCount: number
    openLongPnl: number | null
    openShortPnl: number | null
  }
  chart: {
    times: number[]
    equityPercent: number[]
    buyHoldPercent: number[]
    drawdownPercent: number[]
    pnlDeltaPercent: number[]
  }
  benchmark: {
    buyHold: BenchmarkTriplet
    strategy: BenchmarkTriplet
  }
  tradeDistribution: {
    buckets: DistributionBucket[]
    averageLossPercent: number | null
    averageProfitPercent: number | null
    winCount: number
    lossCount: number
    breakevenCount: number
  }
  tradeBreakdown: {
    all: TradeBreakdown
    long: TradeBreakdown
    short: TradeBreakdown
  }
  capitalEfficiency: {
    cagrPercent: number | null
    accountSizeRequired: number
    returnOnAccountSizePercent: number | null
    netProfitVsLargestLossPercent: number | null
    avgMarginUsed: number | null
    maxMarginUsed: number | null
    marginEfficiency: number | null
    marginCalls: number
  }
  riskAdjusted: {
    sharpeRatio: number | null
    sortinoRatio: number | null
  }
  runUps: {
    averageDurationMs: number | null
    averageValue: number | null
    maxValue: number | null
    maxPercent: number | null
  }
  drawdowns: {
    averageDurationMs: number | null
    averageValue: number | null
    maxValue: number
    maxPercent: number
    returnOfMaxDrawdown: number | null
  }
}
