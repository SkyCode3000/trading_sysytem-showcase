import type { Dispatch, SetStateAction } from 'react'
import { useCallback, useState } from 'react'
import type { OptimizerRunSummary } from '../../lib/api'
import { api } from '../../lib/api'
import {
  dedupeRunHistory,
  normalizeRunSummaryForDisplay,
} from './runStatus'
import {
  clearGridOptimizerLocalRunDetail,
  isGridOptimizerShowcaseRunId,
} from './demoMode'

type UseGridOptimizerRunActionsOptions = {
  activeRunId: string | null
  clearActiveRunDetail: () => void
  loadRunDetail: (runId: string) => Promise<void>
  setActiveRunId: Dispatch<SetStateAction<string | null>>
  setError: (error: string | null) => void
  setRunHistory: Dispatch<SetStateAction<OptimizerRunSummary[]>>
  setRunStatus: (status: string) => void
}

export default function useGridOptimizerRunActions({
  activeRunId,
  clearActiveRunDetail,
  loadRunDetail,
  setActiveRunId,
  setError,
  setRunHistory,
  setRunStatus,
}: UseGridOptimizerRunActionsOptions) {
  const [deleteCandidate, setDeleteCandidate] = useState<OptimizerRunSummary | null>(null)
  const [isDeletingRun, setIsDeletingRun] = useState(false)

  const handleCancel = useCallback(async (runId = activeRunId) => {
    if (!runId) return
    setRunStatus('canceling')
    setRunHistory((prev) =>
      dedupeRunHistory(
        prev.map((run) =>
          run.id === runId
            ? normalizeRunSummaryForDisplay({
                ...run,
                status: 'canceling',
              })
            : run,
        ),
      ),
    )
    try {
      const response = await api.optimizerCancel(runId)
      setRunStatus(response.status)
      setRunHistory((prev) =>
        dedupeRunHistory(
          prev.map((run) =>
            run.id === runId
              ? normalizeRunSummaryForDisplay({
                  ...run,
                  status: response.status,
                })
              : run,
          ),
        ),
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel scan run')
    }
  }, [activeRunId, setError, setRunHistory, setRunStatus])

  const handleDeleteRun = useCallback(async () => {
    if (!deleteCandidate) return
    setIsDeletingRun(true)
    try {
      if (isGridOptimizerShowcaseRunId(deleteCandidate.id)) {
        clearGridOptimizerLocalRunDetail()
        setRunHistory((prev) => dedupeRunHistory(prev.filter((run) => run.id !== deleteCandidate.id)))
        if (activeRunId === deleteCandidate.id) {
          clearActiveRunDetail()
        }
        setDeleteCandidate(null)
        return
      }
      await api.optimizerDelete(deleteCandidate.id)
      setRunHistory((prev) => dedupeRunHistory(prev.filter((run) => run.id !== deleteCandidate.id)))
      if (activeRunId === deleteCandidate.id) {
        clearActiveRunDetail()
      }
      setDeleteCandidate(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete scan run')
    } finally {
      setIsDeletingRun(false)
    }
  }, [activeRunId, clearActiveRunDetail, deleteCandidate, setError, setRunHistory])

  const handleSelectRun = useCallback(async (runId: string) => {
    setActiveRunId(runId)
    await loadRunDetail(runId)
  }, [loadRunDetail, setActiveRunId])

  return {
    deleteCandidate,
    handleCancel,
    handleDeleteRun,
    handleSelectRun,
    isDeletingRun,
    setDeleteCandidate,
  }
}
