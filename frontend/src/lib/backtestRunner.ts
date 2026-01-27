import { api, type PerformanceSummary } from './api'
import { normalizeTimeframe } from './timeframe'
import { DEFAULT_STRATEGY_PROPERTIES, type StrategyProperties, useAppStore } from '../store/appStore'

let activeRunId = 0
const HISTORY_LIMIT = 5000

const getTimeframeMs = (tf: string): number => {
  const num = parseInt(tf) || 1
  const unit = tf.replace(/\d/g, '').toLowerCase()
  switch (unit) {
    case 'm': return num * 60 * 1000
    case 'h': return num * 60 * 60 * 1000
    case 'd': return num * 24 * 60 * 60 * 1000
    case 'w': return num * 7 * 24 * 60 * 60 * 1000
    case '': return num * 60 * 1000 // Default to minutes
    default: return 60 * 1000
  }
}

interface RunBacktestParams {
  symbol?: string
  timeframe?: string
  inputs?: Record<string, unknown>
  engine?: 'cpu' | 'gpu' | 'auto'
  code?: string
}

const mapOrderSizeType = (value: string): string | null => {
  const normalized = value.trim().toLowerCase()
  switch (normalized) {
    case 'contracts':
    case 'contract':
    case 'quantity':
      return 'contracts'
    case 'percent':
    case '%':
    case 'percent_of_equity':
      return 'percent_of_equity'
    case 'cash':
    case 'currency':
      return 'cash'
    default:
      return null
  }
}

const mapCommissionType = (value: string): string | null => {
  const normalized = value.trim().toLowerCase()
  switch (normalized) {
    case '%':
    case 'percent':
      return 'percent'
    case '$':
    case 'fixed':
    case 'cash_per_order':
    case 'per_order':
      return 'cash_per_order'
    case 'cash_per_contract':
    case 'per_contract':
    case 'contract':
      return 'cash_per_contract'
    default:
      return null
  }
}

const buildStrategySettingsPayload = (props: StrategyProperties | null | undefined) => {
  const settings = props ?? DEFAULT_STRATEGY_PROPERTIES
  const payload: Record<string, unknown> = {
    initial_capital: Math.max(0, Number(settings.initialCapital) || 0),
    slippage: Math.max(0, Math.trunc(Number(settings.slippage) || 0)),
    pyramiding: Math.max(0, Math.trunc(Number(settings.pyramiding) || 0)),
    process_orders_on_close: Boolean(settings.fillOnBarClose),
    calc_on_every_tick: Boolean(settings.recalcOnTick),
    calc_on_order_fills: Boolean(settings.recalcAfterFill),
    use_bar_magnifier: Boolean(settings.fillBarMagnifier),
    fill_orders_on_standard_ohlc: Boolean(settings.fillStandardOhlc),
  }

  const qtyType = mapOrderSizeType(settings.orderSizeType)
  if (qtyType) {
    payload.default_qty_type = qtyType
    payload.default_qty_value = Number(settings.orderSize) || 0
  }

  const commissionType = mapCommissionType(settings.commissionType)
  if (commissionType) {
    payload.commission_type = commissionType
    payload.commission_value = Number(settings.commission) || 0
  }

  if (settings.baseCurrency && settings.baseCurrency !== 'Default') {
    payload.currency = settings.baseCurrency
  }

  if (Number(settings.verifyPriceTicks) > 0) {
    payload.backtest_fill_limits_assumption = Number(settings.verifyPriceTicks)
  }
  if (Number(settings.marginLong) > 0) {
    payload.margin_long = Number(settings.marginLong)
  }
  if (Number(settings.marginShort) > 0) {
    payload.margin_short = Number(settings.marginShort)
  }

  const cleaned = Object.fromEntries(
    Object.entries(payload).filter(([, value]) => value !== undefined)
  )
  return Object.keys(cleaned).length > 0 ? cleaned : undefined
}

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

