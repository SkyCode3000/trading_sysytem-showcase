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
} from '../lib/api'
import type { BacktestResult, OhlcvBar } from './appStore'
import { mergeSyminfo } from '../lib/syminfo'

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
  const next = values.slice()
  updates.forEach((update) => {
    const index = update.index
    if (index < 0) return
    if (next.length <= index) {
      next.length = index + 1
      for (let i = 0; i < next.length; i += 1) {
        if (next[i] === undefined) next[i] = null
      }
    }
    next[index] = update.value ?? null
  })
  return next
}

const applyObjectDelta = <T extends { id: number }>(
  existing: T[],
  delta: ObjectDelta<T>
): T[] => {
  const map = new Map<number, T>()
  existing.forEach((item) => map.set(item.id, item))
  delta.added.forEach((item) => map.set(item.id, item))
  delta.updated.forEach((item) => map.set(item.id, item))
  delta.removed.forEach((id) => map.delete(id))
  return Array.from(map.values())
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
  setTimeframe: (timeframe) => set({ timeframe }),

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
      if (state.bars.length === 0) {
        return { bars: [bar] }
      }
      const last = state.bars[state.bars.length - 1]
      if (last.time === bar.time) {
        const next = state.bars.slice()
        next[next.length - 1] = bar
        return { bars: next }
      }
      if (bar.time > last.time) {
        return { bars: [...state.bars, bar] }
      }
      const index = findBarIndexByTime(state.bars, bar.time)
      if (index === null) {
        return { bars: state.bars }
      }
      const next = state.bars.slice()
      next[index] = bar
      return { bars: next }
    }),
  barsSymbol: null,
  barsTimeframe: null,
  setBarsMeta: (barsSymbol, barsTimeframe) => set({ barsSymbol, barsTimeframe }),

  result: null,
  setResult: (result) => set({ result }),
  applyRealtimeSnapshot: (snapshot) =>
    set((state) => {
      const base = state.result ?? buildEmptyResult()
      return {
        result: {
          ...base,
          syminfo: mergeSyminfo(snapshot.syminfo ?? null, base.syminfo ?? null),
          plots: snapshot.plots,
          plotDefinitions: snapshot.plot_definitions,
          hlines: snapshot.hlines,
          fills: snapshot.fills,
          bgcolors: snapshot.bgcolors,
          barcolors: snapshot.barcolors,
          plotCandles: snapshot.plot_candles,
          plotBars: snapshot.plot_bars,
          lines: snapshot.lines,
          labels: snapshot.labels,
          boxes: snapshot.boxes,
          tables: snapshot.tables,
          polylines: snapshot.polylines,
          linefills: snapshot.linefills,
        },
        marketSyminfo: mergeSyminfo(state.marketSyminfo ?? null, snapshot.syminfo ?? null),
      }
    }),
  applyRealtimeDelta: (delta) =>
    set((state) => {
      const base = state.result ?? buildEmptyResult()
      const nextPlots = { ...base.plots }
      Object.entries(delta.plots || {}).forEach(([id, updates]) => {
        nextPlots[id] = applyIndexedValues(nextPlots[id] ?? [], updates)
      })
      return {
        result: {
          ...base,
          syminfo: base.syminfo ?? null,
          plots: nextPlots,
          bgcolors: applyIndexedValues(base.bgcolors ?? [], delta.bgcolors || []),
          barcolors: applyIndexedValues(base.barcolors ?? [], delta.barcolors || []),
          plotCandles: applyCandleDeltas(base.plotCandles ?? [], delta.plot_candles || []),
          plotBars: applyBarDeltas(base.plotBars ?? [], delta.plot_bars || []),
          plotDefinitions: delta.plot_definitions ?? base.plotDefinitions,
          hlines: delta.hlines ?? base.hlines,
          fills: delta.fills ?? base.fills,
          lines: applyObjectDelta(base.lines ?? [], delta.lines),
          labels: applyObjectDelta(base.labels ?? [], delta.labels),
          boxes: applyObjectDelta(base.boxes ?? [], delta.boxes),
          tables: applyObjectDelta(base.tables ?? [], delta.tables),
          polylines: applyObjectDelta(base.polylines ?? [], delta.polylines),
          linefills: applyObjectDelta(base.linefills ?? [], delta.linefills),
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
