import { useMemo } from 'react'
import { useI18n } from '../../i18n'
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
  const { t } = useI18n()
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
        labels: {
          script: t('scan.execution.script'),
          notSelected: t('scan.execution.selectScript'),
          scope: t('scan.summary.scope'),
          symbols: t('scan.summary.symbols'),
          timeframes: t('scan.summary.timeframes'),
          parameters: t('scan.summary.parameters'),
          active: t('scan.summary.active'),
          presetCombinations: t('scan.summary.presetCombinations'),
          totalJobs: t('scan.summary.totalJobs'),
          acrossSlots: t('scan.summary.acrossSlots'),
          dateRange: t('scan.scope.dateRange'),
          relativeToNow: t('scan.summary.relativeToNow'),
          openRange: t('scan.common.openRange'),
        },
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
      t,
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
