import { client } from '../apiClient'
import type {
  StrategyControlActionRequest,
  StrategyControlActionResponse,
  StrategyControlBatchStatusRequest,
  StrategyControlBatchStatusResponse,
  StrategyCertificationResponse,
  StrategyCertificationStartRequest,
  StrategyControlObserverCheckResponse,
  StrategyControlObserverStatus,
  StrategyControlSnapshot,
  StrategyScoutResponse,
} from '../apiTypes'

export const controlApi = {
  async controlObserverStatus(): Promise<StrategyControlObserverStatus> {
    const res = await client.get<StrategyControlObserverStatus>('/v1/control/autopilot/dry-run')
    return res.data
  },

  async controlObserverCheck(): Promise<StrategyControlObserverCheckResponse> {
    const res = await client.post<StrategyControlObserverCheckResponse>(
      '/v1/control/autopilot/dry-run/scan'
    )
    return res.data
  },

  async strategyScout(params: {
    limit?: number
    group_limit?: number
    include_duplicates?: boolean
    min_score?: number
    scope?: 'owned' | 'library'
  } = {}): Promise<StrategyScoutResponse> {
    const res = await client.get<StrategyScoutResponse>('/v1/control/strategy-scout', {
      params,
    })
    return res.data
  },

  async strategyControlStatus(scriptId: string): Promise<StrategyControlSnapshot> {
    const res = await client.get<StrategyControlSnapshot>(
      `/v1/control/strategies/${encodeURIComponent(scriptId)}/status`
    )
    return res.data
  },

  async strategyControlStatusBatch(
    request: StrategyControlBatchStatusRequest,
  ): Promise<StrategyControlBatchStatusResponse> {
    const res = await client.post<StrategyControlBatchStatusResponse>(
      '/v1/control/strategies/status',
      request,
    )
    return res.data
  },

  async strategyControlAction(
    scriptId: string,
    request: StrategyControlActionRequest = {},
  ): Promise<StrategyControlActionResponse> {
    const res = await client.post<StrategyControlActionResponse>(
      `/v1/control/strategies/${encodeURIComponent(scriptId)}/actions`,
      request,
    )
    return res.data
  },

  async startStrategyCertification(
    scriptId: string,
    request: StrategyCertificationStartRequest = {},
  ): Promise<StrategyCertificationResponse> {
    const res = await client.post<StrategyCertificationResponse>(
      `/v1/control/strategies/${encodeURIComponent(scriptId)}/certification`,
      request,
    )
    return res.data
  },

  async strategyCertificationStatus(scriptId: string): Promise<StrategyCertificationResponse> {
    const res = await client.get<StrategyCertificationResponse>(
      `/v1/control/strategies/${encodeURIComponent(scriptId)}/certification`,
    )
    return res.data
  },
}
