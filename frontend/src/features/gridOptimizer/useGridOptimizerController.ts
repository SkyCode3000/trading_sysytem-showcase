import type { Dispatch, SetStateAction } from 'react'
import { useState, useEffect, useMemo, useCallback } from 'react'
import type {
  GridOptimizeRequest,
  GridResult,
  InputSchemaItem,
  OptimizerAdaptiveDiagnostics,
  OptimizerAdaptiveQualityPolicy,
  OptimizerExecutionMode,
  OptimizerRunDetailResponse,
  OptimizerRunSummary,
  ScriptCompileStatus,
} from '../../lib/api'
import { api } from '../../lib/api'
import { loadScript } from '../../lib/scriptCatalog'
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
  resolveControllerGpuModeStatus,
  validateGridOptimizerRunStart,
} from './gridOptimizerControllerModel'
import useGridOptimizerInputOverrides from './useGridOptimizerInputOverrides'
import useGridOptimizerRunDerivedState from './useGridOptimizerRunDerivedState'
import useGridOptimizerRunHistory from './useGridOptimizerRunHistory'

export default function useGridOptimizerController({
  selectedScript,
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
  adaptiveQuality,
  setIsRunModalOpen,
  optimizerRuns,
  lastOptimizerUpdate,
  scriptCompileStatus,
  isScriptCompileLoading,
  scriptCompileError,
}: {
  selectedScript: { id: string; name: string } | null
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
  adaptiveQuality: OptimizerAdaptiveQualityPolicy
  setIsRunModalOpen: Dispatch<SetStateAction<boolean>>
  optimizerRuns: Record<string, OptimizerRunUpdate>
  lastOptimizerUpdate: OptimizerRunUpdate | null
  scriptCompileStatus: ScriptCompileStatus | null
  isScriptCompileLoading: boolean
  scriptCompileError: string | null
}) {
  const [results, setResults] = useState<GridResult[]>([])
  const [totalConfigs, setTotalConfigs] = useState(0)
  const [evaluatedConfigs, setEvaluatedConfigs] = useState<number | null>(null)
  const [searchExhaustive, setSearchExhaustive] = useState<boolean | null>(null)
  const [adaptiveDiagnostics, setAdaptiveDiagnostics] = useState<OptimizerAdaptiveDiagnostics | null>(null)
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
    selectedScript,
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
    if (!selectedScript) return buildOptimizerSpaceEstimate([], 0, 0)
    return buildOptimizerSpaceEstimate(preparedOptimizerOverrides.enabled, selectedSymbols.length, selectedTimeframes.length)
  }, [preparedOptimizerOverrides.enabled, selectedScript, selectedSymbols.length, selectedTimeframes.length])
  const gpuModeStatus = useMemo<GpuModeStatus>(
    () =>
      resolveControllerGpuModeStatus({
        selectedScript,
        isScriptCompileLoading,
        scriptCompileStatus,
        scriptCompileError,
      }),
    [isScriptCompileLoading, selectedScript, scriptCompileError, scriptCompileStatus]
  )
  const estimatedPresetCount = selectedScript ? optimizerSpaceEstimate.inputCombinations : 0n
  const estimatedTotalJobs = selectedScript ? optimizerSpaceEstimate.totalConfigs : 0n
  const execModes = useMemo(
    () =>
      BASE_EXEC_MODES.map((mode) =>
        mode.value === 'cpu' || mode.value === 'cpu_adaptive'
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
    setEvaluatedConfigs(result?.evaluated_configs ?? null)
    setSearchExhaustive(result?.search_exhaustive ?? null)
    setAdaptiveDiagnostics(result?.adaptive_diagnostics ?? null)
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
    if (execMode !== 'cpu' && execMode !== 'cpu_adaptive' && gpuModeStatus.disabled) setExecMode('cpu')
  }, [execMode, gpuModeStatus.disabled, setExecMode])
  useEffect(() => {
    if (activeRunId || runHistory.length === 0) return
    const latestRun = runHistory[0]
    setActiveRunId(latestRun.id)
    void loadRunDetail(latestRun.id)
  }, [activeRunId, loadRunDetail, runHistory])

  const handleRun = useCallback(async () => {
    const validationError = validateGridOptimizerRunStart({
      selectedScript,
      selectedSymbols,
      selectedTimeframes,
      preparedOptimizerOverrides,
      optimizerSpaceEstimate,
    })
    if (validationError) {
      setError(validationError)
      return false
    }
    if (!selectedScript) return false
    const runScript = selectedScript
    setIsRunning(true)
    setError(null)
    setResults([])
    setEvaluatedConfigs(null)
    setSearchExhaustive(null)
    setAdaptiveDiagnostics(null)
    setRunError(null)
    try {
      const script = await loadScript(runScript.id)
      const runRequest = buildGridOptimizerRunRequest({
        selectedScript: runScript,
        code: script.code,
        selectedSymbols,
        selectedTimeframes,
        rangeFrom,
        rangeTo,
        preparedOptimizerOverrides,
        topK,
        sortBy,
        adaptiveQuality,
        execMode,
        execModes,
      })
      const response = await api.optimizerRun({ name: runScript.name, ...runRequest })
      setActiveRunId(response.run_id)
      setActiveRunRequest(runRequest)
      setActiveRunInputSchema(inputSchema)
      setRunStatus(response.status)
      setRunHistory((prev) =>
        dedupeRunHistory([
          buildOptimizerRunHistorySummary({
            response,
            selectedScript: runScript,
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
  }, [adaptiveQuality, execMode, execModes, inputSchema, optimizerSpaceEstimate, preparedOptimizerOverrides, rangeFrom, rangeTo, selectedScript, selectedSymbols, selectedTimeframes, setIsRunModalOpen, setRunHistory, sortBy, topK])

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
        setEvaluatedConfigs(null)
        setSearchExhaustive(null)
        setAdaptiveDiagnostics(null)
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
    evaluatedConfigs,
    searchExhaustive,
    adaptiveDiagnostics,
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
