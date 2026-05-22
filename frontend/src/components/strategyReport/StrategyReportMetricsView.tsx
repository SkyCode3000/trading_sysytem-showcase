import { useLayoutEffect, useRef } from 'react'
import { cn } from '../../lib/cn'
import type { StrategyReportModel } from '../../lib/strategyReport'
import type { StrategyReportMetricsTab } from '../../lib/userSettings'
import {
  PanelCard,
  SectionTable,
} from './reportFormatting'
import {
  metricTone,
  toneClassName,
  type ReportRow,
  type ReportTranslate,
} from './reportShared'
import {
  BenchmarkingCard,
  DistributionChart,
  OverviewChart,
  ProfitStructureChart,
  WinLossDonut,
} from './StrategyReportCharts'
import type { StrategyReportSummaryCard } from './reportPanelSummary'

type StrategyReportMetricsViewProps = {
  benchmarkRows: ReportRow[]
  capitalUsageRows: ReportRow[]
  drawdownRows: ReportRow[]
  marginRows: ReportRow[]
  metricsTab: StrategyReportMetricsTab
  performanceRows: ReportRow[]
  report: StrategyReportModel
  riskRows: ReportRow[]
  runupRows: ReportRow[]
  summaryCards: StrategyReportSummaryCard[]
  t: ReportTranslate
  tradeDetailRows: ReportRow[]
}

const summaryCardChrome: Record<StrategyReportSummaryCard['tone'], string> = {
  default: 'border-border/65 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.24),hsl(var(--background)/0.08))]',
  muted: 'border-border/60 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.20),hsl(var(--background)/0.08))]',
  profit: 'border-[hsl(var(--tv-green)/0.20)] bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.25),hsl(var(--background)/0.08))]',
  loss: 'border-[hsl(var(--tv-red)/0.22)] bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.25),hsl(var(--background)/0.08))]',
}

export default function StrategyReportMetricsView({
  benchmarkRows,
  capitalUsageRows,
  drawdownRows,
  marginRows,
  metricsTab,
  performanceRows,
  report,
  riskRows,
  runupRows,
  summaryCards,
  t,
  tradeDetailRows,
}: StrategyReportMetricsViewProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const tabScrollPositionsRef = useRef<Partial<Record<StrategyReportMetricsTab, number>>>({})

  useLayoutEffect(() => {
    const element = scrollContainerRef.current
    if (!element) return
    element.scrollTop = tabScrollPositionsRef.current[metricsTab] ?? 0
  }, [metricsTab])

  return (
    <div
      ref={scrollContainerRef}
      className="flex-1 overflow-auto px-2 py-2"
      onScroll={(event) => {
        tabScrollPositionsRef.current[metricsTab] = event.currentTarget.scrollTop
      }}
    >
      {metricsTab === 'overview' ? (
        <div className="space-y-2.5">
          <div className="grid gap-2 xl:grid-cols-5">
            {summaryCards.map((card) => (
              <div
                key={card.label}
                className={cn(
                  'relative overflow-hidden rounded-lg border px-3 py-2.5 shadow-[inset_0_1px_0_hsl(0_0%_100%/0.035)]',
                  summaryCardChrome[card.tone],
                )}
              >
                <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/18 to-transparent" />
                <div className="text-[10px] font-medium text-muted-foreground">{card.label}</div>
                <div className={cn('mt-1 text-[1.18rem] font-semibold leading-none', toneClassName[card.tone])}>
                  {card.value}
                </div>
                {card.secondary ? <div className="mt-1 text-[10px] text-muted-foreground">{card.secondary}</div> : null}
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-border/65 bg-[hsl(var(--surface-soft)/0.10)] p-0.5 shadow-[inset_0_1px_0_hsl(0_0%_100%/0.035)]">
            <OverviewChart
              t={t}
              times={report.chart.times}
              equityPercent={report.chart.equityPercent}
              buyHoldPercent={report.chart.buyHoldPercent}
              drawdownPercent={report.chart.drawdownPercent}
              pnlDeltaPercent={report.chart.pnlDeltaPercent}
            />
          </div>
        </div>
      ) : null}

      {metricsTab === 'performance' ? (
        <div className="space-y-3">
          <div className="grid gap-3 xl:grid-cols-2">
            <PanelCard title={t('report.card.profitStructure')}>
              <ProfitStructureChart
                items={[
                  { label: t('report.metric.totalProfit'), value: report.summary.grossProfit, tone: 'profit' },
                  { label: t('report.metric.totalLoss'), value: -report.summary.grossLossAbs, tone: 'loss' },
                  { label: t('report.metric.openPnl'), value: report.summary.openPnl, tone: metricTone(report.summary.openPnl) },
                  { label: t('report.metric.commission'), value: -report.summary.estimatedCommission, tone: 'loss' },
                  { label: t('report.metric.totalPnl'), value: report.summary.netProfit, tone: metricTone(report.summary.netProfit) },
                ]}
              />
            </PanelCard>
            <PanelCard title={t('report.card.benchmarking')}>
              <BenchmarkingCard benchmark={report.benchmark} t={t} />
            </PanelCard>
          </div>
          <SectionTable title={t('report.table.returns')} columns={['all', 'long', 'short']} rows={performanceRows} t={t} />
          <SectionTable title={t('report.table.benchmarkComparison')} columns={['all']} rows={benchmarkRows} t={t} />
          <SectionTable title={t('report.table.riskAdjusted')} columns={['all']} rows={riskRows} t={t} />
        </div>
      ) : null}

      {metricsTab === 'tradesAnalysis' ? (
        <div className="space-y-3">
          <div className="grid gap-3 xl:grid-cols-2">
            <PanelCard title={t('report.card.pnlDistribution')}>
              <DistributionChart
                t={t}
                buckets={report.tradeDistribution.buckets}
                averageLossPercent={report.tradeDistribution.averageLossPercent}
                averageProfitPercent={report.tradeDistribution.averageProfitPercent}
              />
            </PanelCard>
            <PanelCard title={t('report.card.winLossRatio')}>
              <WinLossDonut
                t={t}
                wins={report.tradeDistribution.winCount}
                losses={report.tradeDistribution.lossCount}
                breakeven={report.tradeDistribution.breakevenCount}
                total={report.summary.totalTrades}
              />
            </PanelCard>
          </div>
          <SectionTable title={t('report.table.details')} columns={['all', 'long', 'short']} rows={tradeDetailRows} t={t} />
        </div>
      ) : null}

      {metricsTab === 'capital' ? (
        <div className="space-y-3">
          <SectionTable title={t('report.table.capitalUsage')} columns={['all', 'long', 'short']} rows={capitalUsageRows} t={t} />
          <SectionTable title={t('report.table.marginUsage')} columns={['all']} rows={marginRows} t={t} />
        </div>
      ) : null}

      {metricsTab === 'runups' ? (
        <div className="space-y-3">
          <SectionTable title={t('report.table.runups')} columns={['all']} rows={runupRows} t={t} />
          <SectionTable title={t('report.table.drawdowns')} columns={['all']} rows={drawdownRows} t={t} />
        </div>
      ) : null}
    </div>
  )
}
