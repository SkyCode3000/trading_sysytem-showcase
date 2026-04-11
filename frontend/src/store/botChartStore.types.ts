import type {
  RealtimeDelta,
  RealtimeSnapshot,
  ScriptMetadata,
  Syminfo,
} from '../lib/api'
import type { BacktestResult, OhlcvBar } from './appStore'

export interface BotChartState {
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
