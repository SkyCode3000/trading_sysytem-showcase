import type { OptimizerRelativeRangeUnit } from '../../lib/api'
import {
  formatDateTimeDisplay,
  formatPresetCount,
  formatScheduleLookbackLabel,
} from './utils'

export type GridOptimizerScopeSummaryRow = {
  label: string
  value: string
  description?: string
}

type BuildScopeSummaryRowsOptions = {
  selectedStrategyName?: string | null
  selectedSymbolsCount: number
  selectedTimeframesCount: number
  activeOverrideCount: number
  estimatedPresetCount: number | bigint
  estimatedTotalJobs: number | bigint
  optimizerMode: 'manual' | 'schedule'
  rangeFrom: string
  rangeTo: string
  scheduleLookbackAmount: number
  scheduleLookbackUnit: OptimizerRelativeRangeUnit
}

export const buildGridOptimizerScopeSummaryRows = ({
  selectedStrategyName,
  selectedSymbolsCount,
  selectedTimeframesCount,
  activeOverrideCount,
  estimatedPresetCount,
  estimatedTotalJobs,
  optimizerMode,
  rangeFrom,
  rangeTo,
  scheduleLookbackAmount,
  scheduleLookbackUnit,
}: BuildScopeSummaryRowsOptions): GridOptimizerScopeSummaryRow[] => [
  { label: 'Strategy', value: selectedStrategyName ?? 'Not selected' },
  {
    label: 'Scope',
    value: `${selectedSymbolsCount} symbols / ${selectedTimeframesCount} timeframes`,
  },
  {
    label: 'Parameters',
    value: `${activeOverrideCount} active`,
    description: `${formatPresetCount(estimatedPresetCount)} preset combinations`,
  },
  {
    label: 'Total jobs',
    value: formatPresetCount(estimatedTotalJobs),
    description: 'across symbols/timeframes',
  },
  {
    label: 'Date range',
    value:
      optimizerMode === 'schedule'
        ? formatScheduleLookbackLabel({
            amount: scheduleLookbackAmount,
            unit: scheduleLookbackUnit,
          }) || 'Relative to now'
        : rangeFrom && rangeTo
          ? `${formatDateTimeDisplay(rangeFrom)} - ${formatDateTimeDisplay(rangeTo)}`
          : 'Open range',
  },
]

export const formatOptimizerSpaceTopContributors = (
  topDimensions: Array<{ label: string; count: number }>,
) => topDimensions.map((item) => `${item.label}: ${formatPresetCount(item.count)}`).join(' | ')
