import { client } from '../apiClient'
import type { StrategyControlSnapshot } from '../apiTypes'

export const controlApi = {
  async strategyControlStatus(scriptId: string): Promise<StrategyControlSnapshot> {
    const res = await client.get<StrategyControlSnapshot>(
      `/v1/control/strategies/${encodeURIComponent(scriptId)}/status`
    )
    return res.data
  },
}
