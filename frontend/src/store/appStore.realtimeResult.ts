import type { RealtimeDelta, RealtimeSnapshot } from '../lib/api'
import { mergeSyminfo } from '../lib/syminfo'
import {
  applyBarDeltas,
  applyCandleDeltas,
  applyIndexedNumbers,
  applyIndexedValues,
  applyObjectDelta,
  mapMetrics,
  mapStrategyTrades,
} from './appStore.realtime'
import { createEmptyBacktestResult } from './appStore.result'
import type { AppState } from './appStore.state'

type AppStoreUpdate = Partial<AppState> | AppState

export const applyRealtimeSnapshotToState = (
  state: AppState,
  snapshot: RealtimeSnapshot
): AppStoreUpdate => {
  const base = state.result ?? createEmptyBacktestResult()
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
          sourceBarIndexOffset: base.sourceBarIndexOffset ?? 0,
          barsContextLength: base.barsContextLength ?? 0,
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
}

export const applyRealtimeDeltaToState = (
  state: AppState,
  delta: RealtimeDelta
): AppStoreUpdate => {
  const base = state.result ?? createEmptyBacktestResult()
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
      sourceBarIndexOffset: base.sourceBarIndexOffset ?? 0,
      barsContextLength: base.barsContextLength ?? 0,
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
}
