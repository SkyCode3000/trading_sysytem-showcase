import type {
  BotFillRecord,
  BotOrderRecord,
  BotResponse,
  RealtimeDelta,
  RealtimeSnapshot,
  ScriptMetadata,
  SymbolMarketStat,
  Syminfo,
} from '../lib/api'
import type { BacktestResult, OhlcvBar } from './appStore'

export type BotChartLoadStage =
  | 'idle'
  | 'loading'
  | 'history'
  | 'backtest'
  | 'realtime'
  | 'running'
  | 'error'

export interface BotChartState {
  loadStage: BotChartLoadStage
  loadMessage: string | null
  loadError: string | null
  setLoadState: (stage: BotChartLoadStage, message?: string | null, error?: string | null) => void

  selectedBot: BotResponse | null
  setSelectedBot: (bot: BotResponse | null) => void
  liveBoundaryTime: number | null
  setLiveBoundaryTime: (time: number | null) => void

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
  marketStat: SymbolMarketStat | null
  setMarketStat: (stat: SymbolMarketStat | null) => void

  realtimeSessionId: string | null
  setRealtimeSessionId: (id: string | null) => void

  botOrders: BotOrderRecord[]
  botFills: BotFillRecord[]
  setBotOrders: (orders: BotOrderRecord[]) => void
  setBotFills: (fills: BotFillRecord[]) => void
  updateBotOrderLevel: (
    orderId: string,
    valueKind: 'price' | 'stop_price',
    price: number,
  ) => void

  reset: () => void
}
