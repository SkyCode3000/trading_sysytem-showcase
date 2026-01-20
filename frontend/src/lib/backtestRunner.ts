import { api } from './api'
import { useAppStore } from '../store/appStore'

interface RunBacktestParams {
  symbol?: string
  timeframe?: string
  inputs?: Record<string, unknown>
  engine?: 'cpu' | 'gpu' | 'auto'
  code?: string
}

export const runBacktest = async (params: RunBacktestParams = {}) => {
  const state = useAppStore.getState()
  const symbol = params.symbol ?? state.symbol
  const timeframe = params.timeframe ?? state.timeframe
  const code = params.code ?? state.code
  const backtestEngine = params.engine ?? state.backtestEngine

  state.setIsLoading(true)
  state.setError(null)
  state.setEngineNotice(null)

  try {
    if (params.symbol && params.symbol !== state.symbol) {
      state.setSymbol(params.symbol)
    }
    if (params.timeframe && params.timeframe !== state.timeframe) {
      state.setTimeframe(params.timeframe)
    }
    if (params.code && params.code !== state.code) {
      state.setCode(params.code)
    }

    if (state.realtimeSessionId) {
      await api.realtimeStop(state.realtimeSessionId)
      state.setRealtimeSessionId(null)
    }

    const pineVersion = 'v5'
    const compileKey = `${pineVersion}:${code}`
    let effectiveIrId = state.irId
    let schema = state.inputsSchema
    let defaults = Object.fromEntries(schema.map((input) => [input.id, input.default]))
    const hasInputs = Object.keys(state.inputValues || {}).length > 0

    if (!effectiveIrId || state.lastCompileKey !== compileKey) {
      const compileRes = await api.compile(code, pineVersion)
      schema = compileRes.inputs_schema || []
      defaults = Object.fromEntries(schema.map((input) => [input.id, input.default]))
      state.setInputsSchema(schema)
      state.setCompileLog(compileRes.compile_log || [])
      state.setCompileDiagnostics(compileRes.diagnostics || [])
      state.setScriptMetadata(compileRes.script_metadata || null)
      effectiveIrId = compileRes.ir_id
      state.setIrId(effectiveIrId)
      state.setLastCompileKey(compileKey)
    }

    if (!hasInputs) {
      state.setInputValues(defaults)
    }

    if (params.inputs) {
      state.setInputValues(params.inputs)
    }

    if (backtestEngine !== 'cpu' && effectiveIrId) {
      try {
        const compat = await api.engineCompat(effectiveIrId, backtestEngine)
        if (!compat.supported && compat.reason) {
          state.setEngineNotice(`GPU not available: ${compat.reason}`)
        }
      } catch (err) {
        state.setEngineNotice(err instanceof Error ? err.message : 'GPU compatibility check failed')
      }
    }

    let historyBars = state.bars
    if (
      !state.barsSymbol ||
      !state.barsTimeframe ||
      state.barsSymbol !== symbol ||
      state.barsTimeframe !== timeframe
    ) {
      const dataRes = await api.getData(symbol, timeframe)
      historyBars = dataRes.bars || []
      state.setBars(historyBars)
      state.setBarsMeta(symbol, timeframe)
    }

    const effectiveInputs = params.inputs ?? (hasInputs ? state.inputValues : defaults)
    if (!effectiveIrId) {
      throw new Error('No compiled IR available for backtest')
    }

    const backtestRange =
      historyBars.length > 0
        ? { from: historyBars[0].time, to: historyBars[historyBars.length - 1].time }
        : undefined

    const backtestRes = await api.backtest(
      effectiveIrId,
      symbol,
      timeframe,
      backtestRange,
      effectiveInputs,
      backtestEngine
    )

    state.setResult({
      runId: backtestRes.run_id || '',
      runHash: backtestRes.run_hash || '',
      engineUsed: backtestRes.engine_used,
      engineAttempted: backtestRes.engine_attempted,
      engineFallbackReason: backtestRes.engine_fallback_reason,
      syminfo: backtestRes.syminfo ?? null,
      metrics: backtestRes.metrics
        ? {
            netProfit: backtestRes.metrics.net_profit || 0,
            netProfitPercent: backtestRes.metrics.net_profit_percent || 0,
            totalTrades: backtestRes.metrics.total_trades || 0,
            winningTrades: backtestRes.metrics.winning_trades || 0,
            losingTrades: backtestRes.metrics.losing_trades || 0,
            winRate: backtestRes.metrics.win_rate || 0,
            profitFactor: backtestRes.metrics.profit_factor || 0,
            maxDrawdown: backtestRes.metrics.max_drawdown || 0,
            maxDrawdownPercent: backtestRes.metrics.max_drawdown_percent || 0,
          }
        : null,
      trades: (backtestRes.trades || []).map((t) => ({
        entryBar: t.entry_bar || 0,
        entryTime: t.entry_time || 0,
        entryPrice: t.entry_price || 0,
        exitBar: t.exit_bar || 0,
        exitTime: t.exit_time || 0,
        exitPrice: t.exit_price || 0,
        qty: t.qty || 0,
        direction: t.direction || 'Long',
        pnl: t.pnl || 0,
        id: t.id || '',
      })),
      equityCurve: backtestRes.equity_curve || [],
      plots: backtestRes.plots || {},
      plotColors: backtestRes.plot_colors || {},
      plotDefinitions: backtestRes.plot_definitions || [],
      hlines: backtestRes.hlines || [],
      fills: backtestRes.fills || [],
      bgcolors: backtestRes.bgcolors || [],
      barcolors: backtestRes.barcolors || [],
      plotCandles: backtestRes.plot_candles || [],
      plotBars: backtestRes.plot_bars || [],
      lines: backtestRes.lines || [],
      labels: backtestRes.labels || [],
      boxes: backtestRes.boxes || [],
      tables: backtestRes.tables || [],
      polylines: backtestRes.polylines || [],
      linefills: backtestRes.linefills || [],
      runtimeLogs: backtestRes.logs || [],
    })

    if (historyBars.length > 0) {
      const realtimeRes = await api.realtimeStart({
        ir_id: effectiveIrId,
        symbol,
        timeframe,
        history: historyBars,
        inputs: effectiveInputs,
      })
      state.setRealtimeSessionId(realtimeRes.session_id)
      state.applyRealtimeSnapshot(realtimeRes.snapshot)
    }
  } catch (err) {
    state.setError(err instanceof Error ? err.message : 'Unknown error')
  } finally {
    state.setIsLoading(false)
  }
}
