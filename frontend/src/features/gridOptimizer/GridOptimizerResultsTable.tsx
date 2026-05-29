import type { GridResult } from '../../lib/api'
import { cn } from '../../lib/cn'
import { useResponsiveLayout } from '../../lib/responsiveLayout'
import { useI18n } from '../../i18n'
import {
  type OptimizerParamColumn,
  type OptimizerResultsSortKey,
  type OptimizerResultsSortState,
  type OptimizerSymbolGroup,
  type OptimizerTimeframeGroup,
} from './resultsTree'
import { formatOptimizerResultCount, formatOptimizerWinRate } from './gridOptimizerResultFormatters'
import GridOptimizerResultsSummaryMetric from './GridOptimizerResultsSummaryMetric'
import GridOptimizerTimeframeResultTable from './GridOptimizerTimeframeResultTable'

interface GridOptimizerResultsTableProps {
  activeRunId: string | null
  groupedResults: OptimizerSymbolGroup[]
  expandedSymbols: Set<string>
  expandedTimeframes: Set<string>
  paramColumns: OptimizerParamColumn[]
  sortedRowsByTimeframeKey: Map<string, OptimizerTimeframeGroup['rows']>
  tableSort: OptimizerResultsSortState
  onToggleSort: (key: OptimizerResultsSortKey) => void
  onToggleSymbol: (symbol: string, firstTimeframeKey?: string) => void
  onToggleTimeframe: (key: string) => void
  onOpenResultInStudio?: (result: GridResult) => void
  onCreateBotFromResult?: (result: GridResult) => void
}

export default function GridOptimizerResultsTable({
  activeRunId,
  groupedResults,
  expandedSymbols,
  expandedTimeframes,
  paramColumns,
  sortedRowsByTimeframeKey,
  tableSort,
  onToggleSort,
  onToggleSymbol,
  onToggleTimeframe,
  onOpenResultInStudio,
  onCreateBotFromResult,
}: GridOptimizerResultsTableProps) {
  const { t } = useI18n()
  const layout = useResponsiveLayout()
  return (
    <div className="flex-1 min-h-0 overflow-auto p-3">
      <div className={cn('space-y-3', layout.isCompact ? 'min-w-0' : 'min-w-max')}>
        {groupedResults.map((symbolGroup) => {
          const symbolExpanded = expandedSymbols.has(symbolGroup.symbol)
          return (
            <section
              key={symbolGroup.symbol}
              className="overflow-hidden rounded-[18px] border border-border/70 bg-[hsl(var(--surface-soft)/0.1)]"
            >
              <button
                type="button"
                className="flex w-full items-center justify-between gap-4 border-b border-border/60 bg-[hsl(var(--surface-soft)/0.16)] px-4 py-3 text-left transition-colors hover:bg-[hsl(var(--surface-soft)/0.22)]"
                onClick={() => onToggleSymbol(symbolGroup.symbol, symbolGroup.timeframes[0]?.key)}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.3)] text-xs font-semibold text-muted-foreground">
                    {symbolExpanded ? '-' : '+'}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-foreground">{symbolGroup.symbol}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {t('scan.results.symbolSummary', {
                        results: formatOptimizerResultCount(symbolGroup.rows.length),
                        timeframes: formatOptimizerResultCount(symbolGroup.timeframes.length),
                      })}
                    </div>
                  </div>
                </div>
                <div className={cn('shrink-0 grid-cols-3 gap-5', layout.isCompact ? 'hidden' : 'grid')}>
                  <GridOptimizerResultsSummaryMetric
                    label={t('scan.results.metric.bestReturn')}
                    value={`${symbolGroup.bestResult?.total_return_pct.toFixed(2) ?? '--'}%`}
                    valueClassName={
                      symbolGroup.bestResult && symbolGroup.bestResult.total_return_pct >= 0
                        ? 'text-[hsl(var(--tv-green))]'
                        : 'text-[hsl(var(--tv-red))]'
                    }
                  />
                  <GridOptimizerResultsSummaryMetric
                    label={t('scan.results.metric.bestSharpe')}
                    value={symbolGroup.bestResult ? symbolGroup.bestResult.sharpe_ratio.toFixed(2) : '--'}
                  />
                  <GridOptimizerResultsSummaryMetric
                    label={t('scan.results.metric.bestWin')}
                    value={symbolGroup.bestResult ? formatOptimizerWinRate(symbolGroup.bestResult.win_rate) : '--'}
                  />
                </div>
              </button>

              {symbolExpanded && (
                <div className="space-y-3 p-3">
                  {symbolGroup.timeframes.map((timeframeGroup) => {
                    const timeframeExpanded = expandedTimeframes.has(timeframeGroup.key)
                    return (
                      <section
                        key={timeframeGroup.key}
                        className="overflow-hidden rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.12)]"
                      >
                        <button
                          type="button"
                          className="flex w-full items-center justify-between gap-4 border-b border-border/60 bg-[hsl(var(--surface-soft)/0.18)] px-4 py-3 text-left transition-colors hover:bg-[hsl(var(--surface-soft)/0.24)]"
                          onClick={() => onToggleTimeframe(timeframeGroup.key)}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border/60 bg-[hsl(var(--surface-soft)/0.28)] text-[11px] font-semibold text-muted-foreground">
                              {timeframeExpanded ? '-' : '+'}
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-sm font-medium text-foreground">
                                {timeframeGroup.timeframe}
                              </div>
                              <div className="mt-1 text-xs text-muted-foreground">
                                {t('scan.results.scannedConfigs', {
                                  count: formatOptimizerResultCount(timeframeGroup.rows.length),
                                })}
                              </div>
                            </div>
                          </div>
                          <div className={cn('shrink-0 grid-cols-3 gap-5', layout.isCompact ? 'hidden' : 'grid')}>
                            <GridOptimizerResultsSummaryMetric
                              label={t('scan.results.metric.bestReturn')}
                              value={`${timeframeGroup.bestResult?.total_return_pct.toFixed(2) ?? '--'}%`}
                              valueClassName={
                                timeframeGroup.bestResult && timeframeGroup.bestResult.total_return_pct >= 0
                                  ? 'text-[hsl(var(--tv-green))]'
                                  : 'text-[hsl(var(--tv-red))]'
                              }
                            />
                            <GridOptimizerResultsSummaryMetric
                              label={t('scan.results.metric.drawdown')}
                              value={
                                timeframeGroup.bestResult
                                  ? `${timeframeGroup.bestResult.max_drawdown_pct.toFixed(2)}%`
                                  : '--'
                              }
                              valueClassName="text-[hsl(var(--tv-red))]"
                            />
                            <GridOptimizerResultsSummaryMetric
                              label={t('scan.results.metric.profitFactor')}
                              value={
                                timeframeGroup.bestResult
                                  ? (timeframeGroup.bestResult.profit_factor ?? 0).toFixed(2)
                                  : '--'
                              }
                            />
                          </div>
                        </button>

                        {timeframeExpanded && (
                          <GridOptimizerTimeframeResultTable
                            activeRunId={activeRunId}
                            rows={sortedRowsByTimeframeKey.get(timeframeGroup.key) ?? timeframeGroup.rows}
                            paramColumns={paramColumns}
                            tableSort={tableSort}
                            onToggleSort={onToggleSort}
                            onOpenResultInStudio={onOpenResultInStudio}
                            onCreateBotFromResult={onCreateBotFromResult}
                          />
                        )}
                      </section>
                    )
                  })}
                </div>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
