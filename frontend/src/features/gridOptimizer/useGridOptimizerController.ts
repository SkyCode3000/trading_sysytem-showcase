import type { Dispatch, SetStateAction } from 'react'
import { useState, useEffect, useMemo, useCallback } from 'react'
import type {
  GridOptimizeRequest,
  GridResult,
  OptimizerAdaptiveQualityPolicy,
  OptimizerExecutionMode,
  ScriptCompileStatus,
} from '../../lib/api'
import type { OptimizerRunUpdate } from '../../store/appEventsStore'
import type { GpuModeStatus } from './types'
import {
  BASE_EXEC_MODES,
  buildOptimizerSpaceEstimate,
} from './utils'
import {
  resolveControllerGpuModeStatus,
} from './gridOptimizerControllerModel'
import { api } from '../../lib/api'
import { isNarrowExactVerificationRun } from './optimizerResultIdentity'
import useGridOptimizerInputOverrides from './useGridOptimizerInputOverrides'
import useGridOptimizerRunDerivedState from './useGridOptimizerRunDerivedState'
import useGridOptimizerRunDetailState from './useGridOptimizerRunDetailState'
import useGridOptimizerRunHistory from './useGridOptimizerRunHistory'
import useGridOptimizerRunLauncher from './useGridOptimizerRunLauncher'
import useGridOptimizerRunActions from './useGridOptimizerRunActions'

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
  const [relatedCandidateRun, setRelatedCandidateRun] = useState<{
    id: string
    name?: string | null
    request: GridOptimizeRequest
    results: GridResult[]
  } | null>(null)
  const [isLoadingRelatedCandidateRun, setIsLoadingRelatedCandidateRun] = useState(false)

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
    let cancelled = false
    const activeSummary = runHistory.find((run) => run.id === activeRunId)
    const isExactVerification = isNarrowExactVerificationRun({
      request: activeRunRequest,
      resultCount: results.length,
      totalConfigs,
    })

    setRelatedCandidateRun(null)
    if (!isExactVerification || !activeRunRequest?.script_id || !activeRunId) {
      setIsLoadingRelatedCandidateRun(false)
      return () => {
        cancelled = true
      }
    }

    const candidateSummaries = runHistory
      .filter((run) => run.id !== activeRunId)
      .filter((run) => run.status === 'completed')
      .filter((run) => !activeSummary || run.created_at <= activeSummary.created_at)
      .filter((run) => (run.request_summary?.top_k ?? 0) > 1)
      .slice(0, 12)

    if (candidateSummaries.length === 0) {
      setIsLoadingRelatedCandidateRun(false)
      return () => {
        cancelled = true
      }
    }

    setIsLoadingRelatedCandidateRun(true)
    void (async () => {
      for (const summary of candidateSummaries) {
        try {
          const detail = await api.optimizerGet(summary.id)
          if (cancelled) return
          const candidateResults = detail.result?.results ?? detail.partial_results ?? []
          if (
            detail.request.script_id === activeRunRequest.script_id &&
            detail.request.execution_mode !== 'cpu' &&
            candidateResults.length > 1
          ) {
            setRelatedCandidateRun({
              id: detail.id,
              name: detail.name,
              request: detail.request,
              results: candidateResults,
            })
            setIsLoadingRelatedCandidateRun(false)
            return
          }
        } catch {
          // Ignore stale or deleted runs and continue looking for the nearest source scan.
        }
      }
      if (!cancelled) setIsLoadingRelatedCandidateRun(false)
    })()

    return () => {
      cancelled = true
    }
  }, [activeRunId, activeRunRequest, results.length, runHistory, totalConfigs])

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

  const handleRun = useGridOptimizerRunLauncher({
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
    setError,
    setIsRunModalOpen,
    setIsRunning,
    setRunHistory,
    setRunStatus,
    sortBy,
    topK,
  })
  const {
    deleteCandidate,
    handleCancel,
    handleDeleteRun,
    handleSelectRun,
    isDeletingRun,
    setDeleteCandidate,
  } = useGridOptimizerRunActions({
    activeRunId,
    clearActiveRunDetail,
    loadRunDetail,
    setActiveRunId,
    setError,
    setRunHistory,
    setRunStatus,
  })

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
    relatedCandidateRun,
    isLoadingRelatedCandidateRun,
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
    clearActiveRunDetail,
    prepareNewRun,
    handleRun,
    handleCancel,
    handleDeleteRun,
    handleSelectRun,
  }
}
