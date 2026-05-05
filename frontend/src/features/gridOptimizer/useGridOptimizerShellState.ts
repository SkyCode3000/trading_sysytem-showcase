import { useCallback, useMemo, useState } from 'react'
import type { OptimizerSchedule } from '../../lib/api'
import { buildActiveScheduleRunById } from './runHelpers'
import type {
  GridOptimizerContentView,
  GridOptimizerSidebarTab,
} from './gridOptimizerShellTypes'
import type useGridOptimizerController from './useGridOptimizerController'
import type useGridOptimizerSchedules from './useGridOptimizerSchedules'
import type useGridOptimizerSelectionMenus from './useGridOptimizerSelectionMenus'

type UseGridOptimizerShellActionsOptions = {
  clearPendingRequestDraft: () => void
  controller: ReturnType<typeof useGridOptimizerController>
  embedded?: boolean
  onClose?: () => void
  schedules: ReturnType<typeof useGridOptimizerSchedules>
  selection: ReturnType<typeof useGridOptimizerSelectionMenus>
  setContentView: (view: GridOptimizerContentView) => void
  setSidebarTab: (tab: GridOptimizerSidebarTab) => void
}

export default function useGridOptimizerShellState({
  runHistory,
}: {
  runHistory: ReturnType<typeof useGridOptimizerController>['runHistory']
}) {
  const [deleteScheduleCandidate, setDeleteScheduleCandidate] =
    useState<OptimizerSchedule | null>(null)
  const [sidebarTab, setSidebarTab] = useState<GridOptimizerSidebarTab>('runs')
  const [contentView, setContentView] = useState<GridOptimizerContentView>('results')

  const activeScheduleRunById = useMemo(
    () => buildActiveScheduleRunById(runHistory),
    [runHistory],
  )

  return {
    activeScheduleRunById,
    contentView,
    deleteScheduleCandidate,
    setContentView,
    setDeleteScheduleCandidate,
    setSidebarTab,
    sidebarTab,
  }
}

export function useGridOptimizerShellActions({
  clearPendingRequestDraft,
  controller,
  embedded,
  onClose,
  schedules,
  selection,
  setContentView,
  setSidebarTab,
}: UseGridOptimizerShellActionsOptions) {
  const closeRunModal = useCallback(() => {
    clearPendingRequestDraft()
    if (embedded) {
      selection.setIsRunModalOpen(false)
      setContentView('results')
      return
    }
    onClose?.()
  }, [clearPendingRequestDraft, embedded, onClose, selection, setContentView])

  const handleSaveScheduleAndClose = useCallback(async () => {
    const saved = await schedules.handleSaveSchedule()
    if (!saved) return
    if (embedded) {
      setSidebarTab('schedules')
      setContentView('results')
    }
    closeRunModal()
  }, [closeRunModal, embedded, schedules, setContentView, setSidebarTab])

  const handleRunFromBuilder = useCallback(async () => {
    const success = await controller.handleRun()
    if (success) {
      setSidebarTab('runs')
      setContentView('results')
    }
  }, [controller, setContentView, setSidebarTab])

  const handleSelectRunFromHistory = useCallback(
    async (runId: string) => {
      setContentView('results')
      await controller.handleSelectRun(runId)
    },
    [controller, setContentView],
  )

  return {
    closeRunModal,
    handleRunFromBuilder,
    handleSaveScheduleAndClose,
    handleSelectRunFromHistory,
  }
}
