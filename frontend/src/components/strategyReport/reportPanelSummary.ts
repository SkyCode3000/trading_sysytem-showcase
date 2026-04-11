import type { StrategyReportModel } from '../../lib/strategyReport'
import {
  formatSignedNumber,
  formatSignedPercent,
  metricTone,
  type MetricTone,
} from './reportShared'

export type StrategyReportSummaryCard = {
  label: string
  value: string
  secondary: string | null
  tone: MetricTone
}

export const buildProfitableTradesSecondary = (report: StrategyReportModel) =>
  report.summary.winRate === null
    ? null
    : `${report.summary.winningTrades}/${report.summary.totalTrades}`

export const buildStrategyReportSummaryCards = (
  report: StrategyReportModel,
): StrategyReportSummaryCard[] => [
  {
    label: 'Total P&L',
    value: `${formatSignedNumber(report.summary.netProfit)} ${report.currency}`,
    secondary: formatSignedPercent(report.summary.netProfitPercent),
    tone: metricTone(report.summary.netProfit),
  },
  {
    label: 'Max equity drawdown',
    value: `${report.summary.maxDrawdown.toFixed(2)} ${report.currency}`,
    secondary: formatSignedPercent(-report.summary.maxDrawdownPercent),
    tone: 'loss',
  },
  {
    label: 'Total trades',
    value: report.summary.totalTrades.toLocaleString('en-US'),
    secondary: report.summary.openTradesCount > 0 ? `${report.summary.openTradesCount} open` : null,
    tone: 'default',
  },
  {
    label: 'Profitable trades',
    value: report.summary.winRate === null ? '--' : `${report.summary.winRate.toFixed(2)}%`,
    secondary: buildProfitableTradesSecondary(report),
    tone: 'default',
  },
  {
    label: 'Profit factor',
    value: report.summary.profitFactor === null ? '--' : report.summary.profitFactor.toFixed(3),
    secondary:
      report.summary.buyHoldPercent === 0
        ? null
        : `vs buy & hold ${formatSignedPercent(report.summary.buyHoldPercent)}`,
    tone: 'default',
  },
]