export const runBacktest = async (params: RunBacktestParams = {}) => {
  const state = useAppStore.getState()
  const runId = ++activeRunId
  const isCurrentRun = () => runId === activeRunId
  const symbol = params.symbol ?? state.symbol
  const timeframe = normalizeTimeframe(params.timeframe ?? state.timeframe)
  const code = params.code ?? state.code
  const backtestEngine = params.engine ?? state.backtestEngine
  const strategySettings = buildStrategySettingsPayload(state.strategyProperties)

  state.setIsLoading(true)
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

    const pineVersion = 'v5'
    const compileKey = `${pineVersion}:${code}`
    let effectiveIrId = state.irId
    let schema = state.inputsSchema
    let defaults = Object.fromEntries(schema.map((input) => [input.id, input.default]))
    const hasInputs = Object.keys(state.inputValues || {}).length > 0

    if (!effectiveIrId || state.lastCompileKey !== compileKey) {
      const compileRes = await api.compile(code, pineVersion)
      if (!isCurrentRun()) return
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
        if (!isCurrentRun()) return
        if (!compat.supported && compat.reason) {
          state.setEngineNotice(`GPU not available: ${compat.reason}`)
        }
      } catch (err) {
        if (!isCurrentRun()) return
        state.setEngineNotice(err instanceof Error ? err.message : 'GPU compatibility check failed')
      }
    }

    let historyBars = state.bars
    console.log('[backtestRunner] state.bars length:', state.bars.length, 'barsSymbol:', state.barsSymbol, 'barsTimeframe:', state.barsTimeframe)
    if (state.bars.length > 0) {
      console.log('[backtestRunner] state.bars first:', state.bars[0].time, 'last:', state.bars[state.bars.length - 1].time)
    }
    const hasBarsForSymbol =
      state.barsSymbol === symbol &&
      state.barsTimeframe === timeframe &&
      state.bars.length > 0
    if (!hasBarsForSymbol) {
      console.log('[backtestRunner] Loading fresh data for', symbol, timeframe)
      const dataRes = await api.getData(symbol, timeframe, undefined, undefined, HISTORY_LIMIT)
      if (!isCurrentRun()) return
      historyBars = (dataRes.bars || []).slice().sort((a, b) => a.time - b.time)
      console.log('[backtestRunner] Loaded bars:', historyBars.length, 'last:', historyBars[historyBars.length - 1]?.time)
      state.setBars(historyBars)
      state.setBarsMeta(symbol, timeframe)
    } else {
      console.log('[backtestRunner] Using existing state.bars')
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
      backtestEngine,
      strategySettings,
      historyBars.length > 0 ? historyBars : undefined
    )
    if (!isCurrentRun()) return

    state.setResult({
      runId: backtestRes.run_id || '',
      runHash: backtestRes.run_hash || '',
      engineUsed: backtestRes.engine_used,
      engineAttempted: backtestRes.engine_attempted,
      engineFallbackReason: backtestRes.engine_fallback_reason,
      syminfo: backtestRes.syminfo ?? null,
      performance: backtestRes.performance,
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
      // Fetch any missing bars between last historical bar and current time
      const lastBarTime = historyBars[historyBars.length - 1].time
      const now = Date.now()
      const tfMs = getTimeframeMs(timeframe)
      const expectedBars = Math.floor((now - lastBarTime) / tfMs)
      
      if (expectedBars > 1) {
        console.log('[backtestRunner] Fetching missing bars, expected:', expectedBars, 'from:', lastBarTime, 'to:', now)
        try {
          const gapRes = await api.getData(symbol, timeframe, lastBarTime + tfMs, now, expectedBars + 1)
          if (!isCurrentRun()) return
          const gapBars = (gapRes.bars || []).filter(b => b.time > lastBarTime)
          if (gapBars.length > 0) {
            console.log('[backtestRunner] Fetched', gapBars.length, 'missing bars')
            historyBars = [...historyBars, ...gapBars].sort((a, b) => a.time - b.time)
            state.setBars(historyBars)
          }
        } catch (e) {
          console.warn('[backtestRunner] Failed to fetch missing bars:', e)
        }
      }
      
      if (!isCurrentRun()) return
      const realtimeRes = await api.realtimeStart({
        ir_id: effectiveIrId,
        symbol,
        timeframe,
        history: historyBars,
        inputs: effectiveInputs,
        strategy_settings: strategySettings,
      })
      if (!isCurrentRun()) {
        api.realtimeStop(realtimeRes.session_id).catch(() => {})
        return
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
    if (isCurrentRun()) {
      state.setError(err instanceof Error ? err.message : 'Unknown error')
    }
  } finally {
    if (isCurrentRun()) {
      state.setIsLoading(false)
    }
  }
}
