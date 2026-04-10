import {
  ApiClientError,
  api,
  type CompileLogEntry,
  type Diagnostic,
  type PerformanceSummary,
} from './api'
import { buildStrategySettingsPayload } from './strategySettingsPayload'
import { detectPineVersion } from './pineVersion'
import { normalizeTimeframe } from './timeframe'
import { useAppStore } from '../store/appStore'

let activeRunId = 0
let activeRunController: AbortController | null = null
let queuedBackgroundRun: RunBacktestParams | null = null
let backgroundReplayScheduled = false
const HISTORY_LIMIT = 1000

const getTimeframeMs = (tf: string): number => {
  const num = parseInt(tf) || 1
  const rawUnit = tf.replace(/\d/g, '')
  if (rawUnit === 'M') return num * 30 * 24 * 60 * 60 * 1000
  const unit = rawUnit.toLowerCase()
  switch (unit) {
    case 'm': return num * 60 * 1000
    case 'h': return num * 60 * 60 * 1000
    case 'd': return num * 24 * 60 * 60 * 1000
    case 'w': return num * 7 * 24 * 60 * 60 * 1000
    case 'mo':
    case 'mon':
    case 'month':
    case 'months':
      return num * 30 * 24 * 60 * 60 * 1000
    case '': return num * 60 * 1000 // Default to minutes
    default: return 60 * 1000
  }
}

interface RunBacktestParams {
  symbol?: string
  timeframe?: string
  inputs?: Record<string, unknown>
  range?: { from: number; to: number }
  engine?: 'cpu' | 'gpu' | 'auto'
  code?: string
  startRealtime?: boolean
  forceCompile?: boolean
  historyScope?: 'loaded'
  historyLimit?: number
  /** If true, API_UNREACHABLE errors are not shown in the global error banner. Used for background history recomputes triggered by scroll. */
  silent?: boolean
  /** Background runs must not interrupt an active user-triggered run. */
  background?: boolean
}

const normalizeRange = (range?: { from: number; to: number } | null) => {
  if (!range) return null
  if (!Number.isFinite(range.from) || !Number.isFinite(range.to)) return null
  const from = Math.min(range.from, range.to)
  const to = Math.max(range.from, range.to)
  return to > from ? { from, to } : null
}

