import { client } from '../apiClient'
import type {
  ExtractInputsResponse,
  GridOptimizeRequest,
  GridOptimizeResponse,
  OptimizerGridPreset,
  OptimizerGridPresetListResponse,
  OptimizerGridPresetParamOverride,
  OptimizerGridPresetScope,
  OptimizerHealthPoliciesResponse,
  OptimizerHealthPolicySummary,
  OptimizerHealthPolicyUpsertRequest,
  OptimizerHealthSnapshotsResponse,
  OptimizerRunDetailResponse,
  OptimizerRunRequest,
  OptimizerRunResponse,
  OptimizerRunsResponse,
  OptimizerRunSummary,
  OptimizerSchedule,
  OptimizerScheduleListResponse,
  OptimizerScheduleUpsertRequest,
} from '../apiTypes'

export const optimizerApi = {
  async gridOptimize(request: GridOptimizeRequest): Promise<GridOptimizeResponse> {
    const res = await client.post<GridOptimizeResponse>('/v1/gpu/optimize', request)
    return res.data
  },

  async optimizerRun(request: OptimizerRunRequest): Promise<OptimizerRunResponse> {
    const res = await client.post<OptimizerRunResponse>('/v1/optimizer/run', request)
    return res.data
  },

  async optimizerListPresets(scriptId: string): Promise<OptimizerGridPresetListResponse> {
    const res = await client.get<OptimizerGridPresetListResponse>(
      `/v1/optimizer/presets?script_id=${encodeURIComponent(scriptId)}`
    )
    return res.data
  },

  async optimizerCreatePreset(request: {
    script_id: string
    name: string
    param_overrides: Record<string, OptimizerGridPresetParamOverride>
    scope: OptimizerGridPresetScope
  }): Promise<OptimizerGridPreset> {
    const res = await client.post<OptimizerGridPreset>('/v1/optimizer/presets', request)
    return res.data
  },

  async optimizerUpdatePreset(
    id: string,
    request: {
      name: string
      param_overrides: Record<string, OptimizerGridPresetParamOverride>
      scope: OptimizerGridPresetScope
    }
  ): Promise<OptimizerGridPreset> {
    const res = await client.patch<OptimizerGridPreset>(`/v1/optimizer/presets/${id}`, request)
    return res.data
  },

  async optimizerDeletePreset(id: string): Promise<void> {
    await client.delete(`/v1/optimizer/presets/${id}`)
  },

  async optimizerListSchedules(): Promise<OptimizerScheduleListResponse> {
    const res = await client.get<OptimizerScheduleListResponse>('/v1/optimizer/schedules')
    return res.data
  },

  async optimizerCreateSchedule(request: OptimizerScheduleUpsertRequest): Promise<OptimizerSchedule> {
    const res = await client.post<OptimizerSchedule>('/v1/optimizer/schedules', request)
    return res.data
  },

  async optimizerUpdateSchedule(
    id: string,
    request: OptimizerScheduleUpsertRequest
  ): Promise<OptimizerSchedule> {
    const res = await client.patch<OptimizerSchedule>(`/v1/optimizer/schedules/${id}`, request)
    return res.data
  },

  async optimizerDeleteSchedule(id: string): Promise<void> {
    await client.delete(`/v1/optimizer/schedules/${id}`)
  },

  async optimizerRunScheduleNow(id: string): Promise<void> {
    await client.post(`/v1/optimizer/schedules/${id}/run`)
  },

  async optimizerList(limit = 50): Promise<OptimizerRunsResponse> {
    const res = await client.get<OptimizerRunsResponse>(`/v1/optimizer/runs?limit=${limit}`)
    return res.data
  },

  async optimizerHealthSnapshots(limit = 80): Promise<OptimizerHealthSnapshotsResponse> {
    const res = await client.get<OptimizerHealthSnapshotsResponse>(
      `/v1/optimizer/health/snapshots?limit=${limit}`
    )
    return res.data
  },

  async optimizerHealthPolicies(): Promise<OptimizerHealthPoliciesResponse> {
    const res = await client.get<OptimizerHealthPoliciesResponse>('/v1/optimizer/health/policies')
    return res.data
  },

  async optimizerUpsertHealthPolicy(
    request: OptimizerHealthPolicyUpsertRequest
  ): Promise<OptimizerHealthPolicySummary> {
    const res = await client.post<OptimizerHealthPolicySummary>(
      '/v1/optimizer/health/policies',
      request
    )
    return res.data
  },

  async optimizerGet(id: string): Promise<OptimizerRunDetailResponse> {
    const res = await client.get<OptimizerRunDetailResponse>(`/v1/optimizer/runs/${id}`)
    return res.data
  },

  async optimizerCancel(id: string): Promise<OptimizerRunSummary> {
    const res = await client.post<OptimizerRunSummary>(`/v1/optimizer/runs/${id}/cancel`)
    return res.data
  },

  async optimizerDelete(id: string): Promise<void> {
    await client.delete(`/v1/optimizer/runs/${id}`)
  },

  async optimizerRepeat(id: string, body: { name?: string } = {}): Promise<OptimizerRunResponse> {
    const res = await client.post<OptimizerRunResponse>(`/v1/optimizer/runs/${id}/repeat`, body)
    return res.data
  },

  async extractInputs(code: string): Promise<ExtractInputsResponse> {
    const res = await client.post<ExtractInputsResponse>('/v1/extract-inputs', { code })
    return res.data
  },
}
