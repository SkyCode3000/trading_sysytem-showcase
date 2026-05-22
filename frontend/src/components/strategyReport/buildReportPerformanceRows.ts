import type { StrategyReportModel } from '../../lib/strategyReport'
import {
  currencyCell,
  durationCell,
  emptyCell,
  integerCell,
  percentCell,
  ratioCell,
  type ReportTranslate,
  type ReportRow,
} from './reportShared'

export function buildPerformanceRows(report: StrategyReportModel, t: ReportTranslate): ReportRow[] {
  const basePercent = report.baseCapital > 0 ? (report.summary.openPnl / report.baseCapital) * 100 : null

  return [
    {
      label: t('report.metric.initialCapital'),
      cells: {
        all: currencyCell(report.baseCapital, report.currency),
        long: emptyCell(),
        short: emptyCell(),
      },
    },
    {
      label: t('report.metric.openPnl'),
      cells: {
        all: currencyCell(report.summary.openPnl, report.currency, { percent: basePercent }),
        long: currencyCell(report.summary.openLongPnl, report.currency),
        short: currencyCell(report.summary.openShortPnl, report.currency),
      },
    },
    {
      label: t('report.metric.netPnl'),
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
      label: t('report.metric.grossProfit'),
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
      label: t('report.metric.grossLoss'),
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
      label: t('report.metric.profitFactor'),
      cells: {
        all: ratioCell(report.summary.profitFactor),
        long: ratioCell(report.tradeBreakdown.long.profitFactor),
        short: ratioCell(report.tradeBreakdown.short.profitFactor),
      },
    },
    {
      label: t('report.metric.commissionPaid'),
      cells: {
        all: currencyCell(-report.summary.estimatedCommission, report.currency, {
          positiveIsGood: false,
        }),
        long: emptyCell(),
        short: emptyCell(),
      },
    },
    {
      label: t('report.metric.expectedPayoff'),
      cells: {
        all: currencyCell(report.tradeBreakdown.all.avgPnl, report.currency),
        long: currencyCell(report.tradeBreakdown.long.avgPnl, report.currency),
        short: currencyCell(report.tradeBreakdown.short.avgPnl, report.currency),
      },
    },
  ]
}

export function buildBenchmarkRows(report: StrategyReportModel, t: ReportTranslate): ReportRow[] {
  return [
    {
      label: t('report.metric.buyHoldReturn'),
      cells: {
        all: currencyCell(report.summary.buyHoldReturn, report.currency, {
          percent: report.summary.buyHoldPercent,
        }),
      },
    },
    {
      label: t('report.metric.buyHoldGain'),
      cells: {
        all: percentCell(report.summary.buyHoldPercent),
      },
    },
    {
      label: t('report.metric.strategyOutperformance'),
      cells: {
        all: currencyCell(report.summary.outperformance, report.currency),
      },
    },
  ]
}

export function buildRiskRows(report: StrategyReportModel, t: ReportTranslate): ReportRow[] {
  return [
    {
      label: t('report.metric.sharpeRatio'),
      cells: { all: ratioCell(report.riskAdjusted.sharpeRatio) },
    },
    {
      label: t('report.metric.sortinoRatio'),
      cells: { all: ratioCell(report.riskAdjusted.sortinoRatio) },
    },
  ]
}

export function buildCapitalUsageRows(report: StrategyReportModel, t: ReportTranslate): ReportRow[] {
  return [
    {
      label: t('report.metric.annualizedReturn'),
      cells: {
        all: percentCell(report.capitalEfficiency.cagrPercent),
        long: percentCell(report.baseCapital > 0 ? (report.tradeBreakdown.long.netProfit / report.baseCapital) * 100 : null),
        short: percentCell(report.baseCapital > 0 ? (report.tradeBreakdown.short.netProfit / report.baseCapital) * 100 : null),
      },
    },
    {
      label: t('report.metric.returnOnInitialCapital'),
      cells: {
        all: percentCell(report.summary.netProfitPercent),
        long: percentCell(report.baseCapital > 0 ? (report.tradeBreakdown.long.netProfit / report.baseCapital) * 100 : null),
        short: percentCell(report.baseCapital > 0 ? (report.tradeBreakdown.short.netProfit / report.baseCapital) * 100 : null),
      },
    },
    {
      label: t('report.metric.accountSizeRequired'),
      cells: {
        all: currencyCell(report.capitalEfficiency.accountSizeRequired, report.currency, {
          positiveIsGood: false,
        }),
      },
    },
    {
      label: t('report.metric.returnOnAccountSize'),
      cells: {
        all: percentCell(report.capitalEfficiency.returnOnAccountSizePercent),
      },
    },
    {
      label: t('report.metric.netProfitVsLargestLoss'),
      cells: {
        all: percentCell(report.capitalEfficiency.netProfitVsLargestLossPercent),
      },
    },
  ]
}

export function buildMarginRows(report: StrategyReportModel, t: ReportTranslate): ReportRow[] {
  return [
    {
      label: t('report.metric.avgMarginUsed'),
      cells: { all: currencyCell(report.capitalEfficiency.avgMarginUsed, report.currency) },
    },
    {
      label: t('report.metric.maxMarginUsed'),
      cells: { all: currencyCell(report.capitalEfficiency.maxMarginUsed, report.currency) },
    },
    {
      label: t('report.metric.marginEfficiency'),
      cells: { all: ratioCell(report.capitalEfficiency.marginEfficiency) },
    },
    {
      label: t('report.metric.marginCalls'),
      cells: { all: integerCell(report.capitalEfficiency.marginCalls) },
    },
  ]
}

export function buildRunupRows(report: StrategyReportModel, t: ReportTranslate): ReportRow[] {
  return [
    {
      label: t('report.metric.avgRunupDuration'),
      cells: { all: durationCell(report.runUps.averageDurationMs) },
    },
    {
      label: t('report.metric.avgRunup'),
      cells: { all: currencyCell(report.runUps.averageValue, report.currency) },
    },
    {
      label: t('report.metric.maxRunup'),
      cells: { all: currencyCell(report.runUps.maxValue, report.currency) },
    },
    {
      label: t('report.metric.maxRunupPercent'),
      cells: { all: percentCell(report.runUps.maxPercent) },
    },
  ]
}

export function buildDrawdownRows(report: StrategyReportModel, t: ReportTranslate): ReportRow[] {
  return [
    {
      label: t('report.metric.avgDrawdownDuration'),
      cells: { all: durationCell(report.drawdowns.averageDurationMs) },
    },
    {
      label: t('report.metric.avgDrawdown'),
      cells: {
        all: currencyCell(report.drawdowns.averageValue === null ? null : -report.drawdowns.averageValue, report.currency),
      },
    },
    {
      label: t('report.metric.maxDrawdown'),
      cells: { all: currencyCell(-report.drawdowns.maxValue, report.currency) },
    },
    {
      label: t('report.metric.maxDrawdownPercent'),
      cells: { all: percentCell(-report.drawdowns.maxPercent) },
    },
    {
      label: t('report.metric.returnOfMaxDrawdown'),
      cells: { all: ratioCell(report.drawdowns.returnOfMaxDrawdown) },
    },
  ]
}
