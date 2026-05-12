import type { GridResult } from '../../lib/api'
import type {
  OptimizerParamColumn,
  OptimizerResultsSortKey,
  OptimizerResultsSortState,
  OptimizerTimeframeGroup,
} from './resultsTree'
import GridOptimizerResultsRow from './GridOptimizerResultsRow'
import GridOptimizerResultsSortHeader from './GridOptimizerResultsSortHeader'
import { optimizerResultSignature } from './optimizerResultIdentity'

interface GridOptimizerTimeframeResultTableProps {
  activeRunId: string | null
  rows: OptimizerTimeframeGroup['rows']
  paramColumns: OptimizerParamColumn[]
  tableSort: OptimizerResultsSortState
  onToggleSort: (key: OptimizerResultsSortKey) => void
  onOpenResultInStudio?: (result: GridResult) => void
  onCreateBotFromResult?: (result: GridResult) => void
  highlightedResultSignature?: string | null
}

export default function GridOptimizerTimeframeResultTable({
  activeRunId,
  rows,
  paramColumns,
  tableSort,
  onToggleSort,
  onOpenResultInStudio,
  onCreateBotFromResult,
  highlightedResultSignature,
}: GridOptimizerTimeframeResultTableProps) {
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
                label="Return %"
                align="right"
                tableSort={tableSort}
                onToggleSort={onToggleSort}
              />
            </th>
            <th className="px-3 py-2 text-right">
              <GridOptimizerResultsSortHeader
                sortKey="num_trades"
                label="Trades"
                align="right"
                tableSort={tableSort}
                onToggleSort={onToggleSort}
              />
            </th>
            <th className="px-3 py-2 text-right">
              <GridOptimizerResultsSortHeader
                sortKey="win_rate"
                label="Win %"
                align="right"
                tableSort={tableSort}
                onToggleSort={onToggleSort}
              />
            </th>
            <th className="px-3 py-2 text-right">
              <GridOptimizerResultsSortHeader
                sortKey="max_drawdown_pct"
                label="DD %"
                align="right"
                tableSort={tableSort}
                onToggleSort={onToggleSort}
              />
            </th>
            <th className="px-3 py-2 text-right">
              <GridOptimizerResultsSortHeader
                sortKey="sharpe_ratio"
                label="Sharpe"
                align="right"
                tableSort={tableSort}
                onToggleSort={onToggleSort}
              />
            </th>
            <th className="px-3 py-2 text-right">
              <GridOptimizerResultsSortHeader
                sortKey="profit_factor"
                label="PF"
                align="right"
                tableSort={tableSort}
                onToggleSort={onToggleSort}
              />
            </th>
            <th className="px-3 py-2 text-left">Actions</th>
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
              isHighlighted={
                highlightedResultSignature === optimizerResultSignature(result)
              }
              onOpenResultInStudio={onOpenResultInStudio}
              onCreateBotFromResult={onCreateBotFromResult}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}
