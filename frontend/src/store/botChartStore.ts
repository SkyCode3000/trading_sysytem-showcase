import { create } from 'zustand'
import type {
  CandlePlot,
  BarPlot,
  RealtimeSnapshot,
  RealtimeDelta,
  IndexedValue,
  CandleDelta,
  BarDelta,
  ObjectDelta,
  ScriptMetadata,
  Syminfo,
  MetricsResponse,
} from '../lib/api'
import type { BacktestResult, OhlcvBar } from './appStore'
import { mergeSyminfo } from '../lib/syminfo'
import { normalizeTimeframe } from '../lib/timeframe'

interface BotChartState {
  symbol: string | null
  timeframe: string | null
  setSymbol: (symbol: string | null) => void
  setTimeframe: (timeframe: string | null) => void

  bars: OhlcvBar[]
  setBars: (bars: OhlcvBar[]) => void
  prependBars: (bars: OhlcvBar[]) => void
  appendBars: (bars: OhlcvBar[]) => void
  updateLastBar: (bar: OhlcvBar) => void
  applyBarUpdate: (update: { bar: OhlcvBar; confirmedBar?: OhlcvBar | null }) => void
  barsSymbol: string | null
  barsTimeframe: string | null
  setBarsMeta: (symbol: string | null, timeframe: string | null) => void

  result: BacktestResult | null
  setResult: (result: BacktestResult | null) => void
  applyRealtimeSnapshot: (snapshot: RealtimeSnapshot) => void
  applyRealtimeDelta: (delta: RealtimeDelta) => void

  scriptMetadata: ScriptMetadata | null
  setScriptMetadata: (metadata: ScriptMetadata | null) => void
  marketSyminfo: Syminfo | null
  setMarketSyminfo: (syminfo: Syminfo | null) => void

  realtimeSessionId: string | null
  setRealtimeSessionId: (id: string | null) => void

  reset: () => void
}

const mergeBars = (existing: OhlcvBar[], incoming: OhlcvBar[]): OhlcvBar[] => {
  if (incoming.length === 0) return existing.slice()
  const map = new Map<number, OhlcvBar>()
  existing.forEach((bar) => map.set(bar.time, bar))
  incoming.forEach((bar) => map.set(bar.time, bar))
  return Array.from(map.values()).sort((a, b) => a.time - b.time)
}