const estimateRangeHistoryLimit = (
  timeframe: string,
  range: { from: number; to: number },
  fallback: number
) => {
  const timeframeMs = getTimeframeMs(timeframe)
  if (!Number.isFinite(timeframeMs) || timeframeMs <= 0) {
    return fallback
  }
  const estimatedBars = Math.ceil((range.to - range.from) / timeframeMs) + 4
  return Math.max(100, Math.max(fallback, estimatedBars))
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

const EMPTY_LIST: never[] = []
const EMPTY_MAP = Object.freeze({}) as Record<string, never>

const mergeInputValues = (
  currentValues: Record<string, unknown>,
  defaults: Record<string, unknown>
) => {
  if (!Object.keys(defaults).length) {
    const currentKeys = Object.keys(currentValues)
    if (currentKeys.length > 0) {
      return currentKeys.reduce<Record<string, unknown>>(
        (acc, key) => ({ ...acc, [key]: currentValues[key] }),
        {}
      )
    }
    return {}
  }
  if (!Object.keys(currentValues).length) {
    return defaults
  }
  const merged = Object.entries(defaults).reduce<Record<string, unknown>>(
    (acc, [id, defaultValue]) => {
      const value = Object.prototype.hasOwnProperty.call(currentValues, id)
        ? currentValues[id]
        : defaultValue
      return { ...acc, [id]: value }
    },
    {}
  )
  return merged
}

const normalizeArray = <T>(value?: T[], previous?: T[]): T[] => {
  if (value && value.length > 0) return value
  if (previous && previous.length === 0) return previous
  return EMPTY_LIST as T[]
}

const normalizeRecord = <T>(
  value?: Record<string, T>,
  previous?: Record<string, T>
): Record<string, T> => {
  if (value && Object.keys(value).length > 0) return value
  if (previous && Object.keys(previous).length === 0) return previous
  return EMPTY_MAP as Record<string, T>
}

const samePlotDefinitions = (
  prev: Array<{
    id: string
    plot_type?: string
    linewidth?: number
    style?: string
    trackprice?: boolean
    histbase?: number | null
    offset?: number
    show_last?: number | null
    precision?: number | null
    force_overlay?: boolean | null
  }>,
  next: typeof prev
) =>
  prev.length === next.length &&
  prev.every((item, index) => {
    const other = next[index]
    return (
      item.id === other.id &&
      item.plot_type === other.plot_type &&
      item.linewidth === other.linewidth &&
      item.style === other.style &&
      item.trackprice === other.trackprice &&
      (item.histbase ?? null) === (other.histbase ?? null) &&
      item.offset === other.offset &&
      (item.show_last ?? null) === (other.show_last ?? null) &&
      (item.precision ?? null) === (other.precision ?? null) &&
      (item.force_overlay ?? null) === (other.force_overlay ?? null)
    )
  })

const sameFills = (
  prev: Array<{ plot1_id: string; plot2_id: string; color: number }>,
  next: typeof prev
) =>
  prev.length === next.length &&
  prev.every((item, index) => {
    const other = next[index]
    return (
      item.plot1_id === other.plot1_id &&
      item.plot2_id === other.plot2_id &&
      item.color === other.color
    )
  })

const sameObjectIds = (
  prev: Array<{ id: string | number }>,
  next: Array<{ id: string | number }>
) =>
  prev.length === next.length &&
  prev.every((item, index) => item.id === next[index]?.id)

const samePrimitiveArray = <T extends string | number | boolean>(
  prev: T[],
  next: T[]
) =>
  prev.length === next.length &&
  prev.every((item, index) => item === next[index])

const sameSerializedArray = <T>(prev: T[], next: T[]) =>
  prev.length === next.length &&
  prev.every((item, index) => JSON.stringify(item) === JSON.stringify(next[index]))

const mergePerformance = (
  current?: PerformanceSummary,
  incoming?: PerformanceSummary
): PerformanceSummary | undefined => {
  if (!current && !incoming) return current
  return {
    compile: incoming?.compile ?? current?.compile,
    runtime: incoming?.runtime ?? current?.runtime,
  }
}

const isCanceledRun = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  (error as { code?: string }).code === 'REQUEST_CANCELED'

const buildCompileFailureArtifacts = (error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown error'
  const diagnostics: Diagnostic[] = []
  const compileLog: CompileLogEntry[] = []

  if (error instanceof ApiClientError && error.span) {
    diagnostics.push({
      severity: 'error',
      message,
      line: error.span.line,
      col: error.span.col,
    })
  }

  if (error instanceof ApiClientError && error.trace?.length) {
    error.trace.forEach((traceLine) => {
      compileLog.push({
        level: 'error',
        message: traceLine,
      })
    })
  }

  if (compileLog.length === 0) {
    compileLog.push({
      level: 'error',
      message,
    })
  }

  return { message, diagnostics, compileLog }
}

export const runBacktest = async (params: RunBacktestParams = {}) => {
  const state = useAppStore.getState()
  const background = params.background ?? false
  if (background && (activeRunController || state.isLoading)) {
    queuedBackgroundRun = { ...params, background: true }
    return false
  }
  const runId = ++activeRunId
  const isCurrentRun = () => runId === activeRunId
  if (!background) {
    queuedBackgroundRun = null
    activeRunController?.abort()
  }
  const runController = new AbortController()
  activeRunController = runController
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
  let currentStage: 'compile' | 'history_load' | 'backtest' | 'realtime_start' = 'compile'

  state.setIsLoading(true)
  state.setRunMode(historyScope)
  state.setRunStartedAt(Date.now())
  state.setRunBarsCount(null)
  state.setError(null)
  state.setEngineNotice(null)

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

    if (forceCompile || !effectiveIrId || compileKeyChanged) {
      currentStage = 'compile'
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

    if (backtestEngine !== 'cpu' && effectiveIrId) {
      try {
        const compat = await api.engineCompat(effectiveIrId, backtestEngine)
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
    const hasBarsForSymbol =
      state.barsSymbol === symbol &&
      state.barsTimeframe === timeframe &&
      state.bars.length > 0
    if (requestedRange) {
      currentStage = 'history_load'
      const rangeHistoryLimit = estimateRangeHistoryLimit(
        timeframe,
        requestedRange,
        historyLimit
      )
      const dataRes = await api.getData(
        symbol,
        timeframe,
        requestedRange.from,
        requestedRange.to,
        rangeHistoryLimit,
        {
          signal: runController.signal,
        }
      )
      if (!isCurrentRun()) return false
      historyBars = (dataRes.bars || [])
        .filter((bar) => bar.time >= requestedRange.from && bar.time <= requestedRange.to)
        .slice()
        .sort((a, b) => a.time - b.time)
      if (historyBars.length === 0) {
        throw new Error('No historical bars found for the selected optimizer range.')
      }
      barsContextLength = historyBars.length
      state.setBars(historyBars)
      state.setBarsMeta(symbol, timeframe)
      state.setChartViewRange({
        from: historyBars[0].time,
        to: historyBars[historyBars.length - 1].time,
        fromIndex: 0,
        toIndex: historyBars.length - 1,
      })
    } else if (!hasBarsForSymbol) {
      currentStage = 'history_load'
      const dataRes = await api.getData(symbol, timeframe, undefined, undefined, historyLimit, {
        signal: runController.signal,
      })
      if (!isCurrentRun()) return false
      historyBars = (dataRes.bars || []).slice().sort((a, b) => a.time - b.time)
      barsContextLength = historyBars.length
      state.setBars(historyBars)
      state.setBarsMeta(symbol, timeframe)
    }

    if (!effectiveIrId) {
      throw new Error('No compiled IR available for backtest')
    }

    state.setRunBarsCount(historyBars.length)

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
    currentStage = 'backtest'
    const backtestRes = await api.backtest(
      effectiveIrId,
      symbol,
      timeframe,
      backtestRange,
      effectiveInputs,
      backtestEngine,
      strategySettings,
      backtestBars,
      { include_alerts: false, include_logs: true },
      { signal: runController.signal }
    )
    if (!isCurrentRun()) return false

    const nextPlotDefinitions = normalizeArray(
      backtestRes.plot_definitions,
      previousResult?.plotDefinitions
    )
    const nextFills = normalizeArray(backtestRes.fills, previousResult?.fills)
    const nextPlotCandles = normalizeArray(
      backtestRes.plot_candles,
      previousResult?.plotCandles
    )
    const nextPlotBars = normalizeArray(backtestRes.plot_bars, previousResult?.plotBars)
    const nextHlines = normalizeArray(backtestRes.hlines, previousResult?.hlines)
    const nextLines = normalizeArray(backtestRes.lines, previousResult?.lines)
    const nextLabels = normalizeArray(backtestRes.labels, previousResult?.labels)
    const nextBoxes = normalizeArray(backtestRes.boxes, previousResult?.boxes)
    const nextTables = normalizeArray(backtestRes.tables, previousResult?.tables)
    const nextPolylines = normalizeArray(backtestRes.polylines, previousResult?.polylines)
    const nextLinefills = normalizeArray(backtestRes.linefills, previousResult?.linefills)
    const nextRuntimeLogs = normalizeArray(backtestRes.logs, previousResult?.runtimeLogs)

    state.setResult({
      runId: backtestRes.run_id || '',
      runHash: backtestRes.run_hash || '',
      sourceBarIndexOffset,
      barsContextLength,
      engineUsed: backtestRes.engine_used,
      engineAttempted: backtestRes.engine_attempted,
      engineFallbackReason: backtestRes.engine_fallback_reason,
      syminfo: backtestRes.syminfo ?? null,
      performance: backtestRes.performance,
      metrics: backtestRes.metrics
        ? {
            netProfit: backtestRes.metrics.net_profit || 0,
            netProfitPercent: backtestRes.metrics.net_profit_percent || 0,
            grossProfit: backtestRes.metrics.gross_profit || 0,
            grossLoss: backtestRes.metrics.gross_loss || 0,
            totalTrades: backtestRes.metrics.total_trades || 0,
            winningTrades: backtestRes.metrics.winning_trades || 0,
            losingTrades: backtestRes.metrics.losing_trades || 0,
            winRate: backtestRes.metrics.win_rate || 0,
            profitFactor: backtestRes.metrics.profit_factor || 0,
            maxDrawdown: backtestRes.metrics.max_drawdown || 0,
            maxDrawdownPercent: backtestRes.metrics.max_drawdown_percent || 0,
            sharpeRatio: backtestRes.metrics.sharpe_ratio || 0,
          }
        : null,
      trades: (backtestRes.trades || []).map((t) => ({
        entryBar: t.entry_bar || 0,
        entryTime: t.entry_time || 0,
        entryPrice: t.entry_price || 0,
        entryEquity: t.entry_equity || 0,
        exitBar: t.exit_bar || 0,
        exitTime: t.exit_time || 0,
        exitPrice: t.exit_price || 0,
        qty: t.qty || 0,
        direction: t.direction || 'Long',
        pnl: t.pnl || 0,
        commission: t.commission || 0,
        entryId: t.entry_id || t.id || '',
        exitId: t.exit_id ?? null,
        entryComment: t.entry_comment ?? null,
        exitComment: t.exit_comment ?? null,
        maxDrawdown: t.max_drawdown || 0,
        maxDrawdownPercent: t.max_drawdown_percent || 0,
        maxRunup: t.max_runup || 0,
        maxRunupPercent: t.max_runup_percent || 0,
        id: t.id || '',
      })),
      equityCurve: normalizeArray(backtestRes.equity_curve, previousResult?.equityCurve),
      plots: normalizeRecord(backtestRes.plots, previousResult?.plots),
      plotColors: normalizeRecord(backtestRes.plot_colors, previousResult?.plotColors),
      plotDefinitions:
        previousResult?.plotDefinitions &&
        nextPlotDefinitions.length > 0 &&
        samePlotDefinitions(previousResult.plotDefinitions, nextPlotDefinitions)
          ? previousResult.plotDefinitions
          : nextPlotDefinitions,
      hlines:
        previousResult?.hlines &&
        nextHlines.length > 0 &&
        sameSerializedArray(previousResult.hlines, nextHlines)
          ? previousResult.hlines
          : nextHlines,
      fills:
        previousResult?.fills &&
        nextFills.length > 0 &&
        sameFills(previousResult.fills, nextFills)
          ? previousResult.fills
          : nextFills,
      bgcolors: normalizeArray(backtestRes.bgcolors, previousResult?.bgcolors),
      barcolors: normalizeArray(backtestRes.barcolors, previousResult?.barcolors),
      plotCandles:
        previousResult?.plotCandles &&
        nextPlotCandles.length > 0 &&
        sameObjectIds(previousResult.plotCandles, nextPlotCandles)
          ? previousResult.plotCandles
          : nextPlotCandles,
      plotBars:
        previousResult?.plotBars &&
        nextPlotBars.length > 0 &&
        sameObjectIds(previousResult.plotBars, nextPlotBars)
          ? previousResult.plotBars
          : nextPlotBars,
      lines:
        previousResult?.lines &&
        nextLines.length > 0 &&
        sameSerializedArray(previousResult.lines, nextLines)
          ? previousResult.lines
          : nextLines,
      labels:
        previousResult?.labels &&
        nextLabels.length > 0 &&
        sameSerializedArray(previousResult.labels, nextLabels)
          ? previousResult.labels
          : nextLabels,
      boxes:
        previousResult?.boxes &&
        nextBoxes.length > 0 &&
        sameSerializedArray(previousResult.boxes, nextBoxes)
          ? previousResult.boxes
          : nextBoxes,
      tables:
        previousResult?.tables &&
        nextTables.length > 0 &&
        sameSerializedArray(previousResult.tables, nextTables)
          ? previousResult.tables
          : nextTables,
      polylines:
        previousResult?.polylines &&
        nextPolylines.length > 0 &&
        sameSerializedArray(previousResult.polylines, nextPolylines)
          ? previousResult.polylines
          : nextPolylines,
      linefills:
        previousResult?.linefills &&
        nextLinefills.length > 0 &&
        sameSerializedArray(previousResult.linefills, nextLinefills)
          ? previousResult.linefills
          : nextLinefills,
      runtimeLogs:
        previousResult?.runtimeLogs &&
        nextRuntimeLogs.length > 0 &&
        samePrimitiveArray(previousResult.runtimeLogs, nextRuntimeLogs)
          ? previousResult.runtimeLogs
          : nextRuntimeLogs,
    })
    state.setIsLoading(false)

    if (startRealtime && historyBars.length > 0) {
      // Fetch any missing bars between last historical bar and current time
      const lastBarTime = historyBars[historyBars.length - 1].time
      const now = Date.now()
      const tfMs = getTimeframeMs(timeframe)
      const expectedBars = Math.floor((now - lastBarTime) / tfMs)
      
      if (expectedBars > 1) {
        try {
          const gapRes = await api.getData(symbol, timeframe, lastBarTime + tfMs, now, expectedBars + 1)
          if (!isCurrentRun()) return false
          const gapBars = (gapRes.bars || []).filter(b => b.time > lastBarTime)
          if (gapBars.length > 0) {
            historyBars = [...historyBars, ...gapBars].sort((a, b) => a.time - b.time)
            state.setBars(historyBars)
          }
        } catch (e) {
          console.warn('[backtestRunner] Failed to fetch missing bars:', e)
        }
      }
      
      if (!isCurrentRun()) return false
      currentStage = 'realtime_start'
      const realtimeRes = await api.realtimeStart({
        ir_id: effectiveIrId,
        symbol,
        timeframe,
        range: backtestRange,
        history_limit: historyBars.length,
        inputs: effectiveInputs,
        strategy_settings: strategySettings,
      })
      if (!isCurrentRun()) {
        api.realtimeStop(realtimeRes.session_id).catch(() => {})
        return false
      }
      state.setRealtimeSessionId(realtimeRes.session_id)
      state.applyRealtimeSnapshot(realtimeRes.snapshot)
      if (realtimeRes.performance) {
        const latest = useAppStore.getState().result
        if (latest) {
          state.setResult({
            ...latest,
            performance: mergePerformance(latest.performance, realtimeRes.performance),
          })
        }
      }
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
    if (isCurrentRun()) {
      state.setIsLoading(false)
      state.setRunMode(null)
      state.setRunStartedAt(null)
      state.setRunBarsCount(null)
    }
    if (queuedBackgroundRun) {
      scheduleQueuedBackgroundRun()
    }
  }

  return true
}
