import { client } from '../apiClient'
import type {
  StrategyControlActionRequest,
  StrategyControlActionResponse,
  StrategyControlSnapshot,
} from '../apiTypes'

export const controlApi = {
  async strategyControlStatus(scriptId: string): Promise<StrategyControlSnapshot> {
    const res = await client.get<StrategyControlSnapshot>(
      `/v1/control/strategies/${encodeURIComponent(scriptId)}/status`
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
}
