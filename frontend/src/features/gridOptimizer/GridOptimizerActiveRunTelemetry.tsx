import type { OptimizerRunSummary } from '../../lib/api'
import { formatPresetCount } from './utils'
import { DetailTile } from './GridOptimizerActiveRunPrimitives'

const formatSortLabel = (value?: string | null) => {
  switch (value) {
    case 'total_return':
      return 'Return'
    case 'sharpe':
      return 'Sharpe'
    case 'win_rate':
      return 'Win rate'
    default:
      return value ?? '--'
  }
}

export default function GridOptimizerActiveRunTelemetry({ run }: { run: OptimizerRunSummary }) {
  const symbols = run.request_summary?.symbols ?? []
  const timeframes = run.request_summary?.timeframes ?? []
  const marketSlotCount = symbols.length > 0 && timeframes.length > 0
    ? symbols.length * timeframes.length
    : null
  const inputCombinationCount =
    marketSlotCount && run.total_configs
      ? Math.max(1, Math.round(run.total_configs / marketSlotCount))
      : null
  const phaseValue =
    run.stage === 'loading_market_data'
      ? 'Data loading'
      : run.stage === 'warming_up_gpu'
        ? 'GPU warmup'
        : run.stage === 'gpu_scanning'
          ? 'GPU batches'
          : run.stage === 'reranking_shortlist' || run.stage === 'finalizing_results'
            ? 'Verification'
            : 'Grid build'

  return (
    <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      <DetailTile
        label="Market windows"
        value={marketSlotCount != null ? `${formatPresetCount(marketSlotCount)} slots` : '--'}
        detail={
          symbols.length > 0 && timeframes.length > 0
            ? `${symbols.length} pairs x ${timeframes.length} frames`
            : 'Scope pending'
        }
      />
      <DetailTile
        label="Input grid"
        value={inputCombinationCount != null ? `${formatPresetCount(inputCombinationCount)} combos` : '--'}
        detail={`${run.request_summary?.param_count ?? 0} optimized params`}
      />
      <DetailTile
        label="Active work"
        value={phaseValue}
        detail={
          run.processed_configs != null && run.total_configs != null
            ? `${formatPresetCount(run.processed_configs)} / ${formatPresetCount(run.total_configs)} configs`
            : 'Preparing execution'
        }
      />
      <DetailTile
        label="Shortlist"
        value={`Top ${run.request_summary?.top_k ?? '--'}`}
        detail={`Sorted by ${formatSortLabel(run.request_summary?.sort_by)}`}
      />
    </div>
  )
}
