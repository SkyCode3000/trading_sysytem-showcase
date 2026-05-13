import type { Dispatch, SetStateAction } from 'react'
import { useCallback, useState } from 'react'
import type {
  GridOptimizeRequest,
  GridResult,
  InputSchemaItem,
  OptimizerAdaptiveDiagnostics,
  OptimizerRunDetailResponse,
  OptimizerRunSummary,
} from '../../lib/api'
import { api } from '../../lib/api'
import type { OptimizerRunUpdate } from '../../store/appEventsStore'
import {
  isActiveOptimizerStatus,
  upsertRunHistoryDetail,
} from './runStatus'
import {
  isGridOptimizerShowcaseRunId,
  loadGridOptimizerLocalRunDetail,
} from './demoMode'
import { toLocalDateInput } from './utils'

type UseGridOptimizerRunDetailStateOptions = {
  setError: (error: string | null) => void
  setRangeFrom: (value: string) => void
  setRangeTo: (value: string) => void
  setRunHistory: Dispatch<SetStateAction<OptimizerRunSummary[]>>
}

export default function useGridOptimizerRunDetailState({
  setError,
  setRangeFrom,
  setRangeTo,
  setRunHistory,
}: UseGridOptimizerRunDetailStateOptions) {
  const [results, setResults] = useState<GridResult[]>([])
  const [totalConfigs, setTotalConfigs] = useState(0)
  const [evaluatedConfigs, setEvaluatedConfigs] = useState<number | null>(null)
  const [searchExhaustive, setSearchExhaustive] = useState<boolean | null>(null)
  const [adaptiveDiagnostics, setAdaptiveDiagnostics] =
    useState<OptimizerAdaptiveDiagnostics | null>(null)
  const [executionTime, setExecutionTime] = useState(0)
  const [isRunning, setIsRunning] = useState(false)
  const [activeRunId, setActiveRunId] = useState<string | null>(null)
  const [runStatus, setRunStatus] = useState<string | null>(null)
  const [runError, setRunError] = useState<string | null>(null)
  const [activeRunRequest, setActiveRunRequest] = useState<GridOptimizeRequest | null>(null)
  const [activeRunInputSchema, setActiveRunInputSchema] = useState<InputSchemaItem[]>([])

  const applyRunDetail = useCallback((detail: OptimizerRunDetailResponse) => {
    const result = detail.result
    setResults(result?.results ?? detail.partial_results ?? [])
    setTotalConfigs(result?.total_configs ?? detail.total_configs ?? 0)
    setEvaluatedConfigs(result?.evaluated_configs ?? null)
    setSearchExhaustive(result?.search_exhaustive ?? null)
    setAdaptiveDiagnostics(result?.adaptive_diagnostics ?? null)
    setExecutionTime(result?.execution_time_ms ?? detail.execution_time_ms ?? 0)
    setActiveRunRequest(detail.request ?? null)
    setActiveRunInputSchema(result?.input_schema ?? [])
    setRunStatus(detail.status)
    setRunError(detail.error ?? null)
    setIsRunning(
      detail.status === 'running' ||
        detail.status === 'queued' ||
        detail.status === 'canceling',
    )
    if (detail.request?.range?.from && detail.request?.range?.to) {
      setRangeFrom(toLocalDateInput(detail.request.range.from))
      setRangeTo(toLocalDateInput(detail.request.range.to))
    }
    setRunHistory((prev) => upsertRunHistoryDetail(prev, detail))
  }, [setRangeFrom, setRangeTo, setRunHistory])

  const loadRunDetail = useCallback(async (runId: string) => {
    try {
      if (isGridOptimizerShowcaseRunId(runId)) {
        const detail = loadGridOptimizerLocalRunDetail()
        if (detail?.id === runId) {
          applyRunDetail(detail)
        } else {
          setError('Local scan result is no longer available')
        }
        return
      }
      const detail = await api.optimizerGet(runId)
      applyRunDetail(detail)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load scan run')
    }
  }, [applyRunDetail, setError])

  const applyRunUpdate = useCallback((update: OptimizerRunUpdate) => {
    setRunStatus(update.status)
    setRunError(update.error ?? null)
    const status = update.status
    setIsRunning(isActiveOptimizerStatus(status))
    if (update.total_configs !== undefined) setTotalConfigs(update.total_configs ?? 0)
    if (update.execution_time_ms !== undefined) setExecutionTime(update.execution_time_ms ?? 0)
    if (update.partial_results && update.partial_results.length > 0) {
      setResults(update.partial_results as GridResult[])
    }
    if (status === 'failed' || status === 'canceled' || status === 'completed') {
      setIsRunning(false)
    }
  }, [])

  const prepareRunLaunch = useCallback(() => {
    setIsRunning(true)
    setResults([])
    setEvaluatedConfigs(null)
    setSearchExhaustive(null)
    setAdaptiveDiagnostics(null)
    setRunError(null)
  }, [])

  const clearActiveRunDetail = useCallback(() => {
    setActiveRunId(null)
    setActiveRunRequest(null)
    setActiveRunInputSchema([])
    setResults([])
    setEvaluatedConfigs(null)
    setSearchExhaustive(null)
    setAdaptiveDiagnostics(null)
    setRunStatus(null)
    setRunError(null)
    setTotalConfigs(0)
    setExecutionTime(0)
  }, [])

  const prepareNewRunState = useCallback(() => {
    setRunStatus(null)
    setRunError(null)
    setIsRunning(false)
  }, [])

  return {
    activeRunId,
    activeRunInputSchema,
    activeRunRequest,
    adaptiveDiagnostics,
    applyRunDetail,
    applyRunUpdate,
    clearActiveRunDetail,
    evaluatedConfigs,
    executionTime,
    isRunning,
    loadRunDetail,
    prepareNewRunState,
    prepareRunLaunch,
    results,
    runError,
    runStatus,
    searchExhaustive,
    setActiveRunId,
    setActiveRunInputSchema,
    setActiveRunRequest,
    setIsRunning,
    setRunStatus,
    totalConfigs,
  }
}
