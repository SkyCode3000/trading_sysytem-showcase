import type { Dispatch, SetStateAction } from 'react'
import { useState, useEffect, useMemo, useCallback } from 'react'
import type {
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
import { isGridOptimizerShowcaseRunId } from './demoMode'
import { isActiveOptimizerStatus } from './runStatus'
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
    if (
      execMode !== 'cpu' &&
      execMode !== 'cpu_adaptive' &&
      gpuModeStatus.disabled
    ) {
      setExecMode('cpu')
    }
  }, [execMode, gpuModeStatus.disabled, setExecMode])
  useEffect(() => {
    if (activeRunId || runHistory.length === 0) return
    const latestRun = runHistory[0]
    setActiveRunId(latestRun.id)
    if (isGridOptimizerShowcaseRunId(latestRun.id)) return
    void loadRunDetail(latestRun.id)
  }, [activeRunId, loadRunDetail, runHistory, setActiveRunId])
  useEffect(() => {
    if (
      !activeRunId ||
      !isActiveOptimizerStatus(runStatus) ||
      isGridOptimizerShowcaseRunId(activeRunId)
    ) {
      return
    }
    const timer = window.setInterval(() => {
      void loadRunDetail(activeRunId)
    }, 2_000)
    return () => window.clearInterval(timer)
  }, [activeRunId, loadRunDetail, runStatus])

  const handleRun = useGridOptimizerRunLauncher({
    adaptiveQuality,
    execMode,
    execModes,
    inputSchema,
    applyRunDetail,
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
    applyRunDetail,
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
    clearActiveRunDetail,
    prepareNewRun,
    handleRun,
    handleCancel,
    handleDeleteRun,
    handleSelectRun,
  }
}
