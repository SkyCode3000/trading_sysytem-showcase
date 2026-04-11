import type { StrategyReportModel } from '../../lib/strategyReport'
import {
  currencyCell,
  durationCell,
  emptyCell,
  integerCell,
  percentCell,
  ratioCell,
  type ReportRow,
} from './reportShared'

export function buildPerformanceRows(report: StrategyReportModel): ReportRow[] {
  const basePercent = report.baseCapital > 0 ? (report.summary.openPnl / report.baseCapital) * 100 : null
  const openLongPnl =
    report.summary.openTradesCount > 0 && report.summary.openTradeDirection === 'long'
      ? report.summary.openPnl
      : null
  const openShortPnl =
    report.summary.openTradesCount > 0 && report.summary.openTradeDirection === 'short'
      ? report.summary.openPnl
      : null

  return [
    {
      label: 'Initial capital',
      cells: {
        all: currencyCell(report.baseCapital, report.currency),
        long: emptyCell(),
        short: emptyCell(),
      },
    },
    {
      label: 'Open P&L',
      cells: {
        all: currencyCell(report.summary.openPnl, report.currency, { percent: basePercent }),
        long: currencyCell(openLongPnl, report.currency),
        short: currencyCell(openShortPnl, report.currency),
      },
    },
    {
      label: 'Net P&L',
      cells: {
        all: currencyCell(report.summary.netProfit, report.currency, {
          percent: report.summary.netProfitPercent,
        }),
        long: currencyCell(report.tradeBreakdown.long.netProfit, report.currency, {
          percent:
            report.baseCapital > 0 ? (report.tradeBreakdown.long.netProfit / report.baseCapital) * 100 : null,
        }),
        short: currencyCell(report.tradeBreakdown.short.netProfit, report.currency, {
          percent:
            report.baseCapital > 0 ? (report.tradeBreakdown.short.netProfit / report.baseCapital) * 100 : null,
        }),
      },
    },
    {
      label: 'Gross profit',
      cells: {
        all: currencyCell(report.summary.grossProfit, report.currency, {
          percent: report.baseCapital > 0 ? (report.summary.grossProfit / report.baseCapital) * 100 : null,
        }),
        long: currencyCell(report.tradeBreakdown.long.grossProfit, report.currency, {
          percent:
            report.baseCapital > 0 ? (report.tradeBreakdown.long.grossProfit / report.baseCapital) * 100 : null,
        }),
        short: currencyCell(report.tradeBreakdown.short.grossProfit, report.currency, {
          percent:
            report.baseCapital > 0 ? (report.tradeBreakdown.short.grossProfit / report.baseCapital) * 100 : null,
        }),
      },
    },
    {
      label: 'Gross loss',
      cells: {
        all: currencyCell(-report.summary.grossLossAbs, report.currency, {
          percent: report.baseCapital > 0 ? -(report.summary.grossLossAbs / report.baseCapital) * 100 : null,
        }),
        long: currencyCell(-report.tradeBreakdown.long.grossLossAbs, report.currency, {
          percent:
            report.baseCapital > 0 ? -(report.tradeBreakdown.long.grossLossAbs / report.baseCapital) * 100 : null,
        }),
        short: currencyCell(-report.tradeBreakdown.short.grossLossAbs, report.currency, {
          percent:
            report.baseCapital > 0 ? -(report.tradeBreakdown.short.grossLossAbs / report.baseCapital) * 100 : null,
        }),
      },
    },
    {
      label: 'Profit factor',
      cells: {
        all: ratioCell(report.summary.profitFactor),
        long: ratioCell(report.tradeBreakdown.long.profitFactor),
        short: ratioCell(report.tradeBreakdown.short.profitFactor),
      },
    },
    {
      label: 'Commission paid',
      cells: {
        all: currencyCell(-report.summary.estimatedCommission, report.currency, {
          positiveIsGood: false,
        }),
        long: emptyCell(),
        short: emptyCell(),
      },
    },
    {
      label: 'Expected payoff',
      cells: {
        all: currencyCell(report.tradeBreakdown.all.avgPnl, report.currency),
        long: currencyCell(report.tradeBreakdown.long.avgPnl, report.currency),
        short: currencyCell(report.tradeBreakdown.short.avgPnl, report.currency),
      },
    },
  ]
}

