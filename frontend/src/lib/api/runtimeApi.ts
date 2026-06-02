import { BACKTEST_TIMEOUT_MS, client, type RequestOptions } from '../apiClient'
import type {
  BacktestResponse,
  BarData,
  CompileResponse,
  EngineCompatResponse,
  RealtimeHistoryResponse,
  RealtimeStartResponse,
  RealtimeUpdateResponse,
} from '../apiTypes'

export const runtimeApi = {
  async compile(code: string, pineVersion?: string, options?: RequestOptions): Promise<CompileResponse> {
    const payload: { code: string; pine_version?: string } = { code }
    if (pineVersion) {
      payload.pine_version = pineVersion
    }
    const res = await client.post<CompileResponse>('/v1/compile', payload, {
      signal: options?.signal,
    })
    return res.data
  },

  async backtest(
    irId: string,
    symbol: string,
    timeframe: string,
    range?: { from: number; to: number },
    inputs?: Record<string, unknown>,
    engine?: 'cpu' | 'gpu' | 'auto',
    strategySettings?: Record<string, unknown>,
    bars?: BarData[],
    output?: { include_alerts?: boolean; include_logs?: boolean },
    options?: RequestOptions & { clientRunId?: string }
  ): Promise<BacktestResponse> {
    const res = await client.post<BacktestResponse>('/v1/backtest', {
      client_run_id: options?.clientRunId,
      ir_id: irId,
      symbol,
      timeframe,
      range,
      inputs,
      engine,
      strategy_settings: strategySettings,
      bars,
      output,
    }, {
      timeout: BACKTEST_TIMEOUT_MS,
      signal: options?.signal,
    })
    return res.data
  },

  async cancelBacktest(clientRunId?: string): Promise<{ canceled: number }> {
    const res = await client.post<{ canceled: number }>('/v1/backtest/cancel', {
      client_run_id: clientRunId,
    })
    return res.data
  },

  async realtimeStart(request: {
    ir_id: string
    symbol: string
    timeframe: string
    range?: { from: number; to: number }
    history?: BarData[]
    history_limit?: number
    inputs?: Record<string, unknown>
    strategy_settings?: Record<string, unknown>
  }): Promise<RealtimeStartResponse> {
    const res = await client.post<RealtimeStartResponse>('/v1/realtime/start', request)
    return res.data
  },

  async realtimeUpdate(request: {
    session_id: string
    bar: BarData
    is_new_bar: boolean
    is_confirmed: boolean
    bid?: number
    ask?: number
    chart_left_visible_bar_time?: number
    chart_right_visible_bar_time?: number
    include_snapshot?: boolean
  }): Promise<RealtimeUpdateResponse> {
    const res = await client.post<RealtimeUpdateResponse>('/v1/realtime/update', request)
    return res.data
  },

  async realtimeTick(request: {
    session_id: string
    time: number
    price: number
    volume?: number
    bid?: number
    ask?: number
    is_confirmed?: boolean
    chart_left_visible_bar_time?: number
    chart_right_visible_bar_time?: number
    include_snapshot?: boolean
  }): Promise<RealtimeUpdateResponse> {
    const res = await client.post<RealtimeUpdateResponse>('/v1/realtime/tick', request)
    return res.data
  },

  async realtimeHistory(request: {
    session_id: string
    start_time?: number
    end_time?: number
    limit?: number
    history?: BarData[]
  }): Promise<RealtimeHistoryResponse> {
    const res = await client.post<RealtimeHistoryResponse>('/v1/realtime/history', request)
    return res.data
  },

  async realtimeStop(sessionId: string): Promise<void> {
    await client.post('/v1/realtime/stop', { session_id: sessionId })
  },

  async engineCompat(irId: string, engine: 'cpu' | 'gpu' | 'auto'): Promise<EngineCompatResponse> {
    const res = await client.post<EngineCompatResponse>('/v1/engine/compat', {
      ir_id: irId,
      engine,
    })
    return res.data
  },
}
