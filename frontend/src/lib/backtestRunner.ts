import { api } from './api'
import {
  HISTORY_LIMIT,
  estimateRangeHistoryLimit,
  getTimeframeMs,
  normalizeRange,
} from './backtestRunnerHistory'
import type { RunBacktestParams } from './backtestRunnerTypes'
import {
  mergeInputValues,
  mergePerformance,
  normalizeArray,
  normalizeRecord,
  sameFills,
  sameObjectIds,
  samePlotDefinitions,
  samePrimitiveArray,
  sameSerializedArray,
} from './backtestRunnerResult'
import {
  buildCompileFailureArtifacts,
  isCanceledRun,
} from './backtestRunnerErrors'
import { buildStrategySettingsPayload } from './strategySettingsPayload'
import { detectPineVersion } from './pineVersion'
import { normalizeTimeframe } from './timeframe'
import { useAppStore } from '../store/appStore'

let activeRunId = 0
let activeRunController: AbortController | null = null
let queuedBackgroundRun: RunBacktestParams | null = null
let backgroundReplayScheduled = false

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
