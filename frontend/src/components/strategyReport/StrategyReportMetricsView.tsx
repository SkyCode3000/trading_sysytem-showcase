import { useLayoutEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import { cn } from '../../lib/cn'
import type { StrategyReportModel } from '../../lib/strategyReport'
import type { StrategyReportMetricsTab } from '../../lib/userSettings'
import {
  LayerChip,
  PanelCard,
  SectionTable,
} from './reportFormatting'
import {
  metricTone,
  toneClassName,
  type ReportRow,
} from './reportShared'
import {
  BenchmarkingCard,
  DistributionChart,
  OverviewChart,
  type OverviewLayers,
  ProfitStructureChart,
  WinLossDonut,
} from './StrategyReportCharts'
import type { StrategyReportSummaryCard } from './reportPanelSummary'

type StrategyReportMetricsViewProps = {
  benchmarkRows: ReportRow[]
  capitalUsageRows: ReportRow[]
  chartLayers: OverviewLayers
  drawdownRows: ReportRow[]
  marginRows: ReportRow[]
  metricsTab: StrategyReportMetricsTab
  performanceRows: ReportRow[]
  report: StrategyReportModel
  riskRows: ReportRow[]
  runupRows: ReportRow[]
  setChartLayers: Dispatch<SetStateAction<OverviewLayers>>
  summaryCards: StrategyReportSummaryCard[]
  tradeDetailRows: ReportRow[]
}

export default function StrategyReportMetricsView({
  benchmarkRows,
  capitalUsageRows,
  chartLayers,
  drawdownRows,
  marginRows,
  metricsTab,
  performanceRows,
  report,
  riskRows,
  runupRows,
  setChartLayers,
  summaryCards,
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
      className="flex-1 overflow-auto px-4 py-3.5"
      onScroll={(event) => {
        tabScrollPositionsRef.current[metricsTab] = event.currentTarget.scrollTop
      }}
    >
      {metricsTab === 'overview' ? (
        <div className="space-y-3.5">
          <div className="grid gap-3 xl:grid-cols-5">
            {summaryCards.map((card) => (
              <div key={card.label} className="rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.26)] px-3.5 py-3">
                <div className="text-[11px] font-medium text-muted-foreground">{card.label}</div>
                <div className={cn('mt-1.5 text-[1.3rem] font-semibold leading-none', toneClassName[card.tone])}>
                  {card.value}
                </div>
                {card.secondary ? <div className="mt-1.5 text-[11px] text-muted-foreground">{card.secondary}</div> : null}
              </div>
            ))}
          </div>

          <div className="rounded-[16px] border border-border/70 bg-[hsl(var(--surface-soft)/0.2)] p-3.5">
            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              <LayerChip active={chartLayers.equity} label="Equity" accent="text-[hsl(var(--tv-green))]" onClick={() => setChartLayers((prev) => ({ ...prev, equity: !prev.equity }))} />
              <LayerChip active={chartLayers.buyHold} label="Buy & hold" accent="text-foreground/70" onClick={() => setChartLayers((prev) => ({ ...prev, buyHold: !prev.buyHold }))} />
              <LayerChip active={chartLayers.pnlBars} label="Trades executions" accent="text-[hsl(var(--tv-blue))]" onClick={() => setChartLayers((prev) => ({ ...prev, pnlBars: !prev.pnlBars }))} />
              <LayerChip active={chartLayers.drawdown} label="Run-up / Drawdowns" accent="text-[hsl(var(--tv-red))]" onClick={() => setChartLayers((prev) => ({ ...prev, drawdown: !prev.drawdown }))} />
            </div>
            <OverviewChart
              layers={chartLayers}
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
        <div className="space-y-4">
          <div className="grid gap-5 xl:grid-cols-2">
            <PanelCard title="Profit structure">
              <ProfitStructureChart
                items={[
                  { label: 'Total profit', value: report.summary.grossProfit, tone: 'profit' },
                  { label: 'Total loss', value: -report.summary.grossLossAbs, tone: 'loss' },
                  { label: 'Open P&L', value: report.summary.openPnl, tone: metricTone(report.summary.openPnl) },
                  { label: 'Commission', value: -report.summary.estimatedCommission, tone: 'loss' },
                  { label: 'Total P&L', value: report.summary.netProfit, tone: metricTone(report.summary.netProfit) },
                ]}
              />
            </PanelCard>
            <PanelCard title="Benchmarking">
              <BenchmarkingCard benchmark={report.benchmark} />
            </PanelCard>
          </div>
          <SectionTable title="Returns" columns={['all', 'long', 'short']} rows={performanceRows} />
          <SectionTable title="Benchmark comparison" columns={['all']} rows={benchmarkRows} />
          <SectionTable title="Risk-adjusted performance" columns={['all']} rows={riskRows} />
        </div>
      ) : null}

      {metricsTab === 'tradesAnalysis' ? (
        <div className="space-y-4">
          <div className="grid gap-5 xl:grid-cols-2">
            <PanelCard title="P&L distribution">
              <DistributionChart
                buckets={report.tradeDistribution.buckets}
                averageLossPercent={report.tradeDistribution.averageLossPercent}
                averageProfitPercent={report.tradeDistribution.averageProfitPercent}
              />
            </PanelCard>
            <PanelCard title="Win/loss ratio">
              <WinLossDonut
                wins={report.tradeDistribution.winCount}
                losses={report.tradeDistribution.lossCount}
                breakeven={report.tradeDistribution.breakevenCount}
                total={report.summary.totalTrades}
              />
            </PanelCard>
          </div>
          <SectionTable title="Details" columns={['all', 'long', 'short']} rows={tradeDetailRows} />
        </div>
      ) : null}

      {metricsTab === 'capital' ? (
        <div className="space-y-4">
          <SectionTable title="Capital usage" columns={['all', 'long', 'short']} rows={capitalUsageRows} />
          <SectionTable title="Margin usage" columns={['all']} rows={marginRows} />
        </div>
      ) : null}

      {metricsTab === 'runups' ? (
        <div className="space-y-4">
          <SectionTable title="Run-ups" columns={['all']} rows={runupRows} />
          <SectionTable title="Drawdowns" columns={['all']} rows={drawdownRows} />
        </div>
      ) : null}
    </div>
  )
}
