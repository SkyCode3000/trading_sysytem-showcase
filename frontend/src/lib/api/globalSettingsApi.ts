import { client } from '../apiClient'
import type {
  GlobalSetting,
  GlobalSettingsResponse,
  GlobalSettingUpdateRequest,
} from '../apiTypes'

export const globalSettingsApi = {
  async listGlobalSettings(): Promise<GlobalSettingsResponse> {
    const res = await client.get<GlobalSettingsResponse>('/v1/admin/settings')
    return res.data
  },

  async updateGlobalSetting(
    key: string,
    payload: GlobalSettingUpdateRequest,
  ): Promise<GlobalSetting> {
    const res = await client.patch<GlobalSetting>(
      `/v1/admin/settings/${encodeURIComponent(key)}`,
      payload,
    )
    return res.data
  },

  async resetGlobalSetting(key: string): Promise<GlobalSetting> {
    const res = await client.delete<GlobalSetting>(`/v1/admin/settings/${encodeURIComponent(key)}`)
    return res.data
  },
}