const findBarIndexByTime = (bars: OhlcvBar[], time: number) => {
  if (!bars.length || !Number.isFinite(time)) return null
  let lo = 0
  let hi = bars.length - 1
  if (time <= bars[0].time) return time === bars[0].time ? 0 : null
  if (time >= bars[hi].time) return time === bars[hi].time ? hi : null
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    const midTime = bars[mid].time
    if (midTime === time) return mid
    if (midTime < time) {
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return null
}

const applyIndexedValues = <T>(values: (T | null)[], updates: IndexedValue<T>[]) => {
  if (updates.length === 0) return values
  let next = values
  let changed = false
  updates.forEach((update) => {
    const index = update.index
    if (index < 0) return
    const nextValue = update.value ?? null
    const needsResize = next.length <= index
    const currentValue = needsResize ? null : (next[index] ?? null)
    if (!needsResize && currentValue === nextValue) return
    if (!changed) {
      next = values.slice()
      changed = true
    }
    if (next.length <= index) {
      const previousLength = next.length
      next.length = index + 1
      for (let i = previousLength; i < next.length; i += 1) {
        if (next[i] === undefined) next[i] = null
      }
    }
    next[index] = nextValue
  })
  return changed ? next : values
}

const applyIndexedNumbers = (values: number[], updates: IndexedValue<number>[]) => {
  if (updates.length === 0) return values
  let next = values
  let changed = false
  updates.forEach((update) => {
    const index = update.index
    const value = update.value
    if (index < 0 || value === null || value === undefined) return
    const needsResize = next.length <= index
    if (!needsResize && next[index] === value) return
    if (!changed) {
      next = values.slice()
      changed = true
    }
    if (next.length <= index) {
      next.length = index + 1
    }
    next[index] = value
  })
  return changed ? next : values
}

const applyObjectDelta = <T extends { id: number }>(
  existing: T[],
  delta: ObjectDelta<T>
): T[] => {
  if (delta.added.length === 0 && delta.updated.length === 0 && delta.removed.length === 0) {
    return existing
  }
  const map = new Map<number, T>()
  existing.forEach((item) => map.set(item.id, item))
  let changed = false
  delta.added.forEach((item) => {
    if (map.get(item.id) !== item) {
      map.set(item.id, item)
      changed = true
    }
  })
  delta.updated.forEach((item) => {
    if (map.get(item.id) !== item) {
      map.set(item.id, item)
      changed = true
    }
  })
  delta.removed.forEach((id) => {
    if (map.delete(id)) changed = true
  })
  return changed ? Array.from(map.values()) : existing
}

const applyCandleDeltas = (plots: CandlePlot[], deltas: CandleDelta[]): CandlePlot[] => {
  if (deltas.length === 0) return plots
  const map = new Map<string, CandlePlot>()
  plots.forEach((plot) => map.set(plot.id, plot))
  deltas.forEach((delta) => {
    const plot = map.get(delta.id) ?? {
      id: delta.id,
      title: delta.id,
      open: [],
      high: [],
      low: [],
      close: [],
      color: [],
      wickcolor: [],
      bordercolor: [],
    }
    const index = delta.index
    plot.open = applyIndexedValues(plot.open, [{ index, value: delta.open ?? null }])
    plot.high = applyIndexedValues(plot.high, [{ index, value: delta.high ?? null }])
    plot.low = applyIndexedValues(plot.low, [{ index, value: delta.low ?? null }])
    plot.close = applyIndexedValues(plot.close, [{ index, value: delta.close ?? null }])
    plot.color = applyIndexedValues(plot.color, [{ index, value: delta.color ?? null }])
    plot.wickcolor = applyIndexedValues(plot.wickcolor, [{ index, value: delta.wickcolor ?? null }])
    plot.bordercolor = applyIndexedValues(plot.bordercolor, [
      { index, value: delta.bordercolor ?? null },
    ])
    map.set(plot.id, plot)
  })
  return Array.from(map.values())
}

const applyBarDeltas = (plots: BarPlot[], deltas: BarDelta[]): BarPlot[] => {
  if (deltas.length === 0) return plots
  const map = new Map<string, BarPlot>()
  plots.forEach((plot) => map.set(plot.id, plot))
  deltas.forEach((delta) => {
    const plot = map.get(delta.id) ?? {
      id: delta.id,
      title: delta.id,
      open: [],
      high: [],
      low: [],
      close: [],
      color: [],
    }
    const index = delta.index
    plot.open = applyIndexedValues(plot.open, [{ index, value: delta.open ?? null }])
    plot.high = applyIndexedValues(plot.high, [{ index, value: delta.high ?? null }])
    plot.low = applyIndexedValues(plot.low, [{ index, value: delta.low ?? null }])
    plot.close = applyIndexedValues(plot.close, [{ index, value: delta.close ?? null }])
    plot.color = applyIndexedValues(plot.color, [{ index, value: delta.color ?? null }])
    map.set(plot.id, plot)
  })
  return Array.from(map.values())
}

const applyBarsUpdate = (
  bars: OhlcvBar[],
  update: { bar: OhlcvBar; confirmedBar?: OhlcvBar | null }
): OhlcvBar[] => {
  if (!update.confirmedBar) {
    if (bars.length === 0) {
      return [update.bar]
    }
    const last = bars[bars.length - 1]
    if (last.time === update.bar.time) {
      const next = bars.slice()
      next[next.length - 1] = update.bar
      return next
    }
    if (update.bar.time > last.time) {
      return [...bars, update.bar]
    }
    const index = findBarIndexByTime(bars, update.bar.time)
    if (index === null) {
      return bars
    }
    const next = bars.slice()
    next[index] = update.bar
    return next
  }

  const next = bars.slice()
  const upsert = (bar: OhlcvBar) => {
    if (next.length === 0) {
      next.push(bar)
      return
    }
    const last = next[next.length - 1]
    if (last.time === bar.time) {
      next[next.length - 1] = bar
      return
    }
    if (bar.time > last.time) {
      next.push(bar)
      return
    }
    const index = findBarIndexByTime(next, bar.time)
    if (index !== null) {
      next[index] = bar
    }
  }

  upsert(update.confirmedBar)
  upsert(update.bar)
  return next
}

type StrategyTradeLike = {
  entry_bar?: unknown
  entry_time?: unknown
  entry_price?: unknown
  entry_equity?: unknown
  exit_bar?: unknown
  exit_time?: unknown
  exit_price?: unknown
  qty?: unknown
  direction?: unknown
  pnl?: unknown
  commission?: unknown
  entry_id?: unknown
  exit_id?: unknown
  entry_comment?: unknown
  exit_comment?: unknown
  max_drawdown?: unknown
  max_drawdown_percent?: unknown
  max_runup?: unknown
  max_runup_percent?: unknown
}

const asFiniteNumber = (value: unknown): number | null => {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

const mapStrategyTrades = (strategyState: unknown): BacktestResult['trades'] | null => {
  if (!strategyState || typeof strategyState !== 'object') return null
  const trades = (strategyState as { trades?: unknown }).trades
  if (!Array.isArray(trades)) return null
  const mapped = trades
    .map((raw) => {
      const trade = raw as StrategyTradeLike
      const entryBar = asFiniteNumber(trade.entry_bar)
      const exitBar = asFiniteNumber(trade.exit_bar)
      const entryPrice = asFiniteNumber(trade.entry_price)
      const exitPrice = asFiniteNumber(trade.exit_price)
      if (entryBar === null || exitBar === null || entryPrice === null || exitPrice === null) {
        return null
      }
      const entryTime = asFiniteNumber(trade.entry_time)
      const exitTime = asFiniteNumber(trade.exit_time)
      const entryEquity = asFiniteNumber(trade.entry_equity) ?? 0
      const qty = asFiniteNumber(trade.qty) ?? 0
      const pnl = asFiniteNumber(trade.pnl) ?? 0
      const commission = asFiniteNumber(trade.commission) ?? 0
      const maxDrawdown = asFiniteNumber(trade.max_drawdown) ?? 0
      const maxDrawdownPercent = asFiniteNumber(trade.max_drawdown_percent) ?? 0
      const maxRunup = asFiniteNumber(trade.max_runup) ?? 0
      const maxRunupPercent = asFiniteNumber(trade.max_runup_percent) ?? 0
      const direction =
        typeof trade.direction === 'string' && trade.direction.length > 0
          ? trade.direction
          : String(trade.direction ?? 'Long')
      const entryId =
        typeof trade.entry_id === 'string' && trade.entry_id.length > 0
          ? trade.entry_id
          : `${Math.round(entryBar)}:${Math.round(exitBar)}:${direction}`
      const exitId = typeof trade.exit_id === 'string' && trade.exit_id.length > 0 ? trade.exit_id : null
      const entryComment =
        typeof trade.entry_comment === 'string' && trade.entry_comment.length > 0
          ? trade.entry_comment
          : null
      const exitComment =
        typeof trade.exit_comment === 'string' && trade.exit_comment.length > 0
          ? trade.exit_comment
          : null
      return {
        entryBar: Math.round(entryBar),
        entryTime: entryTime ?? Number.NaN,
        entryPrice,
        entryEquity,
        exitBar: Math.round(exitBar),
        exitTime: exitTime ?? Number.NaN,
        exitPrice,
        qty,
        direction,
        pnl,
        commission,
        entryId,
        exitId,
        entryComment,
        exitComment,
        maxDrawdown,
        maxDrawdownPercent,
        maxRunup,
        maxRunupPercent,
        id: entryId,
      }
    })
    .filter((trade): trade is BacktestResult['trades'][number] => Boolean(trade))
  return mapped
}

const mapMetrics = (metrics: MetricsResponse | null | undefined): BacktestResult['metrics'] => {
  if (!metrics) return null
  return {
    netProfit: metrics.net_profit || 0,
    netProfitPercent: metrics.net_profit_percent || 0,
    grossProfit: metrics.gross_profit || 0,
    grossLoss: metrics.gross_loss || 0,
    totalTrades: metrics.total_trades || 0,
    winningTrades: metrics.winning_trades || 0,
    losingTrades: metrics.losing_trades || 0,
    winRate: metrics.win_rate || 0,
    profitFactor: metrics.profit_factor || 0,
    maxDrawdown: metrics.max_drawdown || 0,
    maxDrawdownPercent: metrics.max_drawdown_percent || 0,
    sharpeRatio: metrics.sharpe_ratio || 0,
  }
}

const buildEmptyResult = (): BacktestResult => ({
  runId: '',
  runHash: '',
  syminfo: null,
  metrics: null,
  trades: [],
  equityCurve: [],
  plots: {},
  plotColors: {},
  plotDefinitions: [],
  hlines: [],
  fills: [],
  bgcolors: [],
  barcolors: [],
  plotCandles: [],
  plotBars: [],
  lines: [],
  labels: [],
  boxes: [],
  tables: [],
  polylines: [],
  linefills: [],
  runtimeLogs: [],
})

export const useBotChartStore = create<BotChartState>((set) => ({
  symbol: null,
  timeframe: null,
  setSymbol: (symbol) => set({ symbol }),
  setTimeframe: (timeframe) =>
    set({ timeframe: timeframe ? normalizeTimeframe(timeframe) : null }),

  bars: [],
  setBars: (bars) => set({ bars }),
  prependBars: (bars) =>
    set((state) => ({
      bars: mergeBars(bars, state.bars),
    })),
  appendBars: (bars) =>
    set((state) => ({
      bars: mergeBars(state.bars, bars),
    })),
  updateLastBar: (bar) =>
    set((state) => {
      const next = applyBarsUpdate(state.bars, { bar })
      return next === state.bars ? { bars: state.bars } : { bars: next }
    }),
  applyBarUpdate: (update) =>
    set((state) => {
      const next = applyBarsUpdate(state.bars, update)
      return next === state.bars ? { bars: state.bars } : { bars: next }
    }),
  barsSymbol: null,
  barsTimeframe: null,
  setBarsMeta: (barsSymbol, barsTimeframe) => set({ barsSymbol, barsTimeframe }),

  result: null,
  setResult: (result) => set({ result }),
  applyRealtimeSnapshot: (snapshot) =>
    set((state) => {
      const base = state.result ?? buildEmptyResult()
      const strategyTrades = mapStrategyTrades(snapshot.strategy_state)
      const metrics =
        snapshot.metrics === undefined ? base.metrics : mapMetrics(snapshot.metrics)
      const equityCurve = Array.isArray(snapshot.equity_curve)
        ? snapshot.equity_curve
        : base.equityCurve
      const hasPlots = snapshot.plots && Object.keys(snapshot.plots).length > 0
      const hasPlotDefinitions =
        Array.isArray(snapshot.plot_definitions) && snapshot.plot_definitions.length > 0
      const hasPlotCandles =
        Array.isArray(snapshot.plot_candles) && snapshot.plot_candles.length > 0
      const hasPlotBars = Array.isArray(snapshot.plot_bars) && snapshot.plot_bars.length > 0
      const syminfo = mergeSyminfo(snapshot.syminfo ?? null, base.syminfo ?? null)
      const plots = hasPlots ? snapshot.plots : base.plots
      const plotDefinitions = hasPlotDefinitions ? snapshot.plot_definitions : base.plotDefinitions
      const hlines = snapshot.hlines ?? base.hlines
      const fills = snapshot.fills ?? base.fills
      const bgcolors = snapshot.bgcolors ?? base.bgcolors
      const barcolors = snapshot.barcolors ?? base.barcolors
      const plotCandles = hasPlotCandles ? snapshot.plot_candles : base.plotCandles
      const plotBars = hasPlotBars ? snapshot.plot_bars : base.plotBars
      const lines = snapshot.lines ?? base.lines
      const labels = snapshot.labels ?? base.labels
      const boxes = snapshot.boxes ?? base.boxes
      const tables = snapshot.tables ?? base.tables
      const polylines = snapshot.polylines ?? base.polylines
      const linefills = snapshot.linefills ?? base.linefills
      const trades = strategyTrades ?? base.trades
      const marketSyminfo = mergeSyminfo(state.marketSyminfo ?? null, snapshot.syminfo ?? null)
      const resultUnchanged =
        state.result !== null &&
        syminfo === base.syminfo &&
        metrics === base.metrics &&
        equityCurve === base.equityCurve &&
        plots === base.plots &&
        plotDefinitions === base.plotDefinitions &&
        hlines === base.hlines &&
        fills === base.fills &&
        bgcolors === base.bgcolors &&
        barcolors === base.barcolors &&
        plotCandles === base.plotCandles &&
        plotBars === base.plotBars &&
        lines === base.lines &&
        labels === base.labels &&
        boxes === base.boxes &&
        tables === base.tables &&
        polylines === base.polylines &&
        linefills === base.linefills &&
        trades === base.trades
      if (resultUnchanged && marketSyminfo === state.marketSyminfo) return state
      return {
        result: resultUnchanged
          ? state.result
          : {
              ...base,
              syminfo,
              metrics,
              equityCurve,
              plots,
              plotDefinitions,
              hlines,
              fills,
              bgcolors,
              barcolors,
              plotCandles,
              plotBars,
              lines,
              labels,
              boxes,
              tables,
              polylines,
              linefills,
              trades,
            },
        marketSyminfo,
      }
    }),
  applyRealtimeDelta: (delta) =>
    set((state) => {
      const base = state.result ?? buildEmptyResult()
      let nextPlots = base.plots
      Object.entries(delta.plots || {}).forEach(([id, updates]) => {
        const currentValues = nextPlots[id] ?? []
        const updatedValues = applyIndexedValues(currentValues, updates)
        if (updatedValues !== currentValues) {
          if (nextPlots === base.plots) nextPlots = { ...base.plots }
          nextPlots[id] = updatedValues
        }
      })
      const strategyTrades = mapStrategyTrades(delta.strategy_state)
      const metrics =
        delta.metrics === undefined ? base.metrics : mapMetrics(delta.metrics)
      const equityUpdates = Array.isArray(delta.equity_curve) ? delta.equity_curve : []
      const equityCurve = applyIndexedNumbers(base.equityCurve ?? [], equityUpdates)
      const bgcolors = applyIndexedValues(base.bgcolors ?? [], delta.bgcolors || [])
      const barcolors = applyIndexedValues(base.barcolors ?? [], delta.barcolors || [])
      const plotCandles = applyCandleDeltas(base.plotCandles ?? [], delta.plot_candles || [])
      const plotBars = applyBarDeltas(base.plotBars ?? [], delta.plot_bars || [])
      const plotDefinitions = delta.plot_definitions ?? base.plotDefinitions
      const hlines = delta.hlines ?? base.hlines
      const fills = delta.fills ?? base.fills
      const lines = applyObjectDelta(base.lines ?? [], delta.lines)
      const labels = applyObjectDelta(base.labels ?? [], delta.labels)
      const boxes = applyObjectDelta(base.boxes ?? [], delta.boxes)
      const tables = applyObjectDelta(base.tables ?? [], delta.tables)
      const polylines = applyObjectDelta(base.polylines ?? [], delta.polylines)
      const linefills = applyObjectDelta(base.linefills ?? [], delta.linefills)
      const trades = strategyTrades ?? base.trades
      const resultUnchanged =
        state.result !== null &&
        metrics === base.metrics &&
        equityCurve === base.equityCurve &&
        nextPlots === base.plots &&
        bgcolors === base.bgcolors &&
        barcolors === base.barcolors &&
        plotCandles === base.plotCandles &&
        plotBars === base.plotBars &&
        plotDefinitions === base.plotDefinitions &&
        hlines === base.hlines &&
        fills === base.fills &&
        lines === base.lines &&
        labels === base.labels &&
        boxes === base.boxes &&
        tables === base.tables &&
        polylines === base.polylines &&
        linefills === base.linefills &&
        trades === base.trades
      if (resultUnchanged) return state
      return {
        result: {
          ...base,
          syminfo: base.syminfo ?? null,
          metrics,
          equityCurve,
          plots: nextPlots,
          bgcolors,
          barcolors,
          plotCandles,
          plotBars,
          plotDefinitions,
          hlines,
          fills,
          lines,
          labels,
          boxes,
          tables,
          polylines,
          linefills,
          trades,
        },
      }
    }),

  scriptMetadata: null,
  setScriptMetadata: (scriptMetadata) => set({ scriptMetadata }),
  marketSyminfo: null,
  setMarketSyminfo: (marketSyminfo) =>
    set((state) => ({
      marketSyminfo: mergeSyminfo(state.marketSyminfo ?? null, marketSyminfo ?? null),
    })),

  realtimeSessionId: null,
  setRealtimeSessionId: (realtimeSessionId) => set({ realtimeSessionId }),

  reset: () =>
    set({
      symbol: null,
      timeframe: null,
      bars: [],
      barsSymbol: null,
      barsTimeframe: null,
      result: null,
      scriptMetadata: null,
      marketSyminfo: null,
      realtimeSessionId: null,
    }),
}))
