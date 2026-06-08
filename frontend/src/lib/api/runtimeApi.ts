import { BACKTEST_TIMEOUT_MS, client, type RequestOptions } from '../apiClient'
import type {
  BacktestResponse,
  BarData,
  CompileResponse,
  EngineCompatResponse,
  RealtimeHistoryRequest,
  RealtimeHistoryResponse,
  RealtimeStartRequest,
  RealtimeStartResponse,
  RealtimeTickRequest,
  RealtimeUpdateRequest,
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

  async realtimeStart(request: RealtimeStartRequest): Promise<RealtimeStartResponse> {
    const res = await client.post<RealtimeStartResponse>('/v1/realtime/start', request)
    return res.data
  },

  async realtimeUpdate(request: RealtimeUpdateRequest): Promise<RealtimeUpdateResponse> {
    const res = await client.post<RealtimeUpdateResponse>('/v1/realtime/update', request)
    return res.data
  },

  async realtimeTick(request: RealtimeTickRequest): Promise<RealtimeUpdateResponse> {
    const res = await client.post<RealtimeUpdateResponse>('/v1/realtime/tick', request)
    return res.data
  },

  async realtimeHistory(request: RealtimeHistoryRequest): Promise<RealtimeHistoryResponse> {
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
