import type { StrategyReportModel } from '../../lib/strategyReport'
import {
  formatSignedNumber,
  formatSignedPercent,
  metricTone,
  type ReportTranslate,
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
  t: ReportTranslate,
): StrategyReportSummaryCard[] => [
  {
    label: t('report.metric.totalPnl'),
    value: `${formatSignedNumber(report.summary.netProfit)} ${report.currency}`,
    secondary: formatSignedPercent(report.summary.netProfitPercent),
    tone: metricTone(report.summary.netProfit),
  },
  {
    label: t('report.metric.maxDrawdown'),
    value: `${report.summary.maxDrawdown.toFixed(2)} ${report.currency}`,
    secondary: formatSignedPercent(-report.summary.maxDrawdownPercent),
    tone: 'loss',
  },
  {
    label: t('report.metric.totalTrades'),
    value: report.summary.totalTrades.toLocaleString('en-US'),
    secondary:
      report.summary.openTradesCount > 0
        ? t('report.summary.openTrades', { count: report.summary.openTradesCount })
        : null,
    tone: 'default',
  },
  {
    label: t('report.metric.profitableTrades'),
    value: report.summary.winRate === null ? '--' : `${report.summary.winRate.toFixed(2)}%`,
    secondary: buildProfitableTradesSecondary(report),
    tone: 'default',
  },
  {
    label: t('report.metric.profitFactor'),
    value: report.summary.profitFactor === null ? '--' : report.summary.profitFactor.toFixed(3),
    secondary:
      report.summary.buyHoldPercent === 0
        ? null
        : t('report.summary.vsBuyHold', {
            value: formatSignedPercent(report.summary.buyHoldPercent),
          }),
    tone: 'default',
  },
]
