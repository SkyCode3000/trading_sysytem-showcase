import { client } from '../apiClient'
import type {
  StrategyAutopilotDryRunScanResponse,
  StrategyAutopilotDryRunStatus,
  StrategyControlActionRequest,
  StrategyControlActionResponse,
  StrategyControlSnapshot,
} from '../apiTypes'

export const controlApi = {
  async autopilotDryRunStatus(): Promise<StrategyAutopilotDryRunStatus> {
    const res = await client.get<StrategyAutopilotDryRunStatus>('/v1/control/autopilot/dry-run')
    return res.data
  },

  async autopilotDryRunScan(): Promise<StrategyAutopilotDryRunScanResponse> {
    const res = await client.post<StrategyAutopilotDryRunScanResponse>(
      '/v1/control/autopilot/dry-run/scan'
    )
    return res.data
  },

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
