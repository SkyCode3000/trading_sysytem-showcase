import { api } from './api'
import {
  HISTORY_LIMIT,
  normalizeRange,
} from './backtestRunnerHistory'
import {
  loadBacktestHistory,
  shouldLoadBacktestHistory,
} from './backtestRunnerHistoryLoader'
import type { RunBacktestParams } from './backtestRunnerTypes'
import { mergeInputValues } from './backtestRunnerResult'
import { buildBacktestResult } from './backtestRunnerResponse'
import { startRealtimeAfterBacktest } from './backtestRunnerRealtime'
import {
  buildCompileFailureArtifacts,
  isCanceledRun,
} from './backtestRunnerErrors'
import { permissionDeniedMessage } from './errorMessages'
import { appPermissions, hasPermission } from './permissions'
import { buildStrategySettingsPayload } from './strategySettingsPayload'
import { detectPineVersion } from './pineVersion'
import { normalizeTimeframe } from './timeframe'
import { useAppStore, type BacktestRunProgressStage } from '../store/appStore'
import { useAuthStore } from '../store/authStore'

let activeRunId = 0
let activeRunController: AbortController | null = null
let activeClientRunId: string | null = null
let queuedBackgroundRun: RunBacktestParams | null = null
let backgroundReplayScheduled = false

const RUN_PROGRESS_TEXT: Record<BacktestRunProgressStage, { label: string; detail: string }> = {
  compile: {
    label: 'Compile',
    detail: 'Compiling Pine source into executable IR',
  },
  engine_check: {
    label: 'Engine check',
    detail: 'Checking selected execution engine compatibility',
  },
  history_load: {
    label: 'Market data',
    detail: 'Loading requested history window',
  },
  backtest: {
    label: 'Engine run',
    detail: 'Executing strategy on loaded bars',
  },
  realtime_start: {
    label: 'Realtime',
    detail: 'Starting realtime session after backtest',
  },
}

