import type { GridResult } from '../../lib/api'
import { useI18n } from '../../i18n'
import type {
  OptimizerParamColumn,
  OptimizerResultsSortKey,
  OptimizerResultsSortState,
  OptimizerTimeframeGroup,
} from './resultsTree'
import GridOptimizerResultsRow from './GridOptimizerResultsRow'
import GridOptimizerResultsSortHeader from './GridOptimizerResultsSortHeader'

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
