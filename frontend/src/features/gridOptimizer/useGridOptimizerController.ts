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
import type { GpuModeStatus, NumericParamOverride, OptimizerSelectOption, ParamOverride } from './types'
import {
  buildQueueTimingByRunId,
  dedupeRunHistory,
  getAverageCompletedRunMs,
  isActiveOptimizerStatus,
  isQueuedOptimizerStatus,
  isRunningOptimizerStatus,
  normalizeRunSummaryForDisplay,
  upsertRunHistoryDetail,
  upsertRunHistoryUpdate,
} from './runStatus'
import {
  BASE_EXEC_MODES,
  buildOptimizerOverrides,
  buildOptimizerSpaceEstimate,
  buildDefaultParamOverrides,
  toLocalDateInput,
  estimateRunSpeed,
  estimateRunningEtaMs,
} from './utils'
import {
  buildGridOptimizerRunRequest,
  buildOptimizerRunHistorySummary,
  buildOptimizerSizeError,
  resolveControllerGpuModeStatus,
} from './gridOptimizerControllerModel'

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
  const [paramOverrides, setParamOverrides] = useState<Record<string, ParamOverride>>({})
  const [inputSchema, setInputSchema] = useState<InputSchemaItem[]>([])
  const [results, setResults] = useState<GridResult[]>([])
  const [totalConfigs, setTotalConfigs] = useState(0)
  const [executionTime, setExecutionTime] = useState(0)
  const [isRunning, setIsRunning] = useState(false)
  const [isLoadingInputs, setIsLoadingInputs] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeRunId, setActiveRunId] = useState<string | null>(null)
  const [runStatus, setRunStatus] = useState<string | null>(null)
  const [runError, setRunError] = useState<string | null>(null)
  const [runHistory, setRunHistory] = useState<OptimizerRunSummary[]>([])
  const [isLoadingRuns, setIsLoadingRuns] = useState(false)
  const [deleteCandidate, setDeleteCandidate] = useState<OptimizerRunSummary | null>(null)
  const [isDeletingRun, setIsDeletingRun] = useState(false)
  const [statusClock, setStatusClock] = useState(() => Date.now())
  const [activeRunRequest, setActiveRunRequest] = useState<GridOptimizeRequest | null>(null)
  const [activeRunInputSchema, setActiveRunInputSchema] = useState<InputSchemaItem[]>([])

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
  }, [])

  const preparedOptimizerOverrides = useMemo(
    () => buildOptimizerOverrides(inputSchema, paramOverrides),
    [inputSchema, paramOverrides]
  )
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
  const activeRunUpdate = useMemo(() => (activeRunId ? optimizerRuns[activeRunId] ?? null : null), [activeRunId, optimizerRuns])
  const averageCompletedRunMs = useMemo(() => getAverageCompletedRunMs(runHistory), [runHistory])
  const queueTimingByRunId = useMemo(
    () => buildQueueTimingByRunId(runHistory, averageCompletedRunMs, statusClock),
    [averageCompletedRunMs, runHistory, statusClock],
  )
  const activeRunSummary = useMemo(() => runHistory.find((run) => run.id === activeRunId) ?? null, [activeRunId, runHistory])
  const activeRunSpeed =
    activeRunSummary && isRunningOptimizerStatus(activeRunSummary.status)
      ? estimateRunSpeed(activeRunSummary, statusClock)
      : null
  const activeRunEtaMs = activeRunSummary
    ? isQueuedOptimizerStatus(activeRunSummary.status)
      ? activeRunSummary.eta_ms ?? queueTimingByRunId.get(activeRunSummary.id)?.etaMs ?? null
      : isRunningOptimizerStatus(activeRunSummary.status)
        ? activeRunSummary.eta_ms ?? estimateRunningEtaMs(activeRunSummary, statusClock)
        : null
    : null
  const activeRunQueuePosition =
    activeRunSummary && isQueuedOptimizerStatus(activeRunSummary.status)
      ? activeRunSummary.queue_position ?? queueTimingByRunId.get(activeRunSummary.id)?.position ?? null
      : null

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

  const loadInputs = useCallback(async () => {
    if (!selectedStrategy) {
      setInputSchema([])
      setParamOverrides({})
      setError('Select a saved script to extract inputs')
      return
    }
    setIsLoadingInputs(true)
    setError(null)
    setInputSchema([])
    setParamOverrides({})
    try {
      const script = await loadScript(selectedStrategy.id)
      const response = await api.extractInputs(script.code)
      setInputSchema(response.inputs)
      setParamOverrides(buildDefaultParamOverrides(response.inputs))
      if (!response.is_strategy) {
        setError('Warning: This script is not a strategy. Grid optimization requires strategy.entry/exit calls.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to extract inputs')
    } finally {
      setIsLoadingInputs(false)
    }
  }, [selectedStrategy])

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
  }, [setRangeFrom, setRangeTo])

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

  useEffect(() => { loadInputs() }, [loadInputs])
  useEffect(() => {
    if (execMode !== 'cpu' && gpuModeStatus.disabled) setExecMode('cpu')
  }, [execMode, gpuModeStatus.disabled, setExecMode])
  useEffect(() => { loadRuns() }, [loadRuns])
  useEffect(() => {
    if (activeRunId || runHistory.length === 0) return
    const latestRun = runHistory[0]
    setActiveRunId(latestRun.id)
    void loadRunDetail(latestRun.id)
  }, [activeRunId, loadRunDetail, runHistory])

  const updateNumericOverride = useCallback((id: string, field: keyof NumericParamOverride, value: number) => {
    setParamOverrides((prev) => {
      const override = prev[id]
      if (!override || override.kind !== 'numeric') return prev
      return { ...prev, [id]: { ...override, [field]: value } }
    })
  }, [])

  const setParamEnabled = useCallback((id: string, enabled: boolean) => {
    setParamOverrides((prev) => {
      const override = prev[id]
      if (!override) return prev
      return { ...prev, [id]: { ...override, enabled } }
    })
  }, [])

  const toggleSelectOption = useCallback((id: string, option: OptimizerSelectOption, allowEmpty = false) => {
    setParamOverrides((prev) => {
      const override = prev[id]
      if (!override || override.kind !== 'select') return prev
      const selected = new Set<OptimizerSelectOption>(override.options)
      if (selected.has(option)) selected.delete(option)
      else selected.add(option)
      let nextOptions = Array.from(selected)
      if (!allowEmpty && nextOptions.length === 0) {
        const [fallback] = override.options
        nextOptions = fallback !== undefined ? [fallback] : []
      }
      return { ...prev, [id]: { ...override, options: nextOptions } }
    })
  }, [])

  const replaceParamOverrides = useCallback((next: Record<string, ParamOverride>) => {
    setParamOverrides(next)
  }, [])

  const resetParamOverrides = useCallback(() => {
    setParamOverrides(buildDefaultParamOverrides(inputSchema))
  }, [inputSchema])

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
  }, [execMode, execModes, inputSchema, optimizerSpaceEstimate, preparedOptimizerOverrides, rangeFrom, rangeTo, selectedStrategy, selectedSymbols, selectedTimeframes, setIsRunModalOpen, sortBy, topK])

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
  }, [activeRunId])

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
  }, [activeRunId, deleteCandidate])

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