export function buildBenchmarkRows(report: StrategyReportModel): ReportRow[] {
  return [
    {
      label: 'Buy & hold return',
      cells: {
        all: currencyCell(report.summary.buyHoldReturn, report.currency, {
          percent: report.summary.buyHoldPercent,
        }),
      },
    },
    {
      label: 'Buy & hold % gain',
      cells: {
        all: percentCell(report.summary.buyHoldPercent),
      },
    },
    {
      label: 'Strategy outperformance',
      cells: {
        all: currencyCell(report.summary.outperformance, report.currency),
      },
    },
  ]
}

export function buildRiskRows(report: StrategyReportModel): ReportRow[] {
  return [
    {
      label: 'Sharpe ratio',
      cells: { all: ratioCell(report.riskAdjusted.sharpeRatio) },
    },
    {
      label: 'Sortino ratio',
      cells: { all: ratioCell(report.riskAdjusted.sortinoRatio) },
    },
  ]
}

export function buildCapitalUsageRows(report: StrategyReportModel): ReportRow[] {
  return [
    {
      label: 'Annualized return (CAGR)',
      cells: {
        all: percentCell(report.capitalEfficiency.cagrPercent),
        long: percentCell(report.baseCapital > 0 ? (report.tradeBreakdown.long.netProfit / report.baseCapital) * 100 : null),
        short: percentCell(report.baseCapital > 0 ? (report.tradeBreakdown.short.netProfit / report.baseCapital) * 100 : null),
      },
    },
    {
      label: 'Return on initial capital',
      cells: {
        all: percentCell(report.summary.netProfitPercent),
        long: percentCell(report.baseCapital > 0 ? (report.tradeBreakdown.long.netProfit / report.baseCapital) * 100 : null),
        short: percentCell(report.baseCapital > 0 ? (report.tradeBreakdown.short.netProfit / report.baseCapital) * 100 : null),
      },
    },
    {
      label: 'Account size required',
      cells: {
        all: currencyCell(report.capitalEfficiency.accountSizeRequired, report.currency, {
          positiveIsGood: false,
        }),
      },
    },
    {
      label: 'Return on account size required',
      cells: {
        all: percentCell(report.capitalEfficiency.returnOnAccountSizePercent),
      },
    },
    {
      label: 'Net profit as % of largest loss',
      cells: {
        all: percentCell(report.capitalEfficiency.netProfitVsLargestLossPercent),
      },
    },
  ]
}

export function buildMarginRows(report: StrategyReportModel): ReportRow[] {
  return [
    {
      label: 'Avg margin used',
      cells: { all: currencyCell(report.capitalEfficiency.avgMarginUsed, report.currency) },
    },
    {
      label: 'Max margin used',
      cells: { all: currencyCell(report.capitalEfficiency.maxMarginUsed, report.currency) },
    },
    {
      label: 'Margin efficiency',
      cells: { all: ratioCell(report.capitalEfficiency.marginEfficiency) },
    },
    {
      label: 'Margin calls',
      cells: { all: integerCell(report.capitalEfficiency.marginCalls) },
    },
  ]
}

export function buildRunupRows(report: StrategyReportModel): ReportRow[] {
  return [
    {
      label: 'Avg equity run-up duration (close-to-close)',
      cells: { all: durationCell(report.runUps.averageDurationMs) },
    },
    {
      label: 'Avg equity run-up (close-to-close)',
      cells: { all: currencyCell(report.runUps.averageValue, report.currency) },
    },
    {
      label: 'Max equity run-up (close-to-close)',
      cells: { all: currencyCell(report.runUps.maxValue, report.currency) },
    },
    {
      label: 'Max equity run-up as % of initial capital',
      cells: { all: percentCell(report.runUps.maxPercent) },
    },
  ]
}

export function buildDrawdownRows(report: StrategyReportModel): ReportRow[] {
  return [
    {
      label: 'Avg equity drawdown duration (close-to-close)',
      cells: { all: durationCell(report.drawdowns.averageDurationMs) },
    },
    {
      label: 'Avg equity drawdown (close-to-close)',
      cells: {
        all: currencyCell(report.drawdowns.averageValue === null ? null : -report.drawdowns.averageValue, report.currency),
      },
    },
    {
      label: 'Max equity drawdown (close-to-close)',
      cells: { all: currencyCell(-report.drawdowns.maxValue, report.currency) },
    },
    {
      label: 'Max equity drawdown as % of initial capital',
      cells: { all: percentCell(-report.drawdowns.maxPercent) },
    },
    {
      label: 'Return of max equity drawdown',
      cells: { all: ratioCell(report.drawdowns.returnOfMaxDrawdown) },
    },
  ]
}
