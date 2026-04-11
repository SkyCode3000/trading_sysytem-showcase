import { useCallback, useEffect, useState } from 'react'
import type { OptimizerRunSummary } from '../../lib/api'
import { api } from '../../lib/api'
import type { OptimizerRunUpdate } from '../../store/appEventsStore'
import {
  dedupeRunHistory,
  upsertRunHistoryUpdate,
} from './runStatus'

type UseGridOptimizerRunHistoryOptions = {
  lastOptimizerUpdate: OptimizerRunUpdate | null
  setError: (error: string | null) => void
}

export default function useGridOptimizerRunHistory({
  lastOptimizerUpdate,
  setError,
}: UseGridOptimizerRunHistoryOptions) {
  const [runHistory, setRunHistory] = useState<OptimizerRunSummary[]>([])
  const [isLoadingRuns, setIsLoadingRuns] = useState(false)
  const [statusClock, setStatusClock] = useState(() => Date.now())

  const loadRuns = useCallback(async () => {
    setIsLoadingRuns(true)
    try {
      const response = await api.optimizerList()
      setRunHistory(dedupeRunHistory(response.runs || []))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load optimizer runs')
    } finally {
      setIsLoadingRuns(false)
    }
  }, [setError])

  useEffect(() => {
    const timer = window.setInterval(() => setStatusClock(Date.now()), 500)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!lastOptimizerUpdate) return
    setRunHistory((prev) => upsertRunHistoryUpdate(prev, lastOptimizerUpdate))
  }, [lastOptimizerUpdate])

  useEffect(() => {
    if (!lastOptimizerUpdate || isLoadingRuns) return
    const run = runHistory.find((item) => item.id === lastOptimizerUpdate.run_id)
    if (run && !run.request_summary) {
      void loadRuns()
    }
  }, [isLoadingRuns, lastOptimizerUpdate, loadRuns, runHistory])

  useEffect(() => { loadRuns() }, [loadRuns])

  return {
    isLoadingRuns,
    loadRuns,
    runHistory,
    setRunHistory,
    statusClock,
  }
}
