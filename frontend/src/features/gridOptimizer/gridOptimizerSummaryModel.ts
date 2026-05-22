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
  selectedScriptName?: string | null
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
  labels: {
    script: string
    notSelected: string
    scope: string
    symbols: string
    timeframes: string
    parameters: string
    active: string
    presetCombinations: string
    totalJobs: string
    acrossSlots: string
    dateRange: string
    relativeToNow: string
    openRange: string
  }
}

export const buildGridOptimizerScopeSummaryRows = ({
  selectedScriptName,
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
  labels,
}: BuildScopeSummaryRowsOptions): GridOptimizerScopeSummaryRow[] => [
  { label: labels.script, value: selectedScriptName ?? labels.notSelected },
  {
    label: labels.scope,
    value: `${selectedSymbolsCount} ${labels.symbols} / ${selectedTimeframesCount} ${labels.timeframes}`,
  },
  {
    label: labels.parameters,
    value: `${activeOverrideCount} ${labels.active}`,
    description: `${formatPresetCount(estimatedPresetCount)} ${labels.presetCombinations}`,
  },
  {
    label: labels.totalJobs,
    value: formatPresetCount(estimatedTotalJobs),
    description: labels.acrossSlots,
  },
  {
    label: labels.dateRange,
    value:
      optimizerMode === 'schedule'
        ? formatScheduleLookbackLabel({
            amount: scheduleLookbackAmount,
            unit: scheduleLookbackUnit,
          }) || labels.relativeToNow
        : rangeFrom && rangeTo
          ? `${formatDateTimeDisplay(rangeFrom)} - ${formatDateTimeDisplay(rangeTo)}`
          : labels.openRange,
  },
]

export const formatOptimizerSpaceTopContributors = (
  topDimensions: Array<{ label: string; count: number }>,
) => topDimensions.map((item) => `${item.label}: ${formatPresetCount(item.count)}`).join(' | ')
