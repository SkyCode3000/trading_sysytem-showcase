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
import type { GpuModeStatus, NumericParamOverride, OptimizerSelectOption, ParamOverride, QueueTiming } from './types'
import {
  BASE_EXEC_MODES,
  buildGpuModeStatus,
  buildOptimizerOverrides,
  buildOptimizerSpaceEstimate,
  buildDefaultParamOverrides,
  formatPresetCount,
  parseDateInput,
  toLocalDateInput,
  estimateRunSpeed,
  estimateRunningEtaMs,
} from './utils'

const isQueuedOptimizerStatus = (status?: string | null) => status === 'queued'
const isRunningOptimizerStatus = (status?: string | null) => status === 'running'
const isCancelingOptimizerStatus = (status?: string | null) => status === 'canceling'
const isActiveOptimizerStatus = (status?: string | null) =>
  isQueuedOptimizerStatus(status) ||
  isRunningOptimizerStatus(status) ||
  isCancelingOptimizerStatus(status)

const normalizeRunSummaryForDisplay = (run: OptimizerRunSummary): OptimizerRunSummary => {
  if (isQueuedOptimizerStatus(run.status)) {
    return run
  }
  if (isRunningOptimizerStatus(run.status)) {
    return {
      ...run,
      queue_position: null,
    }
  }
  if (isCancelingOptimizerStatus(run.status)) {
    return {
      ...run,
      queue_position: null,
      eta_ms: null,
    }
  }
  return {
    ...run,
    stage: null,
    stage_progress: null,
    stage_current: null,
    stage_total: null,
    message: null,
    queue_position: null,
    eta_ms: null,
  }
}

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

  const pickUpdatedField = <T,>(source: Record<string, unknown>, key: string, fallback: T) => {
    return Object.prototype.hasOwnProperty.call(source, key) ? (source[key] as T) : fallback
  }

  const pickUpdatedTimestamp = (
    source: Record<string, unknown>,
    key: string,
    fallback: number | null | undefined
  ) => {
    if (!Object.prototype.hasOwnProperty.call(source, key)) return fallback
    const value = source[key]
    return typeof value === 'number' ? value : fallback
  }

  const dedupeRunHistory = (runs: OptimizerRunSummary[]) => {
    const unique = new Map<string, OptimizerRunSummary>()
    for (const run of runs) {
      if (!unique.has(run.id)) unique.set(run.id, run)
    }
    return Array.from(unique.values())
  }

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
  const gpuModeStatus = useMemo<GpuModeStatus>(() => {
    if (!selectedStrategy) {
      return {
        disabled: true,
        summary: 'Select a saved strategy to prepare CUDA',
        details: ['GPU optimization is available only for saved strategies with a completed background compile pipeline.'],
      }
    }
    if (isStrategyCompileLoading && !strategyCompileStatus) {
      return {
        disabled: true,
        summary: 'Loading compile status...',
        details: ['The frontend is waiting for the backend compile pipeline state for the selected strategy.'],
      }
    }
    if (strategyCompileError) {
      return {
        disabled: true,
        summary: 'Compile status request failed',
        details: [strategyCompileError],
      }
    }
    if (!strategyCompileStatus || strategyCompileStatus.status === 'not_started') {
      return {
        disabled: true,
        summary: 'CUDA kernel has not been prepared yet',
        details: ['The saved strategy has not finished the background compile pipeline yet.'],
      }
    }
    if (strategyCompileStatus.status === 'queued' || strategyCompileStatus.status === 'running') {
      return {
        disabled: true,
        summary: `CUDA preparation in progress: ${strategyCompileStatus.stage}`,
        details: [
          strategyCompileStatus.message ?? 'The backend is still compiling IR and building CUDA kernels for this strategy.',
        ],
      }
    }
    if (strategyCompileStatus.cuda_ready) {
      return {
        disabled: false,
        summary: 'CUDA kernel is ready for optimizer runs',
        details: ['The backend finished the compile pipeline and exported CUDA kernels for this strategy version.'],
      }
    }
    return buildGpuModeStatus(strategyCompileStatus.cuda_reason ?? strategyCompileStatus.error ?? 'CUDA kernel is not ready for this strategy version')
  }, [isStrategyCompileLoading, selectedStrategy, strategyCompileError, strategyCompileStatus])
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
  const averageCompletedRunMs = useMemo(() => {
    const durations = runHistory.map((run) => run.execution_time_ms).filter((value): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0)
    if (durations.length === 0) return null
    return durations.reduce((total, value) => total + value, 0) / durations.length
  }, [runHistory])
  const queueTimingByRunId = useMemo(() => {
    const ordered = [...runHistory].sort((lhs, rhs) => lhs.created_at - rhs.created_at)
    const running = ordered.find((run) => isRunningOptimizerStatus(run.status))
    const runningRemainingMs = (running && estimateRunningEtaMs(running, statusClock)) ?? (running ? averageCompletedRunMs : null)
    const timing = new Map<string, QueueTiming>()
    let queuedBefore = 0
    for (const run of ordered) {
      if (run.status !== 'queued') continue
      const baseMs = (runningRemainingMs ?? 0) + (averageCompletedRunMs ?? 0) * queuedBefore
      timing.set(run.id, {
        position: queuedBefore + (running ? 2 : 1),
        etaMs: runningRemainingMs != null || averageCompletedRunMs != null ? Math.max(0, baseMs) : null,
      })
      queuedBefore += 1
    }
    return timing
  }, [averageCompletedRunMs, runHistory, statusClock])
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
    setRunHistory((prev) => {
      const index = prev.findIndex((run) => run.id === lastOptimizerUpdate.run_id)
      if (index === -1) {
        return dedupeRunHistory([
          normalizeRunSummaryForDisplay({
            id: lastOptimizerUpdate.run_id,
            trigger_source: lastOptimizerUpdate.trigger_source ?? 'manual',
            schedule_id: lastOptimizerUpdate.schedule_id ?? null,
            status: lastOptimizerUpdate.status,
            stage: lastOptimizerUpdate.stage ?? null,
            stage_progress: lastOptimizerUpdate.stage_progress ?? null,
            stage_current: lastOptimizerUpdate.stage_current ?? null,
            stage_total: lastOptimizerUpdate.stage_total ?? null,
            message: lastOptimizerUpdate.message ?? null,
            error: lastOptimizerUpdate.error ?? null,
            queue_position: lastOptimizerUpdate.queue_position ?? null,
            eta_ms: lastOptimizerUpdate.eta_ms ?? null,
            total_configs: lastOptimizerUpdate.total_configs ?? null,
            processed_configs: lastOptimizerUpdate.processed_configs ?? null,
            progress: lastOptimizerUpdate.progress ?? null,
            execution_time_ms: lastOptimizerUpdate.execution_time_ms ?? null,
            created_at: Date.now(),
            queued_at: lastOptimizerUpdate.queued_at ?? Date.now(),
            started_at: lastOptimizerUpdate.started_at ?? null,
            finished_at: lastOptimizerUpdate.finished_at ?? null,
          }),
          ...prev,
        ])
      }
      const next = prev.slice()
      const existing = next[index]
      next[index] = normalizeRunSummaryForDisplay({
        ...existing,
        trigger_source: pickUpdatedField(lastOptimizerUpdate as Record<string, unknown>, 'trigger_source', existing.trigger_source),
        schedule_id: pickUpdatedField(lastOptimizerUpdate as Record<string, unknown>, 'schedule_id', existing.schedule_id ?? null),
        status: lastOptimizerUpdate.status,
        stage: pickUpdatedField(lastOptimizerUpdate as Record<string, unknown>, 'stage', existing.stage ?? null),
        stage_progress: pickUpdatedField(lastOptimizerUpdate as Record<string, unknown>, 'stage_progress', existing.stage_progress ?? null),
        stage_current: pickUpdatedField(lastOptimizerUpdate as Record<string, unknown>, 'stage_current', existing.stage_current ?? null),
        stage_total: pickUpdatedField(lastOptimizerUpdate as Record<string, unknown>, 'stage_total', existing.stage_total ?? null),
        message: pickUpdatedField(lastOptimizerUpdate as Record<string, unknown>, 'message', existing.message ?? null),
        error: pickUpdatedField(lastOptimizerUpdate as Record<string, unknown>, 'error', existing.error ?? null),
        queue_position: pickUpdatedField(lastOptimizerUpdate as Record<string, unknown>, 'queue_position', existing.queue_position ?? null),
        eta_ms: pickUpdatedField(lastOptimizerUpdate as Record<string, unknown>, 'eta_ms', existing.eta_ms ?? null),
        processed_configs: pickUpdatedField(lastOptimizerUpdate as Record<string, unknown>, 'processed_configs', existing.processed_configs),
        total_configs: pickUpdatedField(lastOptimizerUpdate as Record<string, unknown>, 'total_configs', existing.total_configs),
        progress: pickUpdatedField(lastOptimizerUpdate as Record<string, unknown>, 'progress', existing.progress),
        execution_time_ms: pickUpdatedField(lastOptimizerUpdate as Record<string, unknown>, 'execution_time_ms', existing.execution_time_ms),
        finished_at: pickUpdatedTimestamp(lastOptimizerUpdate as Record<string, unknown>, 'finished_at', existing.finished_at ?? null),
        started_at: pickUpdatedTimestamp(lastOptimizerUpdate as Record<string, unknown>, 'started_at', existing.started_at ?? null),
      })
      return dedupeRunHistory(next)
    })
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
      setError('Select a saved strategy to extract inputs')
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
    setRunHistory((prev) => {
      const index = prev.findIndex((run) => run.id === detail.id)
      if (index === -1) {
        return dedupeRunHistory([
          normalizeRunSummaryForDisplay({
            id: detail.id,
            name: detail.name ?? null,
            trigger_source: detail.trigger_source,
            schedule_id: detail.schedule_id ?? null,
            status: detail.status,
            request_summary: detail.request_summary ?? null,
            result_summary: detail.result_summary ?? null,
            error: detail.error ?? null,
            queue_position: detail.queue_position ?? null,
            eta_ms: detail.eta_ms ?? null,
            total_configs: detail.total_configs ?? null,
            processed_configs: detail.processed_configs ?? null,
            progress: detail.progress ?? null,
            execution_time_ms: detail.execution_time_ms ?? null,
            created_at: detail.created_at,
            queued_at: detail.queued_at,
            started_at: detail.started_at ?? null,
            finished_at: detail.finished_at ?? null,
          }),
          ...prev,
        ])
      }
      return dedupeRunHistory(
        prev.map((run) =>
          run.id === detail.id
            ? normalizeRunSummaryForDisplay({
                ...run,
                name: detail.name ?? run.name,
                trigger_source: detail.trigger_source ?? run.trigger_source,
                schedule_id: detail.schedule_id ?? run.schedule_id ?? null,
                status: detail.status,
                request_summary: detail.request_summary ?? run.request_summary,
                result_summary: detail.result_summary ?? run.result_summary,
                error: detail.error ?? run.error ?? null,
                queue_position: detail.queue_position ?? run.queue_position ?? null,
                eta_ms: detail.eta_ms ?? run.eta_ms ?? null,
                total_configs: detail.total_configs ?? run.total_configs ?? null,
                processed_configs: detail.processed_configs ?? run.processed_configs ?? null,
                progress: detail.progress ?? run.progress ?? null,
                execution_time_ms: detail.execution_time_ms ?? run.execution_time_ms ?? null,
                started_at: detail.started_at ?? run.started_at ?? null,
                finished_at: detail.finished_at ?? run.finished_at ?? null,
              })
            : run
        )
      )
    })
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
      setError('Select a saved strategy to run optimization')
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
      const topContributors = optimizerSpaceEstimate.topDimensions.map((item) => `${item.id}=${formatPresetCount(item.count)}`).join(', ')
      setError(`Optimizer request is too large before launch: estimated ${formatPresetCount(optimizerSpaceEstimate.inputCombinations)} input combinations x ${formatPresetCount(optimizerSpaceEstimate.marketSlots)} symbol/timeframe slots = ${formatPresetCount(optimizerSpaceEstimate.totalConfigs)} total configs. Main contributors: ${topContributors}.`)
      return false
    }
    setIsRunning(true)
    setError(null)
    setResults([])
    setRunError(null)
    try {
      const script = await loadScript(selectedStrategy.id)
      const from = parseDateInput(rangeFrom)
      const to = parseDateInput(rangeTo)
      const range = from && to ? { from, to } : undefined
      const effectiveExecMode = execModes.find((mode) => mode.value === execMode)?.disabled ? 'cpu' : execMode
      const runRequest: GridOptimizeRequest = {
        script_id: selectedStrategy.id,
        code: script.code,
        symbols: selectedSymbols,
        timeframes: selectedTimeframes,
        range,
        param_overrides: preparedOptimizerOverrides.overrides,
        top_k: topK,
        sort_by: sortBy,
        execution_mode: effectiveExecMode,
      }
      const response = await api.optimizerRun({ name: selectedStrategy.name, ...runRequest })
      setActiveRunId(response.run_id)
      setActiveRunRequest(runRequest)
      setActiveRunInputSchema(inputSchema)
      setRunStatus(response.status)
      setRunHistory((prev) =>
        dedupeRunHistory([
          {
            id: response.run_id,
            name: selectedStrategy.name,
            trigger_source: 'manual',
            schedule_id: null,
            status: response.status,
            request_summary: {
              symbols: selectedSymbols,
              timeframes: selectedTimeframes,
              range: range ?? null,
              execution_mode: effectiveExecMode,
              sort_by: sortBy,
              top_k: topK,
              param_count: preparedOptimizerOverrides.enabled.length,
            },
            result_summary: null,
            error: null,
            queue_position: null,
            eta_ms: null,
            created_at: Date.now(),
            queued_at: response.queued_at,
            total_configs: null,
            processed_configs: 0,
            progress: 0,
            execution_time_ms: null,
            started_at: null,
            finished_at: null,
          },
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
