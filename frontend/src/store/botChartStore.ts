import { create } from 'zustand'
import { mergeSyminfo } from '../lib/syminfo'
import { normalizeTimeframe } from '../lib/timeframe'
import { applyBarsUpdate, mergeBars } from './botChartStore.bars'
import {
  applyRealtimeDeltaToBotChartState,
  applyRealtimeSnapshotToBotChartState,
} from './botChartStore.realtimeResult'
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
    set((state) => applyRealtimeSnapshotToBotChartState(state, snapshot)),
  applyRealtimeDelta: (delta) =>
    set((state) => applyRealtimeDeltaToBotChartState(state, delta)),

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
