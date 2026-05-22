import type { StrategyReportModel } from '../../lib/strategyReport'
import {
  currencyCell,
  integerCell,
  percentCell,
  ratioCell,
  type ReportTranslate,
  type ReportRow,
} from './reportShared'

export function buildTradeDetailRows(report: StrategyReportModel, t: ReportTranslate): ReportRow[] {
  return [
    {
      label: t('report.metric.totalTrades'),
      cells: {
        all: integerCell(report.tradeBreakdown.all.totalTrades),
        long: integerCell(report.tradeBreakdown.long.totalTrades),
        short: integerCell(report.tradeBreakdown.short.totalTrades),
      },
    },
    {
      label: t('report.metric.totalOpenTrades'),
      cells: {
        all: integerCell(report.summary.openTradesCount),
        long: integerCell(report.summary.openLongTradesCount),
        short: integerCell(report.summary.openShortTradesCount),
      },
    },
    {
      label: t('report.metric.winningTrades'),
      cells: {
        all: integerCell(report.tradeBreakdown.all.winningTrades),
        long: integerCell(report.tradeBreakdown.long.winningTrades),
        short: integerCell(report.tradeBreakdown.short.winningTrades),
      },
    },
    {
      label: t('report.metric.losingTrades'),
      cells: {
        all: integerCell(report.tradeBreakdown.all.losingTrades),
        long: integerCell(report.tradeBreakdown.long.losingTrades),
        short: integerCell(report.tradeBreakdown.short.losingTrades),
      },
    },
    {
      label: t('report.metric.percentProfitable'),
      cells: {
        all: percentCell(report.tradeBreakdown.all.winRate),
        long: percentCell(report.tradeBreakdown.long.winRate),
        short: percentCell(report.tradeBreakdown.short.winRate),
      },
    },
    {
      label: t('report.metric.avgPnl'),
      cells: {
        all: currencyCell(report.tradeBreakdown.all.avgPnl, report.currency),
        long: currencyCell(report.tradeBreakdown.long.avgPnl, report.currency),
        short: currencyCell(report.tradeBreakdown.short.avgPnl, report.currency),
      },
    },
    {
      label: t('report.metric.avgWinningTrade'),
      cells: {
        all: currencyCell(report.tradeBreakdown.all.avgWinningTrade, report.currency),
        long: currencyCell(report.tradeBreakdown.long.avgWinningTrade, report.currency),
        short: currencyCell(report.tradeBreakdown.short.avgWinningTrade, report.currency),
      },
    },
    {
      label: t('report.metric.avgLosingTrade'),
      cells: {
        all: currencyCell(report.tradeBreakdown.all.avgLosingTrade === null ? null : -report.tradeBreakdown.all.avgLosingTrade, report.currency),
        long: currencyCell(report.tradeBreakdown.long.avgLosingTrade === null ? null : -report.tradeBreakdown.long.avgLosingTrade, report.currency),
        short: currencyCell(report.tradeBreakdown.short.avgLosingTrade === null ? null : -report.tradeBreakdown.short.avgLosingTrade, report.currency),
      },
    },
    {
      label: t('report.metric.avgWinLossRatio'),
      cells: {
        all: ratioCell(report.tradeBreakdown.all.avgWinLossRatio),
        long: ratioCell(report.tradeBreakdown.long.avgWinLossRatio),
        short: ratioCell(report.tradeBreakdown.short.avgWinLossRatio),
      },
    },
    {
      label: t('report.metric.largestWinningTrade'),
      cells: {
        all: currencyCell(report.tradeBreakdown.all.largestWinningTrade, report.currency),
        long: currencyCell(report.tradeBreakdown.long.largestWinningTrade, report.currency),
        short: currencyCell(report.tradeBreakdown.short.largestWinningTrade, report.currency),
      },
    },
    {
      label: t('report.metric.largestWinningTradePercent'),
      cells: {
        all: percentCell(report.tradeBreakdown.all.largestWinningTradePercent),
        long: percentCell(report.tradeBreakdown.long.largestWinningTradePercent),
        short: percentCell(report.tradeBreakdown.short.largestWinningTradePercent),
      },
    },
    {
      label: t('report.metric.largestWinnerShare'),
      cells: {
        all: percentCell(report.tradeBreakdown.all.largestWinnerShareOfGrossProfit),
        long: percentCell(report.tradeBreakdown.long.largestWinnerShareOfGrossProfit),
        short: percentCell(report.tradeBreakdown.short.largestWinnerShareOfGrossProfit),
      },
    },
    {
      label: t('report.metric.largestLosingTrade'),
      cells: {
        all: currencyCell(report.tradeBreakdown.all.largestLosingTrade === null ? null : -report.tradeBreakdown.all.largestLosingTrade, report.currency),
        long: currencyCell(report.tradeBreakdown.long.largestLosingTrade === null ? null : -report.tradeBreakdown.long.largestLosingTrade, report.currency),
        short: currencyCell(report.tradeBreakdown.short.largestLosingTrade === null ? null : -report.tradeBreakdown.short.largestLosingTrade, report.currency),
      },
    },
    {
      label: t('report.metric.largestLosingTradePercent'),
      cells: {
        all: percentCell(report.tradeBreakdown.all.largestLosingTradePercent === null ? null : -report.tradeBreakdown.all.largestLosingTradePercent),
        long: percentCell(report.tradeBreakdown.long.largestLosingTradePercent === null ? null : -report.tradeBreakdown.long.largestLosingTradePercent),
        short: percentCell(report.tradeBreakdown.short.largestLosingTradePercent === null ? null : -report.tradeBreakdown.short.largestLosingTradePercent),
      },
    },
    {
      label: t('report.metric.largestLoserShare'),
      cells: {
        all: percentCell(report.tradeBreakdown.all.largestLoserShareOfGrossLoss),
        long: percentCell(report.tradeBreakdown.long.largestLoserShareOfGrossLoss),
        short: percentCell(report.tradeBreakdown.short.largestLoserShareOfGrossLoss),
      },
    },
    {
      label: t('report.metric.avgBarsInTrades'),
      cells: {
        all: ratioCell(report.tradeBreakdown.all.avgBarsInTrades, 0),
        long: ratioCell(report.tradeBreakdown.long.avgBarsInTrades, 0),
        short: ratioCell(report.tradeBreakdown.short.avgBarsInTrades, 0),
      },
    },
    {
      label: t('report.metric.avgBarsInWinningTrades'),
      cells: {
        all: ratioCell(report.tradeBreakdown.all.avgBarsInWinningTrades, 0),
        long: ratioCell(report.tradeBreakdown.long.avgBarsInWinningTrades, 0),
        short: ratioCell(report.tradeBreakdown.short.avgBarsInWinningTrades, 0),
      },
    },
    {
      label: t('report.metric.avgBarsInLosingTrades'),
      cells: {
        all: ratioCell(report.tradeBreakdown.all.avgBarsInLosingTrades, 0),
        long: ratioCell(report.tradeBreakdown.long.avgBarsInLosingTrades, 0),
        short: ratioCell(report.tradeBreakdown.short.avgBarsInLosingTrades, 0),
      },
    },
  ]
}
