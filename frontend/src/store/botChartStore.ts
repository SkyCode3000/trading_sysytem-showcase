import { create } from 'zustand'
import { mergeSyminfo } from '../lib/syminfo'
import { normalizeTimeframe } from '../lib/timeframe'
import { createEmptyBacktestResult as buildEmptyResult } from './appStore.result'
import { applyBarsUpdate, mergeBars } from './botChartStore.bars'
import {
  applyBarDeltas,
  applyCandleDeltas,
  applyIndexedNumbers,
  applyIndexedValues,
  applyObjectDelta,
  snapshotArray,
  snapshotRecord,
} from './botChartStore.deltas'
import { mapMetrics, mapStrategyTrades } from './botChartStore.mappers'
import type { BotChartState } from './botChartStore.types'

export type { BotChartState } from './botChartStore.types'

export const useBotChartStore = create<BotChartState>((set) => ({
  loadStage: 'idle',
  loadMessage: null,
  loadError: null,
  setLoadState: (loadStage, loadMessage = null, loadError = null) =>
    set({ loadStage, loadMessage, loadError }),

  selectedBot: null,
  setSelectedBot: (selectedBot) => set({ selectedBot }),
  liveBoundaryTime: null,
  setLiveBoundaryTime: (liveBoundaryTime) => set({ liveBoundaryTime }),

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
      const syminfo = mergeSyminfo(snapshot.syminfo ?? null, base.syminfo ?? null)
      const plots = snapshotRecord(snapshot.plots, base.plots)
      const plotDefinitions = snapshotArray(snapshot.plot_definitions, base.plotDefinitions)
      const hlines = snapshotArray(snapshot.hlines, base.hlines)
      const fills = snapshotArray(snapshot.fills, base.fills)
      const bgcolors = snapshotArray(snapshot.bgcolors, base.bgcolors)
      const barcolors = snapshotArray(snapshot.barcolors, base.barcolors)
      const plotCandles = snapshotArray(snapshot.plot_candles, base.plotCandles)
      const plotBars = snapshotArray(snapshot.plot_bars, base.plotBars)
      const lines = snapshotArray(snapshot.lines, base.lines)
      const labels = snapshotArray(snapshot.labels, base.labels)
      const boxes = snapshotArray(snapshot.boxes, base.boxes)
      const tables = snapshotArray(snapshot.tables, base.tables)
      const polylines = snapshotArray(snapshot.polylines, base.polylines)
      const linefills = snapshotArray(snapshot.linefills, base.linefills)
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
  marketStat: null,
  setMarketStat: (marketStat) => set({ marketStat }),

  realtimeSessionId: null,
  setRealtimeSessionId: (realtimeSessionId) => set({ realtimeSessionId }),

  botOrders: [],
  botFills: [],
  setBotOrders: (botOrders) => set({ botOrders }),
  setBotFills: (botFills) => set({ botFills }),
  updateBotOrderLevel: (orderId, valueKind, price) =>
    set((state) => ({
      botOrders: state.botOrders.map((order) =>
        order.order_id === orderId
          ? {
              ...order,
              [valueKind]: price,
            }
          : order,
      ),
    })),

  reset: () =>
    set({
      loadStage: 'idle',
      loadMessage: null,
      loadError: null,
      selectedBot: null,
      liveBoundaryTime: null,
      symbol: null,
      timeframe: null,
      bars: [],
      barsSymbol: null,
      barsTimeframe: null,
      result: null,
      scriptMetadata: null,
      marketSyminfo: null,
      marketStat: null,
      realtimeSessionId: null,
      botOrders: [],
      botFills: [],
    }),
}))
