import type { GridResult } from '../../lib/api'
import {
  formatOptimizerParamValue,
  type OptimizerParamColumn,
} from './resultsTree'
import { formatOptimizerWinRate } from './gridOptimizerResultFormatters'

interface GridOptimizerResultsRowProps {
  activeRunId: string | null
  index: number
  result: GridResult
  paramColumns: OptimizerParamColumn[]
  onOpenResultInStudio?: (result: GridResult) => void
  onCreateBotFromResult?: (result: GridResult) => void
  isHighlighted?: boolean
}

function RowActionButton({
  label,
  onClick,
}: {
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.22)] px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition hover:border-primary/35 hover:bg-[hsl(var(--surface-soft)/0.34)] hover:text-foreground"
    >
      {label}
    </button>
  )
}

export default function GridOptimizerResultsRow({
  activeRunId,
  index,
  result,
  paramColumns,
  onOpenResultInStudio,
  onCreateBotFromResult,
  isHighlighted,
}: GridOptimizerResultsRowProps) {
  return (
    <tr
      key={`${activeRunId ?? 'static'}-${index}`}
      className={`border-t border-border transition-colors hover:bg-[hsl(var(--surface-soft)/0.14)] ${
        isHighlighted
          ? 'bg-primary/10 outline outline-1 outline-primary/35'
          : ''
      }`}
    >
      <td className="px-3 py-2">
        <div className="flex items-center gap-2">
          <span>{index + 1}</span>
          {isHighlighted ? (
            <span className="rounded-full border border-primary/35 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-primary">
              Verified
            </span>
          ) : null}
        </div>
      </td>
      {paramColumns.map((column) => (
        <td
          key={`${index}-${column.id}`}
          className="px-3 py-2 font-mono text-xs text-foreground"
        >
          {formatOptimizerParamValue(result.inputs?.[column.id])}
        </td>
      ))}
      <td
        className={`px-3 py-2 text-right ${
          result.total_return_pct >= 0
            ? 'text-[hsl(var(--tv-green))]'
            : 'text-[hsl(var(--tv-red))]'
        }`}
      >
        {result.total_return_pct.toFixed(2)}%
      </td>
      <td className="px-3 py-2 text-right">{result.num_trades}</td>
      <td className="px-3 py-2 text-right">{formatOptimizerWinRate(result.win_rate)}</td>
      <td className="px-3 py-2 text-right text-[hsl(var(--tv-red))]">
        {result.max_drawdown_pct.toFixed(2)}%
      </td>
      <td className="px-3 py-2 text-right">{result.sharpe_ratio.toFixed(2)}</td>
      <td className="px-3 py-2 text-right">{(result.profit_factor ?? 0).toFixed(2)}</td>
      <td className="px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <RowActionButton
            label="Studio"
            onClick={() => onOpenResultInStudio?.(result)}
          />
          <RowActionButton
            label="Bot"
            onClick={() => onCreateBotFromResult?.(result)}
          />
        </div>
      </td>
    </tr>
  )
}
