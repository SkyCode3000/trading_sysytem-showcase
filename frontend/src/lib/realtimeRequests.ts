import type { BarData, RealtimeHistoryRequest, RealtimeStartRequest } from './api'

export type BuildRealtimeStartRequestInput = {
  irId: string
  symbol: string
  timeframe: string
  range?: { from: number; to: number }
  history?: BarData[]
  historyLimit?: number
  inputs?: Record<string, unknown>
  strategySettings?: Record<string, unknown>
}

export const buildRealtimeStartRequest = ({
  irId,
  symbol,
  timeframe,
  range,
  history,
  historyLimit,
  inputs,
  strategySettings,
}: BuildRealtimeStartRequestInput): RealtimeStartRequest => ({
  ir_id: irId,
  symbol,
  timeframe,
  range,
  history,
  history_limit: historyLimit,
  inputs,
  strategy_settings: strategySettings,
})

export const buildRealtimeHistoryRequest = (
  sessionId: string,
  history: BarData[],
): RealtimeHistoryRequest => ({
  session_id: sessionId,
  history,
})
