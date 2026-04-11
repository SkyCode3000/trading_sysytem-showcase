import type { Dispatch, SetStateAction } from 'react'
import { useCallback, useEffect, useState } from 'react'
import type { GridOptimizeRequest, OptimizerRunSummary, OptimizerSchedule } from '../../lib/api'
import { api } from '../../lib/api'
import { buildParamOverridesFromRequest } from './utils'
import type useGridOptimizerController from './useGridOptimizerController'
import type useGridOptimizerPresets from './useGridOptimizerPresets'
import type useGridOptimizerSelectionMenus from './useGridOptimizerSelectionMenus'
import type {
  GridOptimizerContentView,
  GridOptimizerSidebarTab,
} from './gridOptimizerShellTypes'

type PendingRequestDraft = {
  strategyId: string
  request: GridOptimizeRequest
}

type UseGridOptimizerDraftActionsInput = {
  strategies: Array<{ id: string; name: string }>
  selection: ReturnType<typeof useGridOptimizerSelectionMenus>
  controller: ReturnType<typeof useGridOptimizerController>
  presets: ReturnType<typeof useGridOptimizerPresets>
  setContentView: Dispatch<SetStateAction<GridOptimizerContentView>>
  setSidebarTab: Dispatch<SetStateAction<GridOptimizerSidebarTab>>
}

export default function useGridOptimizerDraftActions({
  strategies,
  selection,
  controller,
  presets,
  setContentView,
  setSidebarTab,
}: UseGridOptimizerDraftActionsInput) {
  const [pendingRequestDraft, setPendingRequestDraft] = useState<PendingRequestDraft | null>(null)
  const [repeatingRunId, setRepeatingRunId] = useState<string | null>(null)

  useEffect(() => {
    if (!pendingRequestDraft) return
    if (selection.selectedStrategyId !== pendingRequestDraft.strategyId) return
    if (controller.isLoadingInputs) return

    presets.clearPresetSelection()
    controller.replaceParamOverrides(
      buildParamOverridesFromRequest(
        controller.inputSchema,
        pendingRequestDraft.request.param_overrides
      )
    )
    setPendingRequestDraft(null)
  }, [
    controller,
    pendingRequestDraft,
    presets,
    selection.selectedStrategyId,
  ])

  const clearPendingRequestDraft = useCallback(() => {
    setPendingRequestDraft(null)
  }, [])

  const openBuilder = useCallback((sidebarTab: GridOptimizerSidebarTab) => {
    setSidebarTab(sidebarTab)
    setContentView('builder')
    selection.setIsRunModalOpen(true)
  }, [selection, setContentView, setSidebarTab])

  const handleRepeatRun = useCallback(
    async (run: OptimizerRunSummary) => {
      setRepeatingRunId(run.id)
      controller.prepareNewRun()
      try {
        const detail = await api.optimizerGet(run.id)
        const matchingStrategy =
          (detail.request.script_id
            ? strategies.find((strategy) => strategy.id === detail.request.script_id)
            : undefined) ??
          (detail.name ? strategies.find((strategy) => strategy.name === detail.name) : undefined)

        if (!matchingStrategy) {
          throw new Error(
            'Could not match this run to a saved script. Keep the original script saved before repeating it.'
          )
        }

        selection.applyRunDraft({
          strategyId: matchingStrategy.id,
          request: detail.request,
        })
        presets.clearPresetSelection()
        selection.resetScheduleDraft('manual')
        setPendingRequestDraft({
          strategyId: matchingStrategy.id,
          request: detail.request,
        })
        openBuilder('runs')
      } catch (err) {
        controller.setError(err instanceof Error ? err.message : 'Failed to prepare repeated optimizer run')
      } finally {
        setRepeatingRunId(null)
      }
    },
    [controller, openBuilder, presets, selection, strategies]
  )

  const handleEditSchedule = useCallback(
    (schedule: OptimizerSchedule) => {
      controller.prepareNewRun()
      presets.clearPresetSelection()
      selection.applyRunDraft({
        strategyId: schedule.strategy_id,
        request: schedule.request,
      })
      selection.applyScheduleDraft(schedule)
      setPendingRequestDraft({
        strategyId: schedule.strategy_id,
        request: schedule.request,
      })
      openBuilder('schedules')
    },
    [controller, openBuilder, presets, selection]
  )

  const handleOpenNewRun = useCallback(() => {
    openBuilder('runs')
    setPendingRequestDraft(null)
    controller.prepareNewRun()
    presets.clearPresetSelection()
    selection.resetScheduleDraft('manual')
  }, [controller, openBuilder, presets, selection])

  const handleOpenNewSchedule = useCallback(() => {
    openBuilder('schedules')
    setPendingRequestDraft(null)
    controller.prepareNewRun()
    presets.clearPresetSelection()
    selection.resetScheduleDraft('schedule')
  }, [controller, openBuilder, presets, selection])

  return {
    repeatingRunId,
    clearPendingRequestDraft,
    handleRepeatRun,
    handleEditSchedule,
    handleOpenNewRun,
    handleOpenNewSchedule,
  }
}
