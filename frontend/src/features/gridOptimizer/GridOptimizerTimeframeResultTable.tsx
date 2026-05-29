import type { GridResult } from '../../lib/api'
import { cn } from '../../lib/cn'
import { useResponsiveLayout } from '../../lib/responsiveLayout'
import { useI18n } from '../../i18n'
import type {
  OptimizerParamColumn,
  OptimizerResultsSortKey,
  OptimizerResultsSortState,
  OptimizerTimeframeGroup,
} from './resultsTree'
import { formatOptimizerParamValue } from './resultsTree'
import GridOptimizerResultsRow from './GridOptimizerResultsRow'
import GridOptimizerResultsSortHeader from './GridOptimizerResultsSortHeader'
import { formatOptimizerWinRate } from './gridOptimizerResultFormatters'

interface GridOptimizerTimeframeResultTableProps {
  activeRunId: string | null
  rows: OptimizerTimeframeGroup['rows']
  paramColumns: OptimizerParamColumn[]
  tableSort: OptimizerResultsSortState
  onToggleSort: (key: OptimizerResultsSortKey) => void
  onOpenResultInStudio?: (result: GridResult) => void
  onCreateBotFromResult?: (result: GridResult) => void
}

export default function GridOptimizerTimeframeResultTable({
  activeRunId,
  rows,
  paramColumns,
  tableSort,
  onToggleSort,
  onOpenResultInStudio,
  onCreateBotFromResult,
}: GridOptimizerTimeframeResultTableProps) {
  const { t } = useI18n()
  const layout = useResponsiveLayout()

  if (layout.isCompact) {
    return (
      <div className="grid gap-2 p-2">
        {rows.map(({ index, result }) => (
          <article
            key={`${activeRunId ?? 'static'}-${index}`}
            className="rounded-lg border border-border/65 bg-[hsl(var(--surface-soft)/0.14)] p-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  #{index + 1}
                </div>
                <div
                  className={cn(
                    'mt-1 font-mono text-lg font-semibold',
                    result.total_return_pct >= 0
                      ? 'text-[hsl(var(--tv-green))]'
                      : 'text-[hsl(var(--tv-red))]',
                  )}
                >
                  {result.total_return_pct.toFixed(2)}%
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => onOpenResultInStudio?.(result)}
                  className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.24)] px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition hover:border-primary/35 hover:bg-[hsl(var(--surface-soft)/0.38)] hover:text-foreground"
                >
                  {t('scan.results.action.studio')}
                </button>
                <button
                  type="button"
                  onClick={() => onCreateBotFromResult?.(result)}
                  className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.24)] px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition hover:border-primary/35 hover:bg-[hsl(var(--surface-soft)/0.38)] hover:text-foreground"
                >
                  {t('scan.results.action.bot')}
                </button>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-md border border-border/50 bg-background/20 px-2.5 py-2">
                <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  {t('scan.results.column.trades')}
                </div>
                <div className="mt-1 text-sm font-semibold text-foreground">{result.num_trades}</div>
              </div>
              <div className="rounded-md border border-border/50 bg-background/20 px-2.5 py-2">
                <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  {t('scan.results.column.winRate')}
                </div>
                <div className="mt-1 text-sm font-semibold text-foreground">
                  {formatOptimizerWinRate(result.win_rate)}
                </div>
              </div>
              <div className="rounded-md border border-border/50 bg-background/20 px-2.5 py-2">
                <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  {t('scan.results.column.drawdown')}
                </div>
                <div className="mt-1 text-sm font-semibold text-[hsl(var(--tv-red))]">
                  {result.max_drawdown_pct.toFixed(2)}%
                </div>
              </div>
              <div className="rounded-md border border-border/50 bg-background/20 px-2.5 py-2">
                <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  {t('scan.results.column.profitFactorShort')}
                </div>
                <div className="mt-1 text-sm font-semibold text-foreground">
                  {(result.profit_factor ?? 0).toFixed(2)}
                </div>
              </div>
            </div>

            {paramColumns.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {paramColumns.map((column) => (
                  <span
                    key={`${index}-${column.id}`}
                    className="inline-flex max-w-full items-center gap-1 rounded-full border border-border/60 bg-[hsl(var(--surface-soft)/0.20)] px-2.5 py-1 text-[11px]"
                  >
                    <span className="truncate text-muted-foreground">{column.label}</span>
                    <span className="font-mono font-semibold text-foreground">
                      {formatOptimizerParamValue(result.inputs?.[column.id])}
                    </span>
                  </span>
                ))}
              </div>
            ) : null}
          </article>
        ))}
      </div>
    )
  }

  return (
    <div className="overflow-auto">
      <table className="w-full min-w-max text-sm">
        <thead className="bg-[hsl(var(--surface-soft)/0.18)]">
          <tr>
            <th className="px-3 py-2 text-left">
              <GridOptimizerResultsSortHeader
                sortKey="rank"
                label="#"
                tableSort={tableSort}
                onToggleSort={onToggleSort}
              />
            </th>
            {paramColumns.map((column) => (
              <th key={column.id} className="px-3 py-2 text-left">
                <GridOptimizerResultsSortHeader
                  sortKey={`param:${column.id}`}
                  label={column.label}
                  tableSort={tableSort}
                  onToggleSort={onToggleSort}
                />
              </th>
            ))}
            <th className="px-3 py-2 text-right">
              <GridOptimizerResultsSortHeader
                sortKey="total_return_pct"
                label={t('scan.results.column.return')}
                align="right"
                tableSort={tableSort}
                onToggleSort={onToggleSort}
              />
            </th>
            <th className="px-3 py-2 text-right">
              <GridOptimizerResultsSortHeader
                sortKey="num_trades"
                label={t('scan.results.column.trades')}
                align="right"
                tableSort={tableSort}
                onToggleSort={onToggleSort}
              />
            </th>
            <th className="px-3 py-2 text-right">
              <GridOptimizerResultsSortHeader
                sortKey="win_rate"
                label={t('scan.results.column.winRate')}
                align="right"
                tableSort={tableSort}
                onToggleSort={onToggleSort}
              />
            </th>
            <th className="px-3 py-2 text-right">
              <GridOptimizerResultsSortHeader
                sortKey="max_drawdown_pct"
                label={t('scan.results.column.drawdown')}
                align="right"
                tableSort={tableSort}
                onToggleSort={onToggleSort}
              />
            </th>
            <th className="px-3 py-2 text-right">
              <GridOptimizerResultsSortHeader
                sortKey="sharpe_ratio"
                label={t('scan.results.column.sharpe')}
                align="right"
                tableSort={tableSort}
                onToggleSort={onToggleSort}
              />
            </th>
            <th className="px-3 py-2 text-right">
              <GridOptimizerResultsSortHeader
                sortKey="profit_factor"
                label={t('scan.results.column.profitFactorShort')}
                align="right"
                tableSort={tableSort}
                onToggleSort={onToggleSort}
              />
            </th>
            <th className="px-3 py-2 text-left">{t('scan.results.column.actions')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ index, result }) => (
            <GridOptimizerResultsRow
              key={`${activeRunId ?? 'static'}-${index}`}
              activeRunId={activeRunId}
              index={index}
              result={result}
              paramColumns={paramColumns}
              onOpenResultInStudio={onOpenResultInStudio}
              onCreateBotFromResult={onCreateBotFromResult}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}
