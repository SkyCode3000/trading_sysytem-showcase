import type { Dispatch, SetStateAction } from 'react'
import { useState, useEffect, useMemo, useCallback } from 'react'
import type {
  OptimizerAdaptiveQualityPolicy,
  OptimizerExecutionMode,
  OptimizerRunSummary,
  ScriptCompileStatus,
} from '../../lib/api'
import { api } from '../../lib/api'
import { loadScript } from '../../lib/scriptCatalog'
import type { OptimizerRunUpdate } from '../../store/appEventsStore'
import type { GpuModeStatus } from './types'
import {
  dedupeRunHistory,
  normalizeRunSummaryForDisplay,
} from './runStatus'
import {
  BASE_EXEC_MODES,
  buildOptimizerSpaceEstimate,
} from './utils'
import {
  buildGridOptimizerRunRequest,
  buildOptimizerRunHistorySummary,
  resolveControllerGpuModeStatus,
  validateGridOptimizerRunStart,
} from './gridOptimizerControllerModel'
import useGridOptimizerInputOverrides from './useGridOptimizerInputOverrides'
import useGridOptimizerRunDerivedState from './useGridOptimizerRunDerivedState'
import useGridOptimizerRunDetailState from './useGridOptimizerRunDetailState'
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
  const [error, setError] = useState<string | null>(null)
  const [deleteCandidate, setDeleteCandidate] = useState<OptimizerRunSummary | null>(null)
  const [isDeletingRun, setIsDeletingRun] = useState(false)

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
  const {
    activeRunId,
    activeRunInputSchema,
    activeRunRequest,
    adaptiveDiagnostics,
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
  } = useGridOptimizerRunDetailState({
    setError,
    setRangeFrom,
    setRangeTo,
    setRunHistory,
  })
  const optimizerSpaceEstimate = useMemo(() => {
    if (!selectedScript) return buildOptimizerSpaceEstimate([], 0, 0)
    return buildOptimizerSpaceEstimate(
      preparedOptimizerOverrides.enabled,
      selectedSymbols.length,
      selectedTimeframes.length,
    )
  }, [
    preparedOptimizerOverrides.enabled,
    selectedScript,
    selectedSymbols.length,
    selectedTimeframes.length,
  ])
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

  useEffect(() => {
    if (!activeRunUpdate) return
    applyRunUpdate(activeRunUpdate)
  }, [activeRunUpdate, applyRunUpdate])

  useEffect(() => {
    if (execMode !== 'cpu' && execMode !== 'cpu_adaptive' && gpuModeStatus.disabled) {
      setExecMode('cpu')
    }
  }, [execMode, gpuModeStatus.disabled, setExecMode])
  useEffect(() => {
    if (activeRunId || runHistory.length === 0) return
    const latestRun = runHistory[0]
    setActiveRunId(latestRun.id)
    void loadRunDetail(latestRun.id)
  }, [activeRunId, loadRunDetail, runHistory, setActiveRunId])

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
    setError(null)
    prepareRunLaunch()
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
      setError(err instanceof Error ? err.message : 'Scan failed')
      setIsRunning(false)
      return false
    }
  }, [
    adaptiveQuality,
    execMode,
    execModes,
    inputSchema,
    optimizerSpaceEstimate,
    preparedOptimizerOverrides,
    prepareRunLaunch,
    rangeFrom,
    rangeTo,
    selectedScript,
    selectedSymbols,
    selectedTimeframes,
    setActiveRunId,
    setActiveRunInputSchema,
    setActiveRunRequest,
    setIsRunModalOpen,
    setIsRunning,
    setRunHistory,
    setRunStatus,
    sortBy,
    topK,
  ])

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
      setError(err instanceof Error ? err.message : 'Failed to cancel scan run')
    }
  }, [activeRunId, setRunHistory, setRunStatus])

  const handleDeleteRun = useCallback(async () => {
    if (!deleteCandidate) return
    setIsDeletingRun(true)
    try {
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
  }, [activeRunId, clearActiveRunDetail, deleteCandidate, setRunHistory])

  const handleSelectRun = useCallback(async (runId: string) => {
    setActiveRunId(runId)
    await loadRunDetail(runId)
  }, [loadRunDetail, setActiveRunId])

  const prepareNewRun = useCallback(() => {
    setError(null)
    prepareNewRunState()
  }, [prepareNewRunState])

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
