import { useMemo } from 'react'
import {
  buildGridOptimizerScopeSummaryRows,
  formatOptimizerSpaceTopContributors,
} from './gridOptimizerSummaryModel'
import type useGridOptimizerController from './useGridOptimizerController'
import type useGridOptimizerSelectionMenus from './useGridOptimizerSelectionMenus'

type UseGridOptimizerBuilderSummaryOptions = {
  controller: ReturnType<typeof useGridOptimizerController>
  selection: ReturnType<typeof useGridOptimizerSelectionMenus>
}

export default function useGridOptimizerBuilderSummary({
  controller,
  selection,
}: UseGridOptimizerBuilderSummaryOptions) {
  const scopeSummaryRows = useMemo(
    () =>
      buildGridOptimizerScopeSummaryRows({
        selectedScriptName: selection.selectedScript?.name,
        selectedSymbolsCount: selection.selectedSymbols.length,
        selectedTimeframesCount: selection.selectedTimeframes.length,
        activeOverrideCount: controller.preparedOptimizerOverrides.enabled.length,
        estimatedPresetCount: controller.estimatedPresetCount,
        estimatedTotalJobs: controller.estimatedTotalJobs,
        optimizerMode: selection.optimizerMode,
        rangeFrom: selection.rangeFrom,
        rangeTo: selection.rangeTo,
        scheduleLookbackAmount: selection.scheduleLookbackAmount,
        scheduleLookbackUnit: selection.scheduleLookbackUnit,
      }),
    [
      controller.estimatedPresetCount,
      controller.estimatedTotalJobs,
      controller.preparedOptimizerOverrides.enabled.length,
      selection.optimizerMode,
      selection.rangeFrom,
      selection.rangeTo,
      selection.scheduleLookbackAmount,
      selection.scheduleLookbackUnit,
      selection.selectedScript,
      selection.selectedSymbols.length,
      selection.selectedTimeframes.length,
    ],
  )

  const optimizerSpaceTopContributors = useMemo(
    () => formatOptimizerSpaceTopContributors(controller.optimizerSpaceEstimate.topDimensions),
    [controller.optimizerSpaceEstimate.topDimensions],
  )

  const isRunBlockedByPreflight =
    controller.preparedOptimizerOverrides.invalidReasons.length > 0 ||
    controller.optimizerSpaceEstimate.exceedsBackendLimit

  return {
    isRunBlockedByPreflight,
    optimizerSpaceTopContributors,
    scopeSummaryRows,
  }
}
