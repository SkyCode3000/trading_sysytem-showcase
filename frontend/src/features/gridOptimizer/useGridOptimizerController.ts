import type { Dispatch, SetStateAction } from 'react'
import { useState, useEffect, useMemo, useCallback } from 'react'
import type {
  GridOptimizeRequest,
  GridResult,
  InputSchemaItem,
  OptimizerExecutionMode,
  OptimizerRunDetailResponse,
  OptimizerRunSummary,
  StrategyCompileStatus,
} from '../../lib/api'
import { api } from '../../lib/api'
import { loadScript } from '../../lib/strategyCatalog'
import type { OptimizerRunUpdate } from '../../store/appEventsStore'
import type { GpuModeStatus } from './types'
import {
  dedupeRunHistory,
  isActiveOptimizerStatus,
  normalizeRunSummaryForDisplay,
  upsertRunHistoryDetail,
} from './runStatus'
import {
  BASE_EXEC_MODES,
  buildOptimizerSpaceEstimate,
  toLocalDateInput,
} from './utils'
import {
  buildGridOptimizerRunRequest,
  buildOptimizerRunHistorySummary,
  buildOptimizerSizeError,
  resolveControllerGpuModeStatus,
} from './gridOptimizerControllerModel'
import useGridOptimizerInputOverrides from './useGridOptimizerInputOverrides'
import useGridOptimizerRunDerivedState from './useGridOptimizerRunDerivedState'
import useGridOptimizerRunHistory from './useGridOptimizerRunHistory'

