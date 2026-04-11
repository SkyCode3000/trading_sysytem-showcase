import type { StrategyReportModel } from '../../lib/strategyReport'
import {
  currencyCell,
  integerCell,
  percentCell,
  ratioCell,
  type ReportRow,
} from './reportShared'

export function buildTradeDetailRows(report: StrategyReportModel): ReportRow[] {
  return [
    {
      label: 'Total trades',
      cells: {
        all: integerCell(report.tradeBreakdown.all.totalTrades),
        long: integerCell(report.tradeBreakdown.long.totalTrades),
        short: integerCell(report.tradeBreakdown.short.totalTrades),
      },
    },
    {
      label: 'Total open trades',
      cells: {
        all: integerCell(report.summary.openTradesCount),
        long: integerCell(report.summary.openTradesCount > 0 && report.summary.openTradeDirection === 'long' ? 1 : 0),
        short: integerCell(report.summary.openTradesCount > 0 && report.summary.openTradeDirection === 'short' ? 1 : 0),
      },
    },
    {
      label: 'Winning trades',
      cells: {
        all: integerCell(report.tradeBreakdown.all.winningTrades),
        long: integerCell(report.tradeBreakdown.long.winningTrades),
        short: integerCell(report.tradeBreakdown.short.winningTrades),
      },
    },
    {
      label: 'Losing trades',
      cells: {
        all: integerCell(report.tradeBreakdown.all.losingTrades),
        long: integerCell(report.tradeBreakdown.long.losingTrades),
        short: integerCell(report.tradeBreakdown.short.losingTrades),
      },
    },
    {
      label: 'Percent profitable',
      cells: {
        all: percentCell(report.tradeBreakdown.all.winRate),
        long: percentCell(report.tradeBreakdown.long.winRate),
        short: percentCell(report.tradeBreakdown.short.winRate),
      },
    },
    {
      label: 'Avg P&L',
      cells: {
        all: currencyCell(report.tradeBreakdown.all.avgPnl, report.currency),
        long: currencyCell(report.tradeBreakdown.long.avgPnl, report.currency),
        short: currencyCell(report.tradeBreakdown.short.avgPnl, report.currency),
      },
    },
    {
      label: 'Avg winning trade',
      cells: {
        all: currencyCell(report.tradeBreakdown.all.avgWinningTrade, report.currency),
        long: currencyCell(report.tradeBreakdown.long.avgWinningTrade, report.currency),
        short: currencyCell(report.tradeBreakdown.short.avgWinningTrade, report.currency),
      },
    },
    {
      label: 'Avg losing trade',
      cells: {
        all: currencyCell(report.tradeBreakdown.all.avgLosingTrade === null ? null : -report.tradeBreakdown.all.avgLosingTrade, report.currency),
        long: currencyCell(report.tradeBreakdown.long.avgLosingTrade === null ? null : -report.tradeBreakdown.long.avgLosingTrade, report.currency),
        short: currencyCell(report.tradeBreakdown.short.avgLosingTrade === null ? null : -report.tradeBreakdown.short.avgLosingTrade, report.currency),
      },
    },
    {
      label: 'Ratio avg win / avg loss',
      cells: {
        all: ratioCell(report.tradeBreakdown.all.avgWinLossRatio),
        long: ratioCell(report.tradeBreakdown.long.avgWinLossRatio),
        short: ratioCell(report.tradeBreakdown.short.avgWinLossRatio),
      },
    },
    {
      label: 'Largest winning trade',
      cells: {
        all: currencyCell(report.tradeBreakdown.all.largestWinningTrade, report.currency),
        long: currencyCell(report.tradeBreakdown.long.largestWinningTrade, report.currency),
        short: currencyCell(report.tradeBreakdown.short.largestWinningTrade, report.currency),
      },
    },
    {
      label: 'Largest winning trade percent',
      cells: {
        all: percentCell(report.tradeBreakdown.all.largestWinningTradePercent),
        long: percentCell(report.tradeBreakdown.long.largestWinningTradePercent),
        short: percentCell(report.tradeBreakdown.short.largestWinningTradePercent),
      },
    },
    {
      label: 'Largest winner as % of gross profit',
      cells: {
        all: percentCell(report.tradeBreakdown.all.largestWinnerShareOfGrossProfit),
        long: percentCell(report.tradeBreakdown.long.largestWinnerShareOfGrossProfit),
        short: percentCell(report.tradeBreakdown.short.largestWinnerShareOfGrossProfit),
      },
    },
    {
      label: 'Largest losing trade',
      cells: {
        all: currencyCell(report.tradeBreakdown.all.largestLosingTrade === null ? null : -report.tradeBreakdown.all.largestLosingTrade, report.currency),
        long: currencyCell(report.tradeBreakdown.long.largestLosingTrade === null ? null : -report.tradeBreakdown.long.largestLosingTrade, report.currency),
        short: currencyCell(report.tradeBreakdown.short.largestLosingTrade === null ? null : -report.tradeBreakdown.short.largestLosingTrade, report.currency),
      },
    },
    {
      label: 'Largest losing trade percent',
      cells: {
        all: percentCell(report.tradeBreakdown.all.largestLosingTradePercent === null ? null : -report.tradeBreakdown.all.largestLosingTradePercent),
        long: percentCell(report.tradeBreakdown.long.largestLosingTradePercent === null ? null : -report.tradeBreakdown.long.largestLosingTradePercent),
        short: percentCell(report.tradeBreakdown.short.largestLosingTradePercent === null ? null : -report.tradeBreakdown.short.largestLosingTradePercent),
      },
    },
    {
      label: 'Largest loser as % of gross loss',
      cells: {
        all: percentCell(report.tradeBreakdown.all.largestLoserShareOfGrossLoss),
        long: percentCell(report.tradeBreakdown.long.largestLoserShareOfGrossLoss),
        short: percentCell(report.tradeBreakdown.short.largestLoserShareOfGrossLoss),
      },
    },
    {
      label: 'Avg # bars in trades',
      cells: {
        all: ratioCell(report.tradeBreakdown.all.avgBarsInTrades, 0),
        long: ratioCell(report.tradeBreakdown.long.avgBarsInTrades, 0),
        short: ratioCell(report.tradeBreakdown.short.avgBarsInTrades, 0),
      },
    },
    {
      label: 'Avg # bars in winning trades',
      cells: {
        all: ratioCell(report.tradeBreakdown.all.avgBarsInWinningTrades, 0),
        long: ratioCell(report.tradeBreakdown.long.avgBarsInWinningTrades, 0),
        short: ratioCell(report.tradeBreakdown.short.avgBarsInWinningTrades, 0),
      },
    },
    {
      label: 'Avg # bars in losing trades',
      cells: {
        all: ratioCell(report.tradeBreakdown.all.avgBarsInLosingTrades, 0),
        long: ratioCell(report.tradeBreakdown.long.avgBarsInLosingTrades, 0),
        short: ratioCell(report.tradeBreakdown.short.avgBarsInLosingTrades, 0),
      },
    },
  ]
}