const newClientRunId = () => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `backtest-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

const scheduleQueuedBackgroundRun = () => {
  if (backgroundReplayScheduled) return
  backgroundReplayScheduled = true
  queueMicrotask(() => {
    backgroundReplayScheduled = false
    if (activeRunController || useAppStore.getState().isLoading) {
      return
    }
    const queuedRun = queuedBackgroundRun
    queuedBackgroundRun = null
    if (!queuedRun) return
    void runBacktest({ ...queuedRun, background: true })
  })
}

export const runBacktest = async (params: RunBacktestParams = {}) => {
  const state = useAppStore.getState()
  const viewer = useAuthStore.getState().user
  if (!hasPermission(viewer, appPermissions.strategy.compile)) {
    const message = permissionDeniedMessage(appPermissions.strategy.compile)
    state.setGlobalError(message)
    state.setError(message)
    return false
  }

  const background = params.background ?? false
  if (background && (activeRunController || state.isLoading)) {
    queuedBackgroundRun = { ...params, background: true }
    return false
  }
  const runId = ++activeRunId
  const isCurrentRun = () => runId === activeRunId
  const clientRunId = newClientRunId()
  if (!background) {
    queuedBackgroundRun = null
    const previousClientRunId = activeClientRunId
    if (previousClientRunId) {
      void api.cancelBacktest(previousClientRunId).catch(() => {})
    }
    activeRunController?.abort()
  }
  const runController = new AbortController()
  activeRunController = runController
  activeClientRunId = clientRunId
  const symbol = params.symbol ?? state.symbol
  const timeframe = normalizeTimeframe(params.timeframe ?? state.timeframe)
  const code = params.code ?? state.code
  const backtestEngine = params.engine ?? state.backtestEngine
  const startRealtime = params.startRealtime ?? false
  const forceCompile = params.forceCompile ?? false
  const historyScope = params.historyScope ?? 'loaded'
  const historyLimit = Math.max(100, params.historyLimit ?? HISTORY_LIMIT)
  const requestedRange = normalizeRange(params.range)
  const silent = params.silent ?? false
  const strategySettings = buildStrategySettingsPayload(state.strategyProperties)
  const sourceBarIndexOffset = 0
  let barsContextLength = state.bars.length
  let currentStage: BacktestRunProgressStage = 'compile'

  try {
    if (params.symbol && params.symbol !== state.symbol) {
      state.setSymbol(params.symbol)
    }
    if (params.timeframe && timeframe !== state.timeframe) {
      state.setTimeframe(timeframe)
    }
    if (params.code && params.code !== state.code) {
      state.setCode(params.code)
    }

    if (state.realtimeSessionId) {
      await api.realtimeStop(state.realtimeSessionId)
      state.setRealtimeSessionId(null)
    }

    const pineVersion = detectPineVersion(code)
    const compileKey = `${pineVersion}:${code}`
    const compileKeyChanged = state.lastCompileKey !== compileKey
    let effectiveIrId = state.irId
    let schema = state.inputsSchema
    let defaults = Object.fromEntries(schema.map((input) => [input.id, input.default]))
    const hasInputs = Object.keys(state.inputValues || {}).length > 0
    let effectiveInputs = params.inputs ?? (hasInputs ? state.inputValues : defaults)
    const willCompile = forceCompile || !effectiveIrId || compileKeyChanged
    const willLoadHistory = shouldLoadBacktestHistory(state, symbol, timeframe, requestedRange)
    const willEngineCheck = backtestEngine !== 'cpu' && Boolean(effectiveIrId || willCompile)
    const progressStages = [
      willCompile ? 'compile' : null,
      willEngineCheck ? 'engine_check' : null,
      willLoadHistory ? 'history_load' : null,
      'backtest',
      startRealtime ? 'realtime_start' : null,
    ].filter((stage): stage is BacktestRunProgressStage => Boolean(stage))
    const updateRunProgress = (
      stage: BacktestRunProgressStage,
      barsCount: number | null = useAppStore.getState().runBarsCount,
    ) => {
      const stepIndex = Math.max(0, progressStages.indexOf(stage))
      const totalSteps = Math.max(1, progressStages.length)
      const text = RUN_PROGRESS_TEXT[stage]
      useAppStore.getState().setRunProgress({
        clientRunId,
        stage,
        label: text.label,
        detail: text.detail,
        progress: Math.min(99, (stepIndex / totalSteps) * 100),
        stageProgress: 0,
        step: stepIndex + 1,
        totalSteps,
        barsCount,
        updatedAt: Date.now(),
      })
    }

    state.setIsLoading(true)
    state.setRunMode(historyScope)
    state.setRunStartedAt(Date.now())
    state.setRunBarsCount(null)
    state.setRunProgress(null)
    state.setError(null)
    state.setEngineNotice(null)
    updateRunProgress(progressStages[0])

    if (willCompile) {
      currentStage = 'compile'
      updateRunProgress('compile')
      const compileRes = await api.compile(code, pineVersion, {
        signal: runController.signal,
      })
      if (!isCurrentRun()) return false
      schema = compileRes.inputs_schema || []
      defaults = Object.fromEntries(schema.map((input) => [input.id, input.default]))
      state.setInputsSchema(schema)
      state.setCompileLog(compileRes.compile_log || [])
      state.setCompileDiagnostics(compileRes.diagnostics || [])
      state.setScriptMetadata(compileRes.script_metadata || null)
      effectiveIrId = compileRes.ir_id
      state.setIrId(effectiveIrId)
      state.setLastCompileKey(compileKey)
      if (compileKeyChanged && !params.inputs) {
        const nextInputValues = mergeInputValues(state.inputValues, defaults)
        effectiveInputs = nextInputValues
        state.setInputValues(nextInputValues)
      }
    }

    if (!hasInputs && !compileKeyChanged) {
      const nextInputValues = mergeInputValues(state.inputValues, defaults)
      state.setInputValues(nextInputValues)
    }

    if (params.inputs) {
      state.setInputValues(params.inputs)
      effectiveInputs = params.inputs
    }

    const scriptKind = (useAppStore.getState().scriptMetadata?.kind || '').toLowerCase()
    const executionEngine = scriptKind === 'indicator' ? 'cpu' : backtestEngine
    if (scriptKind === 'library') {
      state.setEngineNotice('Pine libraries are compile-only.')
      state.setResult(null)
      return true
    }
    if (scriptKind === 'indicator') {
      state.setEngineNotice('Pine indicators are chart-only.')
    }

    if (executionEngine !== 'cpu' && effectiveIrId) {
      try {
        currentStage = 'engine_check'
        updateRunProgress('engine_check')
        const compat = await api.engineCompat(effectiveIrId, executionEngine)
        if (!isCurrentRun()) return false
        if (!compat.supported && compat.reason) {
          state.setEngineNotice(`GPU not available: ${compat.reason}`)
        }
      } catch (err) {
        if (!isCurrentRun()) return false
        state.setEngineNotice(err instanceof Error ? err.message : 'GPU compatibility check failed')
      }
    }

    let historyBars = state.bars
    if (willLoadHistory) {
      currentStage = 'history_load'
      updateRunProgress('history_load')
    }
    const loadedHistory = await loadBacktestHistory({
      state,
      symbol,
      timeframe,
      requestedRange,
      historyLimit,
      signal: runController.signal,
      isCurrentRun,
    })
    if (!loadedHistory) return false
    historyBars = loadedHistory.historyBars
    barsContextLength = loadedHistory.barsContextLength

    if (currentStage === 'history_load') {
      currentStage = 'backtest'
    }

    if (!effectiveIrId) {
      throw new Error('No compiled IR available for backtest')
    }

    currentStage = 'backtest'
    state.setRunBarsCount(historyBars.length)
    updateRunProgress('backtest', historyBars.length)

    const backtestRange = requestedRange
      ? requestedRange
      : historyBars.length > 0
        ? { from: historyBars[0].time, to: historyBars[historyBars.length - 1].time }
        : undefined
    // For standard market history, the backend can reuse symbol/timeframe/range
    // and fetch the same bars from its cache/storage without uploading the
    // entire array back from the browser.
    const backtestBars = undefined

    const previousResult = state.result
    const backtestRes = await api.backtest(
      effectiveIrId,
      symbol,
      timeframe,
      backtestRange,
      effectiveInputs,
      executionEngine,
      strategySettings,
      backtestBars,
      { include_alerts: false, include_logs: true },
      { signal: runController.signal, clientRunId }
    )
    if (!isCurrentRun()) return false
    state.setResult(
      buildBacktestResult({
        response: backtestRes,
        previousResult,
        sourceBarIndexOffset,
        barsContextLength,
      })
    )
    state.setIsLoading(false)

    if (startRealtime && historyBars.length > 0) {
      currentStage = 'realtime_start'
      updateRunProgress('realtime_start', historyBars.length)
      const realtimeStarted = await startRealtimeAfterBacktest({
        state,
        irId: effectiveIrId,
        symbol,
        timeframe,
        backtestRange,
        historyBars,
        inputs: effectiveInputs,
        strategySettings,
        isCurrentRun,
      })
      if (!realtimeStarted) return false
    }
  } catch (err) {
    if (isCanceledRun(err)) {
      return false
    }
    if (isCurrentRun()) {
      const latestState = useAppStore.getState()
      const message = err instanceof Error ? err.message : 'Unknown error'
      const isApiUnreachable =
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: string }).code === 'API_UNREACHABLE'
      if (currentStage === 'compile') {
        const failure = buildCompileFailureArtifacts(err)
        latestState.setCompileDiagnostics(failure.diagnostics)
        latestState.setCompileLog(failure.compileLog)
        latestState.setError(null)
      } else {
        latestState.setCompileLog([
          ...latestState.compileLog,
          {
            level: 'error',
            message: `${currentStage.replace('_', ' ')} error: ${message}`,
          },
        ])
        if (!silent || !isApiUnreachable) {
          latestState.setError(message)
        }
      }
    }
    return false
  } finally {
    if (activeRunController === runController) {
      activeRunController = null
    }
    if (activeClientRunId === clientRunId) {
      activeClientRunId = null
    }
    if (isCurrentRun()) {
      state.setIsLoading(false)
      state.setRunMode(null)
      state.setRunStartedAt(null)
      state.setRunBarsCount(null)
      state.setRunProgress(null)
    }
    if (queuedBackgroundRun) {
      scheduleQueuedBackgroundRun()
    }
  }

  return true
}