export default function useGridOptimizerController({
  selectedStrategy,
  selectedSymbols,
  selectedTimeframes,
  rangeFrom,
  setRangeFrom,
  rangeTo,
  setRangeTo,
  execMode,
  setExecMode,
  topK,
  sortBy,
  setIsRunModalOpen,
  optimizerRuns,
  lastOptimizerUpdate,
  strategyCompileStatus,
  isStrategyCompileLoading,
  strategyCompileError,
}: {
  selectedStrategy: { id: string; name: string } | null
  selectedSymbols: string[]
  selectedTimeframes: string[]
  rangeFrom: string
  setRangeFrom: (value: string) => void
  rangeTo: string
  setRangeTo: (value: string) => void
  execMode: OptimizerExecutionMode
  setExecMode: Dispatch<SetStateAction<OptimizerExecutionMode>>
  topK: number
  sortBy: string
  setIsRunModalOpen: Dispatch<SetStateAction<boolean>>
  optimizerRuns: Record<string, OptimizerRunUpdate>
  lastOptimizerUpdate: OptimizerRunUpdate | null
  strategyCompileStatus: StrategyCompileStatus | null
  isStrategyCompileLoading: boolean
  strategyCompileError: string | null
}) {
  const [results, setResults] = useState<GridResult[]>([])
  const [totalConfigs, setTotalConfigs] = useState(0)
  const [executionTime, setExecutionTime] = useState(0)
  const [isRunning, setIsRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeRunId, setActiveRunId] = useState<string | null>(null)
  const [runStatus, setRunStatus] = useState<string | null>(null)
  const [runError, setRunError] = useState<string | null>(null)
  const [deleteCandidate, setDeleteCandidate] = useState<OptimizerRunSummary | null>(null)
  const [isDeletingRun, setIsDeletingRun] = useState(false)
  const [activeRunRequest, setActiveRunRequest] = useState<GridOptimizeRequest | null>(null)
  const [activeRunInputSchema, setActiveRunInputSchema] = useState<InputSchemaItem[]>([])

  const {
    inputSchema,
    isLoadingInputs,
    paramOverrides,
    preparedOptimizerOverrides,
    replaceParamOverrides,
    resetParamOverrides,
    setParamEnabled,
    toggleSelectOption,
    updateNumericOverride,
  } = useGridOptimizerInputOverrides({
    selectedStrategy,
    setError,
  })
  const {
    isLoadingRuns,
    runHistory,
    setRunHistory,
    statusClock,
  } = useGridOptimizerRunHistory({
    lastOptimizerUpdate,
    setError,
  })
  const optimizerSpaceEstimate = useMemo(() => {
    if (!selectedStrategy) return buildOptimizerSpaceEstimate([], 0, 0)
    return buildOptimizerSpaceEstimate(preparedOptimizerOverrides.enabled, selectedSymbols.length, selectedTimeframes.length)
  }, [preparedOptimizerOverrides.enabled, selectedStrategy, selectedSymbols.length, selectedTimeframes.length])
  const gpuModeStatus = useMemo<GpuModeStatus>(
    () =>
      resolveControllerGpuModeStatus({
        selectedStrategy,
        isStrategyCompileLoading,
        strategyCompileStatus,
        strategyCompileError,
      }),
    [isStrategyCompileLoading, selectedStrategy, strategyCompileError, strategyCompileStatus]
  )
  const estimatedPresetCount = selectedStrategy ? optimizerSpaceEstimate.inputCombinations : 0n
  const estimatedTotalJobs = selectedStrategy ? optimizerSpaceEstimate.totalConfigs : 0n
  const execModes = useMemo(
    () =>
      BASE_EXEC_MODES.map((mode) =>
        mode.value === 'cpu'
          ? mode
          : { ...mode, disabled: gpuModeStatus.disabled, description: gpuModeStatus.summary }
      ),
    [gpuModeStatus]
  )
  const {
    activeRunEtaMs,
    activeRunQueuePosition,
    activeRunSpeed,
    activeRunSummary,
    activeRunUpdate,
    queueTimingByRunId,
  } = useGridOptimizerRunDerivedState({
    activeRunId,
    optimizerRuns,
    runHistory,
    statusClock,
  })

  const applyRunDetail = useCallback((detail: OptimizerRunDetailResponse) => {
    const result = detail.result
    setResults(result?.results ?? detail.partial_results ?? [])
    setTotalConfigs(result?.total_configs ?? detail.total_configs ?? 0)
    setExecutionTime(result?.execution_time_ms ?? detail.execution_time_ms ?? 0)
    setActiveRunRequest(detail.request ?? null)
    setActiveRunInputSchema(result?.input_schema ?? [])
    setRunStatus(detail.status)
    setRunError(detail.error ?? null)
    setIsRunning(detail.status === 'running' || detail.status === 'queued' || detail.status === 'canceling')
    if (detail.request?.range?.from && detail.request?.range?.to) {
      setRangeFrom(toLocalDateInput(detail.request.range.from))
      setRangeTo(toLocalDateInput(detail.request.range.to))
    }
    setRunHistory((prev) => upsertRunHistoryDetail(prev, detail))
  }, [setRangeFrom, setRangeTo, setRunHistory])

  const loadRunDetail = useCallback(async (runId: string) => {
    try {
      const detail = await api.optimizerGet(runId)
      applyRunDetail(detail)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load optimizer run')
    }
  }, [applyRunDetail])

  useEffect(() => {
    if (!activeRunUpdate) return
    setRunStatus(activeRunUpdate.status)
    setRunError(activeRunUpdate.error ?? null)
    const status = activeRunUpdate.status
    setIsRunning(isActiveOptimizerStatus(status))
    if (activeRunUpdate.total_configs !== undefined) setTotalConfigs(activeRunUpdate.total_configs ?? 0)
    if (activeRunUpdate.execution_time_ms !== undefined) setExecutionTime(activeRunUpdate.execution_time_ms ?? 0)
    if (activeRunUpdate.partial_results && activeRunUpdate.partial_results.length > 0) setResults(activeRunUpdate.partial_results as GridResult[])
    if (status === 'failed' || status === 'canceled' || status === 'completed') {
      setIsRunning(false)
    }
  }, [activeRunUpdate])

  useEffect(() => {
    if (execMode !== 'cpu' && gpuModeStatus.disabled) setExecMode('cpu')
  }, [execMode, gpuModeStatus.disabled, setExecMode])
  useEffect(() => {
    if (activeRunId || runHistory.length === 0) return
    const latestRun = runHistory[0]
    setActiveRunId(latestRun.id)
    void loadRunDetail(latestRun.id)
  }, [activeRunId, loadRunDetail, runHistory])

  const handleRun = useCallback(async () => {
    if (!selectedStrategy) {
      setError('Select a saved script to run optimization')
      return false
    }
    if (selectedSymbols.length === 0 || selectedTimeframes.length === 0) {
      setError('Select at least one symbol and timeframe')
      return false
    }
    if (preparedOptimizerOverrides.invalidReasons.length > 0) {
      setError(preparedOptimizerOverrides.invalidReasons.join(' '))
      return false
    }
    if (preparedOptimizerOverrides.enabled.length === 0) {
      setError('Enable at least one parameter to optimize')
      return false
    }
    if (optimizerSpaceEstimate.exceedsBackendLimit) {
      setError(buildOptimizerSizeError(optimizerSpaceEstimate))
      return false
    }
    setIsRunning(true)
    setError(null)
    setResults([])
    setRunError(null)
    try {
      const script = await loadScript(selectedStrategy.id)
      const runRequest = buildGridOptimizerRunRequest({
        selectedStrategy,
        code: script.code,
        selectedSymbols,
        selectedTimeframes,
        rangeFrom,
        rangeTo,
        preparedOptimizerOverrides,
        topK,
        sortBy,
        execMode,
        execModes,
      })
      const response = await api.optimizerRun({ name: selectedStrategy.name, ...runRequest })
      setActiveRunId(response.run_id)
      setActiveRunRequest(runRequest)
      setActiveRunInputSchema(inputSchema)
      setRunStatus(response.status)
      setRunHistory((prev) =>
        dedupeRunHistory([
          buildOptimizerRunHistorySummary({
            response,
            selectedStrategy,
            request: runRequest,
            enabledParamCount: preparedOptimizerOverrides.enabled.length,
          }),
          ...prev,
        ])
      )
      setIsRunModalOpen(false)
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Optimization failed')
      setIsRunning(false)
      return false
    }
  }, [execMode, execModes, inputSchema, optimizerSpaceEstimate, preparedOptimizerOverrides, rangeFrom, rangeTo, selectedStrategy, selectedSymbols, selectedTimeframes, setIsRunModalOpen, setRunHistory, sortBy, topK])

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
            : run
        )
      )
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
              : run
          )
        )
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel optimizer run')
    }
  }, [activeRunId, setRunHistory])

  const handleDeleteRun = useCallback(async () => {
    if (!deleteCandidate) return
    setIsDeletingRun(true)
    try {
      await api.optimizerDelete(deleteCandidate.id)
      setRunHistory((prev) => dedupeRunHistory(prev.filter((run) => run.id !== deleteCandidate.id)))
      if (activeRunId === deleteCandidate.id) {
        setActiveRunId(null)
        setActiveRunRequest(null)
        setActiveRunInputSchema([])
        setResults([])
        setRunStatus(null)
        setRunError(null)
        setTotalConfigs(0)
        setExecutionTime(0)
      }
      setDeleteCandidate(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete optimizer run')
    } finally {
      setIsDeletingRun(false)
    }
  }, [activeRunId, deleteCandidate, setRunHistory])

  const handleSelectRun = useCallback(async (runId: string) => {
    setActiveRunId(runId)
    await loadRunDetail(runId)
  }, [loadRunDetail])

  const prepareNewRun = useCallback(() => {
    setRunStatus(null)
    setRunError(null)
    setError(null)
    setIsRunning(false)
  }, [])

  return {
    paramOverrides,
    inputSchema,
    results,
    totalConfigs,
    executionTime,
    isRunning,
    isLoadingInputs,
    error,
    setError,
    activeRunId,
    setActiveRunId,
    runStatus,
    runError,
    runHistory,
    isLoadingRuns,
    deleteCandidate,
    setDeleteCandidate,
    isDeletingRun,
    statusClock,
    gpuModeStatus,
    activeRunRequest,
    activeRunInputSchema,
    preparedOptimizerOverrides,
    optimizerSpaceEstimate,
    estimatedPresetCount,
    estimatedTotalJobs,
    execModes,
    queueTimingByRunId,
    activeRunSummary,
    activeRunSpeed,
    activeRunEtaMs,
    activeRunQueuePosition,
    updateNumericOverride,
    setParamEnabled,
    toggleSelectOption,
    replaceParamOverrides,
    resetParamOverrides,
    prepareNewRun,
    handleRun,
    handleCancel,
    handleDeleteRun,
    handleSelectRun,
  }
}
